<?php
// Router API: api.php?r=/sciezka
declare(strict_types=1);

namespace Jmail;

final class Api
{
    public static function handle(): void
    {
        App::securityHeaders();
        header('Cache-Control: no-store');
        header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
        try {
            self::dispatch();
        } catch (HttpError $e) {
            self::json(['error' => $e->getMessage()] + $e->extra, $e->getCode() ?: 400);
        } catch (MailException $e) {
            self::json(['error' => $e->getMessage()], in_array($e->getCode(), [400, 404, 409, 413], true) ? $e->getCode() : 502);
        } catch (\Throwable $e) {
            error_log('jmail: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
            self::json(['error' => 'Błąd serwera'], 500);
        }
    }

    private static function json($data, int $status = 200): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    }

    private static function body(): array
    {
        $len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($len > 2 * 1024 * 1024) { throw new HttpError('Za duże żądanie', 413); }
        $ct = (string) ($_SERVER['CONTENT_TYPE'] ?? '');
        if (str_starts_with($ct, 'application/json')) {
            $raw = file_get_contents('php://input', false, null, 0, 2 * 1024 * 1024 + 1);
            if (strlen((string) $raw) > 2 * 1024 * 1024) { throw new HttpError('Za duże żądanie', 413); }
            $d = json_decode((string) $raw, true);
            return is_array($d) ? $d : [];
        }
        return $_POST;
    }

    private static function folder($v): string
    {
        $f = is_string($v) ? $v : 'INBOX';
        if ($f === '' || strlen($f) > 500 || preg_match('/[\r\n\0]/', $f)) { throw new HttpError('Nieprawidłowy folder', 400); }
        return $f;
    }

    private static function uid($v): int
    {
        if (!is_string($v) && !is_int($v)) { throw new HttpError('Nieprawidłowy UID', 400); }
        if (!preg_match('/^\d{1,10}$/', (string) $v) || (int) $v < 1) { throw new HttpError('Nieprawidłowy UID', 400); }
        return (int) $v;
    }

    private static function account(int $id, bool $enforce = true): array
    {
        Auth::require();
        $acc = Auth::account($id);
        if (!$acc) { throw new HttpError('Nie znaleziono konta', 404); }
        if ($enforce && !App::accountAllowed($acc)) {
            throw new HttpError('Ta skrzynka nie spełnia zasad serwera (dozwolony serwer i domeny w config.php). Odłącz ją.', 403);
        }
        return $acc;
    }

