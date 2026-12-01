<?php
declare(strict_types=1);

namespace Jmail;

final class App
{
    public static array $config = [];
    public static string $root = '';

    private const DEFAULTS = [
        'mail_server' => '',
        'mail_imap' => 'tls:993',
        'mail_smtp' => 'tls:465',
        'allowed_domains' => [],
        'require_https' => true,
        'trust_proxy_https' => false,
        'client_ip_header' => '',
        'turnstile_site_key' => '',
        'turnstile_secret' => '',
        'turnstile_verify_url' => 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        'session_hours' => 12,
        'session_max_days' => 7,
        'max_upload_mb' => 25,
        'data_dir' => '',
        'key_file' => '',
    ];

    public static function boot(string $root): void
    {
        self::$root = $root;
        ini_set('display_errors', '0');
        ini_set('zend.exception_ignore_args', '1');   // ślady stosu w logach nie zawierają argumentów (czyli haseł skrzynek)
        ini_set('log_errors', '1');
        date_default_timezone_set('UTC');
        mb_internal_encoding('UTF-8');
        $cfgFile = $root . '/config.php';
        $cfg = is_file($cfgFile) ? require $cfgFile : [];
        self::$config = (is_array($cfg) ? $cfg : []) + self::DEFAULTS;
        Security::init(self::keyFile());
        Db::init(self::dataDir());
    }

    private static ?array $domainsCache = null;

    /** Serwer poczty z config.php: ['host' => ..., 'imap' => [sec, port], 'smtp' => [sec, port]] albo null */
    public static function mailPolicy(): ?array
    {
        $host = strtolower(trim((string) self::$config['mail_server']));
        if ($host === '' || !preg_match('/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/', $host)) { return null; }
        $parse = function (string $v): array {
            if (!preg_match('/^(tls|starttls):(\d{1,5})$/', strtolower(trim($v)), $m) || (int) $m[2] < 1 || (int) $m[2] > 65535) {
                throw new \RuntimeException('config.php: mail_imap / mail_smtp muszą mieć postać "tls:993" lub "starttls:143" (połączenia bez szyfrowania są niedozwolone)');
            }
            return [$m[1], (int) $m[2]];
        };
        return ['host' => $host, 'imap' => $parse((string) self::$config['mail_imap']), 'smtp' => $parse((string) self::$config['mail_smtp'])];
    }

    /** Cloudflare Turnstile przy logowaniu (ochrona przed botami). null = wyłączone. */
    public static function turnstile(): ?array
    {
        $site = trim((string) self::$config['turnstile_site_key']);
        $secret = trim((string) self::$config['turnstile_secret']);
        $re = '/^[0-9A-Za-z_-]{10,100}$/';
        if (!preg_match($re, $site) || !preg_match($re, $secret)) { return null; }
        return ['site' => $site, 'secret' => $secret];
    }

    /** Domeny dozwolone dla skrzynek: z config.php albo wykryte z konta hostingowego (DirectAdmin: ~/domains/<domena>) */
    public static function allowedDomains(): array
    {
        if (self::$domainsCache !== null) { return self::$domainsCache; }
        $re = '/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/';
        $list = array_values(array_filter(array_map(fn($d) => strtolower(trim((string) $d)), (array) self::$config['allowed_domains']), fn($d) => (bool) preg_match($re, $d)));
        if (!$list) {
            $path = str_replace('\\', '/', realpath(self::$root) ?: self::$root);
            $pos = strpos($path, '/domains/');
            if ($pos !== false) {
                $dir = substr($path, 0, $pos) . '/domains';
                foreach ((array) @scandir($dir) as $d) {
                    $d = strtolower((string) $d);
                    if (preg_match($re, $d) && is_dir($dir . '/' . $d)) { $list[] = $d; }
                }
            }
        }
        sort($list);
        return self::$domainsCache = array_values(array_unique($list));
    }

    /** Czy skrzynka spełnia politykę (serwer + domena + login = adres) - sprawdzane przy każdym użyciu */
    public static function accountAllowed(array $acc): bool
    {
        $p = self::mailPolicy();
        if (!$p) { return false; }
        $domain = strtolower(substr((string) strrchr((string) $acc['email'], '@'), 1));
        return $acc['imap_host'] === $p['host'] && $acc['smtp_host'] === $p['host']
            && in_array($domain, self::allowedDomains(), true)
            && strtolower((string) $acc['username']) === strtolower((string) $acc['email']);
    }

    public static function dataDir(): string
    {
        return rtrim(self::$config['data_dir'] ?: self::$root . '/data', '/');
    }

