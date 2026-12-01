<?php
// Kryptografia: szyfrowanie haseł skrzynek (AES-256-GCM), hasła użytkowników, TOTP
declare(strict_types=1);

namespace Jmail;

final class Security
{
    private static ?string $key = null;

    public static function init(string $keyFile): void
    {
        if (!is_file($keyFile)) {
            $dir = dirname($keyFile);
            if (!is_dir($dir)) { @mkdir($dir, 0700, true); }
            $raw = base64_encode(random_bytes(32));
            $php = "<?php\n// Klucz szyfrujący jmail. NIE USUWAJ i zrób kopię zapasową.\nreturn '" . $raw . "';\n";
            if (@file_put_contents($keyFile, $php, LOCK_EX) === false) {
                throw new \RuntimeException('Nie mogę zapisać pliku klucza: ' . $keyFile . ' (sprawdź uprawnienia zapisu)');
            }
            @chmod($keyFile, 0600);
        }
        $b64 = require $keyFile;
        $k = base64_decode((string) $b64, true);
        if ($k === false || strlen($k) !== 32) {
            throw new \RuntimeException('Uszkodzony plik klucza: ' . $keyFile);
        }
        self::$key = hash_hkdf('sha256', $k, 32, 'jmail:data-encryption:v1');
    }

    public static function encrypt(string $plain): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $ct = openssl_encrypt($plain, 'aes-256-gcm', self::$key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        return 'v1:' . base64_encode($iv . $tag . $ct);
    }

    public static function decrypt(string $s): string
    {
        if (!str_starts_with($s, 'v1:')) { throw new \RuntimeException('Nieznany format danych'); }
        $b = base64_decode(substr($s, 3), true);
        $pt = openssl_decrypt(substr($b, 28), 'aes-256-gcm', self::$key, OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16));
        if ($pt === false) {
            throw new HttpError('Nie można odszyfrować hasła skrzynki (zmienił się klucz?). Wpisz hasło ponownie w ustawieniach skrzynki.', 409);
        }
        return $pt;
    }

    /** Klucz szyfrujący dane sesji: wyprowadzony z tokenu, który jest tylko w ciasteczku przeglądarki (nie ma go w bazie ani w plikach serwera) */
    public static function sessionKey(string $token): string
    {
        return hash_hkdf('sha256', $token, 32, 'jmail:session-secret:v1');
    }

    public static function sealWith(string $key, string $plain): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $ct = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        return 'v1:' . base64_encode($iv . $tag . $ct);
    }

    public static function openWith(string $key, string $s): ?string
    {
        if (!str_starts_with($s, 'v1:')) { return null; }
        $b = base64_decode(substr($s, 3), true);
        if ($b === false || strlen($b) < 28) { return null; }
        $pt = openssl_decrypt(substr($b, 28), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16));
        return $pt === false ? null : $pt;
    }

    public static function hashPassword(string $pw): string
    {
        $pw = class_exists(\Normalizer::class) ? (string) \Normalizer::normalize($pw, \Normalizer::FORM_KC) : $pw;
        if (defined('PASSWORD_ARGON2ID')) {
            return password_hash($pw, PASSWORD_ARGON2ID);
        }
        return password_hash(hash_hmac('sha256', $pw, 'jmail-prehash'), PASSWORD_BCRYPT, ['cost' => 12]);
    }

    public static function verifyPassword(string $pw, string $hash): bool
    {
        $pw = class_exists(\Normalizer::class) ? (string) \Normalizer::normalize($pw, \Normalizer::FORM_KC) : $pw;
        if (str_starts_with($hash, '$2y$')) {
            return password_verify(hash_hmac('sha256', $pw, 'jmail-prehash'), $hash);
        }
        return password_verify($pw, $hash);
    }

    public static function token(int $bytes = 32): string
    {
        return rtrim(strtr(base64_encode(random_bytes($bytes)), '+/', '-_'), '=');
    }

    // ---------------- TOTP (RFC 6238) ----------------
    private const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public static function newTotpSecret(): string
    {
        $bytes = random_bytes(20);
        $bits = '';
        foreach (str_split($bytes) as $c) { $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT); }
        $out = '';
        foreach (str_split($bits, 5) as $chunk) { $out .= self::B32[bindec(str_pad($chunk, 5, '0'))]; }
        return $out;
    }

    private static function b32decode(string $s): string
    {
        $bits = '';
        foreach (str_split(strtoupper(rtrim($s, '='))) as $c) {
            $i = strpos(self::B32, $c);
            if ($i !== false) { $bits .= str_pad(decbin($i), 5, '0', STR_PAD_LEFT); }
        }
        $out = '';
        foreach (str_split($bits, 8) as $byte) {
            if (strlen($byte) === 8) { $out .= chr(bindec($byte)); }
        }
        return $out;
    }

    public static function hotp(string $secret, int $counter): string
    {
        $h = hash_hmac('sha1', pack('J', $counter), self::b32decode($secret), true);
        $o = ord($h[19]) & 15;
        $v = (unpack('N', substr($h, $o, 4))[1] & 0x7fffffff) % 1000000;
        return str_pad((string) $v, 6, '0', STR_PAD_LEFT);
    }

    /** Zwraca licznik, który pasował (ochrona przed ponownym użyciem), albo null */
    public static function verifyTotp(string $secret, string $code, int $last = 0): ?int
    {
        $code = preg_replace('/\s+/', '', $code);
        if (!preg_match('/^\d{6}$/', $code)) { return null; }
        $now = intdiv(time(), 30);
        foreach ([$now - 1, $now, $now + 1] as $c) {
            if ($c > $last && hash_equals(self::hotp($secret, $c), $code)) { return $c; }
        }
        return null;
    }
}