    private static function dispatch(): void
    {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        $r = (string) ($_GET['r'] ?? '');
        if (!App::httpsOk()) { throw new HttpError('Wymagane połączenie HTTPS', 400); }
        Auth::load();
        if ($method !== 'GET' && $method !== 'HEAD') { Auth::checkCsrf($r === '/login'); }

        if (!App::mailPolicy()) { throw new HttpError('Aplikacja nie jest jeszcze zainstalowana', 409, ['setup' => true]); }

        $m = [];
        switch (true) {
            case $r === '/public' && $method === 'GET':
                self::json(['turnstile' => App::turnstile()['site'] ?? null]);
                return;
            case $r === '/login' && $method === 'POST':
                self::json(Auth::login(self::body()));
                return;
            case $r === '/logout' && $method === 'POST':
                Auth::require();
                Auth::logout(!empty(self::body()['everywhere']));
                self::json(['ok' => true]);
                return;
            case $r === '/me' && $method === 'GET':
                $u = Auth::require();
                $row = Db::one('SELECT 1 AS x FROM totp WHERE email = ? AND secret_enc IS NOT NULL', [$u['email']]);
                self::json(['email' => $u['email'], 'csrf' => Auth::$session['csrf'], 'twofa' => (bool) $row, 'appName' => 'jmail',
                    'mailServer' => App::mailPolicy()['host'] ?? '', 'mailDomains' => App::allowedDomains()]);
                return;
            case $r === '/me/2fa/start' && $method === 'POST':
                self::twofaStart(self::body());
                return;
            case $r === '/me/2fa/confirm' && $method === 'POST':
                self::twofaConfirm(self::body());
                return;
            case $r === '/me/2fa/disable' && $method === 'POST':
                self::twofaDisable(self::body());
                return;
            case $r === '/accounts' && $method === 'GET':
                Auth::require();
                self::json(array_map([self::class, 'publicAcc'], Auth::accounts()));
                return;
            case $r === '/accounts' && $method === 'POST':
                self::json(self::publicAcc(Auth::addAccount(self::body())));
                return;
            case (bool) preg_match('#^/accounts/(\d+)$#', $r, $m) && $method === 'PUT':
                self::saveSettings(self::account((int) $m[1], false), self::body());
                return;
            case (bool) preg_match('#^/accounts/(\d+)$#', $r, $m) && $method === 'DELETE':
                self::account((int) $m[1], false);
                Auth::removeAccount((int) $m[1]);
                self::json(['ok' => true]);
                return;
            case (bool) preg_match('#^/accounts/(\d+)/folders$#', $r, $m) && $method === 'GET':
                self::json((new MailService(self::account((int) $m[1])))->folders());
                return;
            case (bool) preg_match('#^/accounts/(\d+)/thread$#', $r, $m) && $method === 'GET':
                self::json((new MailService(self::account((int) $m[1])))->thread(self::folder($_GET['folder'] ?? 'INBOX'), (int) ($_GET['uid'] ?? 0)));
                return;
            case (bool) preg_match('#^/accounts/(\d+)/quota$#', $r, $m) && $method === 'GET':
                self::json(['quota' => (new MailService(self::account((int) $m[1])))->quota()]);
                return;
            case (bool) preg_match('#^/accounts/(\d+)/contacts$#', $r, $m) && $method === 'GET':
                self::json((new MailService(self::account((int) $m[1])))->contacts());
                return;
            case (bool) preg_match('#^/accounts/(\d+)/messages$#', $r, $m) && $method === 'GET':
                $page = max(1, min(100000, (int) ($_GET['page'] ?? 1)));
                $q = trim(mb_substr(Mime::clean(is_string($_GET['q'] ?? null) ? $_GET['q'] : ''), 0, 200));
                self::json((new MailService(self::account((int) $m[1])))->listMessages(self::folder($_GET['folder'] ?? 'INBOX'), $page, $q, ($_GET['threads'] ?? '') === '1'));
                return;
            case (bool) preg_match('#^/accounts/(\d+)/messages/([^/]+)$#', $r, $m) && $method === 'GET':
                $acc = self::account((int) $m[1]);
                self::json((new MailService($acc))->getMessage(self::folder($_GET['folder'] ?? 'INBOX'), self::uid($m[2])));
                return;
            case (bool) preg_match('#^/accounts/(\d+)/messages/([^/]+)/body$#', $r, $m) && $method === 'GET':
                $acc = self::account((int) $m[1]);
                self::bodyPage((new MailService($acc))->bodyHtml(self::folder($_GET['folder'] ?? 'INBOX'), self::uid($m[2])), ($_GET['images'] ?? '') === '1');
                return;
            case (bool) preg_match('#^/accounts/(\d+)/messages/([^/]+)/attachments/([0-9.]+)$#', $r, $m) && $method === 'GET':
                $acc = self::account((int) $m[1]);
                if (!preg_match('/^\d+(\.\d+)*$/', $m[3])) { throw new HttpError('Brak załącznika', 404); }
                self::sendAttachment((new MailService($acc))->attachment(self::folder($_GET['folder'] ?? 'INBOX'), self::uid($m[2]), $m[3]), ($_GET['view'] ?? '') === '1');
                return;
            case (bool) preg_match('#^/accounts/(\d+)/flags$#', $r, $m) && $method === 'POST':
                $acc = self::account((int) $m[1]);
                $b = self::body();
                $uids = $b['uids'] ?? [];
                if (!is_array($uids) || count($uids) > 1000) { throw new HttpError('Nieprawidłowa lista', 400); }
                (new MailService($acc))->setFlags(self::folder($b['folder'] ?? 'INBOX'), $uids, array_filter((array) ($b['add'] ?? []), 'is_string'), array_filter((array) ($b['remove'] ?? []), 'is_string'));
                self::json(['ok' => true]);
                return;
            case (bool) preg_match('#^/accounts/(\d+)/move$#', $r, $m) && $method === 'POST':
                $acc = self::account((int) $m[1]);
                $b = self::body();
                $uids = $b['uids'] ?? [];
                if (!is_array($uids) || count($uids) > 1000 || !is_string($b['target'] ?? null)) { throw new HttpError('Nieprawidłowe dane', 400); }
                self::json((new MailService($acc))->move(self::folder($b['folder'] ?? 'INBOX'), $uids, self::folder($b['target'])));
                return;
            case (bool) preg_match('#^/accounts/(\d+)/delete$#', $r, $m) && $method === 'POST':
                $acc = self::account((int) $m[1]);
                $b = self::body();
                $uids = $b['uids'] ?? [];
                if (!is_array($uids) || count($uids) > 1000) { throw new HttpError('Nieprawidłowa lista', 400); }
                (new MailService($acc))->delete(self::folder($b['folder'] ?? 'INBOX'), $uids);
                self::json(['ok' => true]);
                return;
            case (bool) preg_match('#^/accounts/(\d+)/send$#', $r, $m) && $method === 'POST':
                self::send(self::account((int) $m[1]));
                return;
        }
        throw new HttpError('Nie znaleziono', 404);
    }