    public static function keyFile(): string
    {
        return self::$config['key_file'] ?: self::$root . '/app/key.php';
    }

    public static function isHttps(): bool
    {
        if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') { return true; }
        if ((string) ($_SERVER['SERVER_PORT'] ?? '') === '443') { return true; }
        if (self::$config['trust_proxy_https'] && strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') { return true; }
        return false;
    }

    public static function httpsOk(): bool
    {
        return self::isHttps() || !self::$config['require_https'];
    }

    public static function clientIp(): string
    {
        $h = (string) self::$config['client_ip_header'];
        if ($h !== '' && !empty($_SERVER[$h])) {
            $ip = trim(explode(',', (string) $_SERVER[$h])[0]);
            if (filter_var($ip, FILTER_VALIDATE_IP)) { return $ip; }
        }
        return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    }

    public static function securityHeaders(): void
    {
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: no-referrer');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()');
        header('Cross-Origin-Opener-Policy: same-origin');
        header('Cross-Origin-Resource-Policy: same-origin');   // inne strony nie mogą osadzać ani odczytywać naszych zasobów
        if (self::isHttps()) { header('Strict-Transport-Security: max-age=31536000; includeSubDomains'); }
        header_remove('X-Powered-By');
    }

    /** Lista kontroli środowiska dla kreatora instalacji */
    public static function checks(bool $probe, bool $mail = true): array
    {
        $c = [];
        $c[] = ['name' => 'PHP 8.1 lub nowszy', 'ok' => PHP_VERSION_ID >= 80100, 'info' => PHP_VERSION];
        foreach (['pdo_sqlite', 'openssl', 'mbstring', 'iconv', 'dom'] as $ext) {
            $c[] = ['name' => 'Rozszerzenie ' . $ext, 'ok' => extension_loaded($ext)];
        }
        $c[] = ['name' => 'Połączenie HTTPS', 'ok' => self::isHttps(), 'info' => self::isHttps() ? '' : 'Włącz certyfikat SSL (Let\'s Encrypt) w panelu hostingu'];
        $c[] = ['name' => 'Zapis w katalogu danych', 'ok' => is_writable(self::dataDir())];
        if ($mail) {
            $p = null;
            try { $p = self::mailPolicy(); } catch (\Throwable) { /* */ }
            $c[] = ['name' => 'Serwer poczty (mail_server w config.php)', 'ok' => (bool) $p, 'info' => $p ? $p['host'] : 'Wpisz nazwę serwera, np. host123456.hostido.net.pl'];
            $d = self::allowedDomains();
            $c[] = ['name' => 'Domeny skrzynek', 'ok' => (bool) $d, 'info' => $d ? implode(', ', $d) : 'Nie wykryto domen. Wpisz je w allowed_domains w config.php'];
        }
        if ($probe) {
            $exposed = self::dataDirExposed();
            $c[] = ['name' => 'Katalog danych niedostępny z internetu', 'ok' => $exposed === false,
                'info' => $exposed === null ? 'Nie udało się sprawdzić automatycznie. Otwórz w przeglądarce adres .../data/probe.txt: powinien pokazać błąd 403 lub 404.' :
                    ($exposed ? 'Serwer nie obsługuje plików .htaccess. Przenieś katalog data poza public_html i ustaw data_dir w config.php.' : '')];
        }
        return $c;
    }

    /** true = dane są publicznie dostępne (źle), false = zablokowane, null = nie wiadomo */
    public static function dataDirExposed(): ?bool
    {
        $dir = self::dataDir();
        if (!str_starts_with(realpath($dir) ?: $dir, realpath(self::$root) ?: self::$root)) { return false; } // poza aplikacją
        $token = 'JMAIL-PROBE: jesli widzisz ten tekst w przegladarce, katalog data jest publiczny - przenies go poza public_html';
        if (!is_file($dir . '/probe.txt')) { @file_put_contents($dir . '/probe.txt', $token); }
        $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
        if (!preg_match('/^[a-z0-9.-]+(:\d+)?$/i', $host)) { return null; }
        $base = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
        $url = (self::isHttps() ? 'https://' : 'http://') . $host . $base . '/data/probe.txt';
        $body = null;
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 4, CURLOPT_CONNECTTIMEOUT => 3,
                CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS, CURLOPT_PROXY => '', CURLOPT_NOPROXY => '*']);
            $res = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_close($ch);
            if ($res === false || $code === 0) { $body = null; } else { $body = $code === 200 ? (string) $res : ''; }
        }
        if ($body === null) { return null; }
        return str_contains($body, 'JMAIL-PROBE');
    }
}
