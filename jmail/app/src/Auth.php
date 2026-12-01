<?php
// Logowanie adresem i hasłem skrzynki (bez kont jmail). Sesja: cookie HttpOnly + SameSite=Strict, w bazie tylko hash tokenu.
// Hasła skrzynek istnieją wyłącznie w zaszyfrowanym bloku sesji; klucz jest tylko w ciasteczku przeglądarki.
declare(strict_types=1);

namespace Jmail;

final class Auth
{
    public static ?array $session = null;
    private const MAX_FAILS = 8;
    private const LOCK_SECONDS = 900;
    public const MAX_ACCOUNTS = 10;

    public static function cookieName(): string
    {
        return App::isHttps() ? '__Host-jmail_sid' : 'jmail_sid';
    }

    private static function setCookie(string $value, int $maxAge): void
    {
        setcookie(self::cookieName(), $value, [
            'expires' => $maxAge > 0 ? time() + $maxAge : time() - 3600,
            'path' => '/',
            'secure' => App::isHttps(),
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
    }

    private static function sessionSeconds(): int
    {
        return (int) (App::$config['session_hours'] ?? 12) * 3600;
    }

    private static ?string $token = null;

    public static function load(): void
    {
        $tok = $_COOKIE[self::cookieName()] ?? '';
        if (!is_string($tok) || $tok === '' || strlen($tok) > 100) { return; }
        $s = Db::one('SELECT * FROM sessions WHERE id_hash = ?', [hash('sha256', $tok)]);
        if (!$s || $s['expires_at'] < time()) { return; }
        // bezwzględny limit życia sesji: skradzione ciasteczko nie działa w nieskończoność, nawet przy ciągłym użyciu
        if ((int) $s['created_at'] + max(1, (int) (App::$config['session_max_days'] ?? 7)) * 86400 < time()) {
            Db::run('DELETE FROM sessions WHERE id_hash = ?', [$s['id_hash']]);
            return;
        }
        $plain = Security::openWith(Security::sessionKey($tok), (string) $s['data_enc']);
        $data = $plain === null ? null : json_decode($plain, true);
        if (!is_array($data) || empty($data['accounts']) || !is_array($data['accounts'])) { return; }
        $s['accounts'] = $data['accounts'];
        $s['next'] = (int) ($data['next'] ?? 2);
        self::$session = $s;
        self::$token = $tok;
        $life = self::sessionSeconds();
        if ($s['expires_at'] - time() < $life - 60) {
            Db::run('UPDATE sessions SET expires_at = ? WHERE id_hash = ?', [time() + $life, $s['id_hash']]);
            self::setCookie($tok, $life);
        }
    }

    /** Zalogowana skrzynka (ta, którą się zalogowano) */
    public static function require(): array
    {
        if (!self::$session) { throw new HttpError('Niezalogowany', 401); }
        return ['email' => (string) self::$session['email']];
    }

    /** Origin musi pasować do hosta; token CSRF dla każdej zmiany stanu */
    public static function checkCsrf(bool $loginRoute): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin !== '') {
            $host = parse_url($origin, PHP_URL_HOST);
            $port = parse_url($origin, PHP_URL_PORT);
            $originHost = $host . ($port ? ':' . $port : '');
            if (!hash_equals(strtolower((string) ($_SERVER['HTTP_HOST'] ?? '')), strtolower($originHost))) {
                throw new HttpError('Niedozwolone źródło żądania', 403);
            }
        }
        if ($loginRoute) { return; }
        $hdr = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!self::$session || !is_string($hdr) || !hash_equals(self::$session['csrf'], $hdr)) {
            throw new HttpError('Błędny token CSRF, odśwież stronę', 403);
        }
    }

    // ---------------- blokada ----------------
    public static function isLocked(string $k): bool
    {
        $r = Db::one('SELECT until FROM attempts WHERE k = ?', [$k]);
        return $r && $r['until'] > time();
    }

    public static function fail(string $k): void
    {
        $r = Db::one('SELECT count, until FROM attempts WHERE k = ?', [$k]);
        $count = ($r && $r['until'] <= time()) ? (int) $r['count'] + 1 : 1;
        if ($r && $r['until'] > time()) { return; }
        $until = 0;
        if ($count >= self::MAX_FAILS) { $until = time() + self::LOCK_SECONDS; $count = 0; }
        Db::run('INSERT INTO attempts (k, count, until, updated) VALUES (?,?,?,?) ON CONFLICT(k) DO UPDATE SET count = excluded.count, until = excluded.until, updated = excluded.updated', [$k, $count, $until, time()]);
    }

    public static function clear(string $k): void
    {
        Db::run('DELETE FROM attempts WHERE k = ?', [$k]);
    }

    // ---------------- skrzynki w sesji ----------------
    public static function normEmail($v): string
    {
        $e = is_string($v) ? mb_strtolower(trim($v)) : '';
        if (strlen($e) > 254 || !preg_match('/^[a-z0-9.!#$%&\'*+\/=?^_`{|}~-]+@([a-z0-9-]+\.)+[a-z]{2,63}$/', $e)) {
            throw new HttpError('Podaj poprawny adres e-mail skrzynki', 400);
        }
        return $e;
    }

    private static function checkDomain(string $email, bool $verbose): void
    {
        if (!App::mailPolicy()) { throw new HttpError('Aplikacja nie jest skonfigurowana (brak serwera poczty)', 409, ['setup' => true]); }
        $domain = substr((string) strrchr($email, '@'), 1);
        $domains = App::allowedDomains();
        if (!in_array($domain, $domains, true)) {
            throw new HttpError($verbose
                ? 'Domena ' . $domain . ' nie jest obsługiwana na tym serwerze. Dozwolone: ' . ($domains ? implode(', ', $domains) : 'brak (ustaw allowed_domains w config.php)')
                : 'Ta skrzynka nie jest obsługiwana przez ten serwer', 400);
        }
    }

    private static function jsonList(string $j): array
    {
        $v = json_decode($j, true);
        return is_array($v) ? array_values($v) : [];
    }

    /** Pełny opis skrzynki dla MailService. Serwer, porty i szyfrowanie zawsze z config.php. */
    public static function buildAcc(array $a, array $all): array
    {
        $p = App::mailPolicy();
        $s = Db::one('SELECT display_name, save_sent, signature, aliases, templates FROM settings WHERE email = ?', [$a['email']]);
        return [
            'id' => (int) $a['id'], 'email' => $a['email'], 'password' => $a['password'],
            'display_name' => $s['display_name'] ?? '', 'save_sent' => (int) ($s['save_sent'] ?? 1), 'signature' => $s['signature'] ?? '',
            'aliases' => self::jsonList($s['aliases'] ?? '[]'), 'templates' => self::jsonList($s['templates'] ?? '[]'),
            'imap_host' => $p['host'] ?? '', 'imap_security' => $p['imap'][0] ?? 'tls', 'imap_port' => $p['imap'][1] ?? 0,
            'smtp_host' => $p['host'] ?? '', 'smtp_security' => $p['smtp'][0] ?? 'tls', 'smtp_port' => $p['smtp'][1] ?? 0,
            'username' => $a['email'], 'allow_invalid_cert' => 0,
            'own_domains' => array_values(array_unique(array_map(fn($x) => substr((string) strrchr($x['email'], '@'), 1), $all))),
        ];
    }

    /** Skrzynki zalogowanej sesji (z hasłami, tylko do użytku wewnętrznego) */
    public static function accounts(): array
    {
        self::require();
        $all = self::$session['accounts'];
        return array_map(fn($a) => self::buildAcc($a, $all), $all);
    }

    public static function account(int $id): ?array
    {
        foreach (self::accounts() as $a) { if ($a['id'] === $id) { return $a; } }
        return null;
    }

    public static function isPrimary(int $id): bool
    {
        return $id === (int) self::$session['accounts'][0]['id'];
    }

    /** Sprawdza login i hasło skrzynki na serwerze poczty. Liczy nieudane próby (adres + IP). */
    private static function verifyMailbox(string $email, string $password, bool $verboseDomain): void
    {
        self::checkDomain($email, $verboseDomain);
        $ik = 'ip:' . App::clientIp();
        $ek = 'acct:' . $email;
        if (self::isLocked($ek) || self::isLocked($ik)) {
            throw new HttpError('Zbyt wiele nieudanych prób. Spróbuj za 15 minut.', 429);
        }
        $acc = self::buildAcc(['id' => 0, 'email' => $email, 'password' => $password], [['email' => $email]]);
        try {
            (new MailService($acc))->imap();
        } catch (MailException $e) {
            if ($e->authFailed) {
                self::fail($ek); self::fail($ik);
                throw new HttpError('Błędny adres lub hasło', 401);
            }
            throw new HttpError($e->getMessage(), 502);
        }
    }

    /** Jeśli skrzynka ma włączone 2FA, wymaga i weryfikuje kod. */
    private static function checkTotp(string $email, $code): void
    {
        $row = Db::one('SELECT secret_enc, last FROM totp WHERE email = ? AND secret_enc IS NOT NULL', [$email]);
        if (!$row) { return; }
        if (!is_string($code) || $code === '') {
            throw new HttpError('Podaj kod z aplikacji uwierzytelniającej', 401, ['needTotp' => true]);
        }
        $c = Security::verifyTotp(Security::decrypt($row['secret_enc']), $code, (int) $row['last']);
        if ($c === null) {
            self::fail('acct:' . $email); self::fail('ip:' . App::clientIp());
            throw new HttpError('Nieprawidłowy kod 2FA', 401, ['needTotp' => true]);
        }
        Db::run('UPDATE totp SET last = ? WHERE email = ?', [$c, $email]);
    }

    /** Weryfikacja tokenu Cloudflare Turnstile (przed sprawdzeniem hasła, żeby boty nie zużywały limitu prób). */
    private static function checkTurnstile($token): void
    {
        $ts = App::turnstile();
        if (!$ts) { return; }
        if (!is_string($token) || $token === '' || strlen($token) > 2048) {
            throw new HttpError('Potwierdź, że nie jesteś botem (poczekaj na zakończenie weryfikacji)', 400, ['needBot' => true]);
        }
        $post = http_build_query(['secret' => $ts['secret'], 'response' => $token, 'remoteip' => App::clientIp()]);
        $url = (string) App::$config['turnstile_verify_url'];
        $body = false;
        if (function_exists('curl_init')) {
            $c = curl_init($url);
            curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $post, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8,
                CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS]);
            $body = curl_exec($c);
            curl_close($c);
        } else {
            $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => "Content-Type: application/x-www-form-urlencoded\r\n", 'content' => $post, 'timeout' => 8],
                'ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
            $body = @file_get_contents($url, false, $ctx);
        }
        $r = is_string($body) ? json_decode($body, true) : null;
        if (!is_array($r)) {
            // nie da się zweryfikować: odmawiamy (bezpieczniej), ale mówimy dlaczego
            throw new HttpError('Nie mogę połączyć się z Cloudflare, aby zweryfikować, że nie jesteś botem. Spróbuj za chwilę.', 502, ['needBot' => true]);
        }
        $host = strtolower(preg_replace('/:\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? '')));
        $hn = isset($r['hostname']) ? strtolower((string) $r['hostname']) : '';
        if (empty($r['success']) || ($hn !== '' && $host !== '' && $hn !== $host)) {
            throw new HttpError('Weryfikacja antybotowa nie powiodła się. Odśwież widżet i spróbuj ponownie.', 400, ['needBot' => true]);
        }
    }

    public static function login(array $b): array
    {
        $password = $b['password'] ?? null;
        if (!is_string($password) || $password === '' || strlen($password) > 1000) { throw new HttpError('Nieprawidłowe dane', 400); }
        $email = self::normEmail($b['email'] ?? null);
        self::checkTurnstile($b['cf'] ?? null);
        self::verifyMailbox($email, $password, false);
        self::checkTotp($email, $b['totp'] ?? null);
        self::clear('acct:' . $email);
        return self::startSession($email, $password);
    }

    public static function addAccount(array $b): array
    {
        self::require();
        $password = $b['password'] ?? null;
        if (!is_string($password) || $password === '' || strlen($password) > 1000) { throw new HttpError('Podaj hasło do skrzynki', 400); }
        $email = self::normEmail($b['email'] ?? null);
        $all = self::$session['accounts'];
        if (count($all) >= self::MAX_ACCOUNTS) { throw new HttpError('Maksymalnie ' . self::MAX_ACCOUNTS . ' skrzynek w jednej sesji', 400); }
        foreach ($all as $a) { if ($a['email'] === $email) { throw new HttpError('Ta skrzynka jest już dodana', 400); } }
        try {
            self::verifyMailbox($email, $password, true);
        } catch (HttpError $e) {
            // 401 oznacza w przeglądarce "sesja wygasła", a tu błąd dotyczy tylko dodawanej skrzynki
            throw $e->getCode() === 401 ? new HttpError($e->getMessage(), 400) : $e;
        }
        self::checkTotp($email, $b['totp'] ?? null);
        self::clear('acct:' . $email);
        $id = (int) self::$session['next'];
        $all[] = ['id' => $id, 'email' => $email, 'password' => $password];
        self::saveBlob($all, $id + 1);
        return self::account($id);
    }

    public static function removeAccount(int $id): void
    {
        self::require();
        if (self::isPrimary($id)) { throw new HttpError('Skrzynki, którą się zalogowano, nie można odłączyć (wyloguj się)', 400); }
        $all = array_values(array_filter(self::$session['accounts'], fn($a) => (int) $a['id'] !== $id));
        if (count($all) === count(self::$session['accounts'])) { throw new HttpError('Nie znaleziono konta', 404); }
        self::saveBlob($all, (int) self::$session['next']);
    }

    private static function saveBlob(array $all, int $next): void
    {
        $blob = Security::sealWith(Security::sessionKey((string) self::$token), json_encode(['accounts' => array_values($all), 'next' => $next]));
        Db::run('UPDATE sessions SET data_enc = ? WHERE id_hash = ?', [$blob, self::$session['id_hash']]);
        self::$session['accounts'] = array_values($all);
        self::$session['next'] = $next;
    }

    /** Potwierdzenie hasłem skrzynki, którą się zalogowano (przed zmianami 2FA) */
    public static function confirmPassword($pw): void
    {
        $email = self::require()['email'];
        $k = 'pw:' . $email;
        if (self::isLocked($k)) { throw new HttpError('Zbyt wiele nieudanych prób. Spróbuj za 15 minut.', 429); }
        $real = (string) self::$session['accounts'][0]['password'];
        if (!is_string($pw) || !hash_equals($real, $pw)) {
            self::fail($k);
            throw new HttpError('Błędne hasło skrzynki', 403);
        }
        self::clear($k);
    }

    public static function startSession(string $email, string $password): array
    {
        $tok = Security::token(32);
        $csrf = Security::token(24);
        $life = self::sessionSeconds();
        $blob = Security::sealWith(Security::sessionKey($tok), json_encode(['accounts' => [['id' => 1, 'email' => $email, 'password' => $password]], 'next' => 2]));
        Db::run('INSERT INTO sessions (id_hash, email, csrf, data_enc, created_at, expires_at, ip, ua) VALUES (?,?,?,?,?,?,?,?)',
            [hash('sha256', $tok), $email, $csrf, $blob, time(), time() + $life, App::clientIp(), mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 300)]);
        self::setCookie($tok, $life);
        // sprzątanie
        if (random_int(1, 20) === 1) {
            Db::run('DELETE FROM sessions WHERE expires_at < ?', [time()]);
            Db::run('DELETE FROM attempts WHERE until < ? AND updated < ?', [time(), time() - 86400]);
        }
        return ['ok' => true, 'email' => $email, 'csrf' => $csrf];
    }

    public static function logout(bool $everywhere = false): void
    {
        if (self::$session) {
            if ($everywhere) { Db::run('DELETE FROM sessions WHERE email = ?', [self::$session['email']]); }
            else { Db::run('DELETE FROM sessions WHERE id_hash = ?', [self::$session['id_hash']]); }
        }
        self::setCookie('', 0);
    }
}