    /** Pola skrzynki widoczne dla przeglądarki (bez hasła) */
    public static function publicAcc(array $a): array
    {
        return ['id' => (int) $a['id'], 'email' => $a['email'], 'display_name' => $a['display_name'], 'save_sent' => (int) $a['save_sent'],
            'signature' => $a['signature'], 'aliases' => $a['aliases'] ?? [], 'templates' => $a['templates'] ?? [], 'primary' => Auth::isPrimary((int) $a['id']), 'position' => (int) $a['id']];
    }

    // ---------------------------------------------------------------- 2FA (dla skrzynki, którą się zalogowano)
    private static function twofaStart(array $b): void
    {
        $u = Auth::require();
        Auth::confirmPassword($b['password'] ?? null);
        $secret = Security::newTotpSecret();
        Db::run('INSERT INTO totp (email, pending_enc) VALUES (?,?) ON CONFLICT(email) DO UPDATE SET pending_enc = excluded.pending_enc', [$u['email'], Security::encrypt($secret)]);
        $label = rawurlencode('jmail:' . $u['email']);
        $uri = 'otpauth://totp/' . $label . '?secret=' . $secret . '&issuer=jmail&algorithm=SHA1&digits=6&period=30';
        $o = new \chillerlan\QRCode\QROptions();
        $o->outputType = \chillerlan\QRCode\Output\QROutputInterface::MARKUP_SVG;
        $o->outputBase64 = true;
        $o->addQuietzone = true;
        $o->drawLightModules = false;
        $qr = (new \chillerlan\QRCode\QRCode($o))->render($uri);
        self::json(['secret' => $secret, 'uri' => $uri, 'qr' => $qr]);
    }

    private static function twofaConfirm(array $b): void
    {
        $u = Auth::require();
        $row = Db::one('SELECT pending_enc FROM totp WHERE email = ?', [$u['email']]);
        if (!$row || !$row['pending_enc']) { throw new HttpError('Najpierw rozpocznij konfigurację 2FA', 400); }
        $secret = Security::decrypt($row['pending_enc']);
        $c = Security::verifyTotp($secret, (string) ($b['code'] ?? ''), 0);
        if ($c === null) { throw new HttpError('Nieprawidłowy kod. Sprawdź czas w telefonie i spróbuj ponownie.', 400); }
        Db::run('UPDATE totp SET secret_enc = ?, pending_enc = NULL, last = ? WHERE email = ?', [Security::encrypt($secret), $c, $u['email']]);
        // włączenie 2FA kończy inne sesje tej skrzynki
        Db::run('DELETE FROM sessions WHERE email = ? AND id_hash != ?', [$u['email'], Auth::$session['id_hash']]);
        self::json(['ok' => true]);
    }

    private static function twofaDisable(array $b): void
    {
        $u = Auth::require();
        Auth::confirmPassword($b['password'] ?? null);
        Db::run('DELETE FROM totp WHERE email = ?', [$u['email']]);
        self::json(['ok' => true]);
    }

    /** Tekst jednoliniowy lub wieloliniowy bez znaków sterujących (poza \n i tabulatorem), z limitem długości */
    private static function plain(mixed $v, int $max, bool $multiline = false): string
    {
        $t = is_string($v) ? str_replace("\r", '', $v) : '';
        $t = (string) preg_replace('/[^\P{C}\n\t]/u', '', $t);
        if (!$multiline) { $t = str_replace(["\n", "\t"], ' ', $t); }
        return mb_substr(trim($t), 0, $max);
    }

    /** Aliasy nadawcy: tylko adresy z domen konta hostingowego, maks. 10, bez duplikatów */
    private static function cleanAliases(mixed $v, array $acc): array
    {
        if (!is_array($v)) { throw new HttpError('Nieprawidłowa lista aliasów', 400); }
        $domains = App::allowedDomains();
        $seen = [strtolower($acc['email']) => true];
        $out = [];
        foreach ($v as $a) {
            if (!is_array($a)) { continue; }
            $email = strtolower(trim((string) ($a['email'] ?? '')));
            if ($email === '') { continue; }
            if (count($out) >= 10) { throw new HttpError('Maksymalnie 10 aliasów', 400); }
            if (!preg_match('/^[a-z0-9._+-]{1,64}@[a-z0-9.-]{1,190}$/', $email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) { throw new HttpError('Nieprawidłowy adres aliasu: ' . mb_substr($email, 0, 80), 400); }
            if (!in_array(substr($email, strrpos($email, '@') + 1), $domains, true)) { throw new HttpError('Alias musi należeć do domeny z Twojego konta: ' . $email, 400); }
            if (isset($seen[$email])) { continue; }
            $seen[$email] = true;
            $out[] = ['email' => $email, 'name' => self::plain($a['name'] ?? '', 120), 'sig' => self::plain($a['sig'] ?? '', 1000, true)];
        }
        return $out;
    }

    /** Szybkie odpowiedzi (czysty tekst): maks. 30, nazwa do 60 znaków, treść do 5000 */
    private static function cleanTemplates(mixed $v): array
    {
        if (!is_array($v)) { throw new HttpError('Nieprawidłowa lista szablonów', 400); }
        $out = [];
        foreach ($v as $t) {
            if (!is_array($t)) { continue; }
            $name = self::plain($t['name'] ?? '', 60); $text = self::plain($t['text'] ?? '', 5000, true);
            if ($name === '' && $text === '') { continue; }
            if ($name === '') { throw new HttpError('Każdy szablon musi mieć nazwę', 400); }
            if (count($out) >= 30) { throw new HttpError('Maksymalnie 30 szablonów', 400); }
            $out[] = ['name' => $name, 'text' => $text];
        }
        return $out;
    }

    // ---------------------------------------------------------------- ustawienia skrzynki (nazwa nadawcy, zapis wysłanych, stopka)
    private static function saveSettings(array $acc, array $b): void
    {
        $name = array_key_exists('display_name', $b) && is_string($b['display_name'])
            ? Mime::clean(str_replace(["\r", "\n"], ' ', mb_substr(trim($b['display_name']), 0, 120))) : $acc['display_name'];
        $save = array_key_exists('save_sent', $b) ? ((($b['save_sent'] === false) || ($b['save_sent'] === 0)) ? 0 : 1) : (int) $acc['save_sent'];
        $sig = array_key_exists('signature', $b) && is_string($b['signature']) ? Sanitizer::signature($b['signature']) : $acc['signature'];
        $aliases = array_key_exists('aliases', $b) ? self::cleanAliases($b['aliases'], $acc) : ($acc['aliases'] ?? []);
        $templates = array_key_exists('templates', $b) ? self::cleanTemplates($b['templates']) : ($acc['templates'] ?? []);
        Db::run('INSERT INTO settings (email, display_name, save_sent, signature, aliases, templates) VALUES (?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET display_name = excluded.display_name, save_sent = excluded.save_sent, signature = excluded.signature, aliases = excluded.aliases, templates = excluded.templates',
            [$acc['email'], $name, $save, $sig, json_encode($aliases, JSON_UNESCAPED_UNICODE), json_encode($templates, JSON_UNESCAPED_UNICODE)]);
        self::json(self::publicAcc(self::account((int) $acc['id'], false)));
    }

    // ---------------------------------------------------------------- treść, załączniki, wysyłka
    private static function bodyPage(string $html, bool $images): void
    {
        header_remove('Content-Security-Policy');
        header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:" . ($images ? ' https: http:' : '') . "; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; script-src 'none'");
        header('X-Frame-Options: SAMEORIGIN');
        header('Content-Type: text/html; charset=utf-8');
        echo '<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><base target="_blank">'
            . '<style>html,body{margin:0;padding:0}body{font:14px/1.5 Arial,Helvetica,sans-serif;color:#202124;word-wrap:break-word;overflow-wrap:anywhere}'
            . 'img{max-width:100%;height:auto}.plain{white-space:pre-wrap;font-family:inherit}blockquote{margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex}table{max-width:100%}</style>'
            . '</head><body>' . $html . '</body></html>';
    }

    private static function sendAttachment(array $a, bool $view): void
    {
        $name = preg_replace('/[\r\n"\\\\]/', '_', $a['filename']);
        $inline = $view && preg_match('#^image/(png|jpe?g|gif|webp)$#i', $a['contentType']);
        header_remove('Content-Security-Policy');
        header("Content-Security-Policy: default-src 'none'; img-src 'self'; sandbox");
        header('Content-Type: ' . ($inline ? strtolower($a['contentType']) : 'application/octet-stream'));
        $ascii = preg_replace('/[^\x20-\x7e]/', '_', $name);
        header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name));
        header('Content-Length: ' . strlen($a['content']));
        echo $a['content'];
    }

    private static function iniBytes(string $v): int
    {
        $v = trim($v);
        $n = (int) $v;
        return match (strtolower(substr($v, -1))) { 'g' => $n * 1073741824, 'm' => $n * 1048576, 'k' => $n * 1024, default => $n };
    }

    private static function send(array $acc): void
    {
        $len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        $limit = min(self::iniBytes((string) ini_get('post_max_size')) ?: PHP_INT_MAX, (int) App::$config['max_upload_mb'] * 1048576 + 5 * 1048576);
        if ($len > $limit) { throw new HttpError('Załączniki są za duże (limit: ' . round($limit / 1048576) . ' MB)', 413); }
        $files = [];
        $total = 0;
        if (!empty($_FILES['attachments'])) {
            $f = $_FILES['attachments'];
            if (!is_array($f['name'])) { // pojedynczy plik wysłany bez []
                $f = array_map(fn($v) => [$v], $f);
            }
            if (count($f['name']) > 20) { throw new HttpError('Maksymalnie 20 załączników', 413); }
            foreach ($f['name'] as $i => $n) {
                if ($f['error'][$i] === UPLOAD_ERR_NO_FILE) { continue; }
                if ($f['error'][$i] !== UPLOAD_ERR_OK) { throw new HttpError('Załącznik „' . mb_substr((string) $n, 0, 80) . '” jest za duży lub uszkodzony', 413); }
                $total += (int) $f['size'][$i];
                $files[] = ['name' => mb_substr(str_replace(["\r", "\n", '/', '\\'], '_', (string) $n), 0, 200), 'type' => (string) $f['type'][$i], 'content' => (string) file_get_contents($f['tmp_name'][$i])];
            }
        }
        if ($total > (int) App::$config['max_upload_mb'] * 1048576) { throw new HttpError('Załączniki przekraczają ' . App::$config['max_upload_mb'] . ' MB', 413); }
        $b = $_POST;
        foreach (['fwdFolder', 'replyFolder'] as $k) { if (!empty($b[$k])) { $b[$k] = self::folder($b[$k]); } }
        foreach (['fwdUid', 'replyUid'] as $k) { if (!empty($b[$k])) { $b[$k] = self::uid($b[$k]); } }
        $svc = new MailService($acc);
        $res = $svc->send($b, $files);
        if (!empty($b['replyFolder']) && !empty($b['replyUid'])) {
            try { $svc->setFlags($b['replyFolder'], [$b['replyUid']], ['\\Answered'], []); } catch (\Throwable) { /* */ }
        }
        self::json($res);
    }
}
