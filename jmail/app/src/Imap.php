<?php
// Minimalny, bezpieczny klient IMAP4rev1 (bez rozszerzenia php-imap). Zawsze szyfrowany: TLS albo obowiązkowy STARTTLS.
declare(strict_types=1);

namespace Jmail;

final class Imap
{
    /** @var resource|null */
    private $s = null;
    private int $tag = 0;
    /** @var string[] */
    public array $caps = [];
    public ?string $selected = null;
    public bool $selectedReadOnly = false;
    public int $exists = 0;
    public int $uidValidity = 0;
    private const MAX_LITERAL = 60 * 1024 * 1024;

    public function __construct(
        private string $host,
        private int $port,
        private string $security,
        private bool $allowInvalidCert = false,
        private int $timeout = 25,
    ) {
        if (!in_array($security, ['tls', 'starttls'], true)) {
            throw new MailException('Dozwolone tylko połączenia szyfrowane');
        }
    }

    public function __destruct()
    {
        if ($this->s) {
            @fwrite($this->s, 'Z' . ($this->tag + 1) . " LOGOUT\r\n");
            @fclose($this->s);
        }
    }

    public function connect(string $user, string $pass): void
    {
        $ctx = stream_context_create(['ssl' => Tls::contextOptions($this->host, $this->allowInvalidCert)]);
        $errno = 0; $errstr = '';
        $s = @stream_socket_client('tcp://' . $this->host . ':' . $this->port, $errno, $errstr, $this->timeout, STREAM_CLIENT_CONNECT, $ctx);
        if (!$s) {
            throw MailException::friendly($errstr ?: 'connection failed', 'IMAP');
        }
        $this->s = $s;
        stream_set_timeout($s, $this->timeout);
        if ($this->security === 'tls') {
            $this->enableTls();
        }
        $greet = $this->readLine();
        if (!preg_match('/^\* (OK|PREAUTH)/i', $greet)) {
            throw new MailException('IMAP: nieoczekiwana odpowiedź serwera');
        }
        if ($this->security === 'starttls') {
            $this->capability();
            if (!in_array('STARTTLS', $this->caps, true)) {
                throw new MailException('IMAP: serwer nie obsługuje STARTTLS (połączenie byłoby nieszyfrowane)');
            }
            $this->command('STARTTLS');
            $this->enableTls();
        }
        $this->capability();
        if (in_array('LOGINDISABLED', $this->caps, true)) {
            throw new MailException('IMAP: serwer nie pozwala na logowanie');
        }
        try {
            $lits = [];
            $this->command('LOGIN ' . self::arg($user, $lits) . ' ' . self::arg($pass, $lits), $lits);
        } catch (MailException $e) {
            $e = new MailException('Logowanie do serwera poczty nie powiodło się (zły login lub hasło)', 400);
            $e->authFailed = true;
            throw $e;
        }
        $this->capability();
    }

    private function enableTls(): void
    {
        $method = STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT;
        if (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT')) {
            $method |= STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT;
        }
        $err = '';
        set_error_handler(function ($no, $msg) use (&$err) { $err .= $msg . ' '; return true; });
        try {
            $ok = stream_socket_enable_crypto($this->s, true, $method);
        } finally {
            restore_error_handler();
        }
        if ($ok !== true) {
            throw MailException::friendly($err ?: 'TLS handshake failed', 'IMAP');
        }
    }

    public function capability(): void
    {
        $r = $this->command('CAPABILITY');
        foreach ($r['untagged'] as $u) {
            if (preg_match('/^\* CAPABILITY (.*)$/i', $u['raw'], $m)) {
                $this->caps = array_map('strtoupper', preg_split('/\s+/', trim($m[1])));
            }
        }
    }

    public function has(string $cap): bool
    {
        return in_array(strtoupper($cap), $this->caps, true);
    }

    // ------------------------------------------------------------------ niskopoziomowe I/O

    private function readLine(): string
    {
        $line = fgets($this->s, 1024 * 1024);
        if ($line === false) {
            $meta = stream_get_meta_data($this->s);
            throw new MailException($meta['timed_out'] ? 'Przekroczono czas odpowiedzi serwera IMAP' : 'Serwer IMAP zamknął połączenie', 502);
        }
        return $line;
    }

    private function readBytes(int $n): string
    {
        $buf = '';
        while (strlen($buf) < $n) {
            $chunk = fread($this->s, min(65536, $n - strlen($buf)));
            if ($chunk === false || $chunk === '') {
                $meta = stream_get_meta_data($this->s);
                if ($meta['timed_out'] || feof($this->s)) {
                    throw new MailException('Przerwane połączenie z serwerem IMAP', 502);
                }
            } else {
                $buf .= $chunk;
            }
        }
        return $buf;
    }

    private function write(string $data): void
    {
        $len = strlen($data);
        for ($w = 0; $w < $len;) {
            $n = fwrite($this->s, substr($data, $w));
            if ($n === false || $n === 0) {
                throw new MailException('Błąd zapisu do serwera IMAP', 502);
            }
            $w += $n;
        }
    }

    /**
     * Wysyła komendę. $literals: dane wstawiane jako literały w miejscu "{}" w komendzie.
     * @return array{untagged: list<array{raw:string, lits:list<string>}>, status:string, text:string}
     */
    public function command(string $cmd, array $literals = []): array
    {
        $tag = 'A' . (++$this->tag);
        $parts = explode("\x01LIT\x01", $cmd);
        $nonSync = $this->has('LITERAL+');
        $out = $tag . ' ' . $parts[0];
        foreach ($literals as $i => $lit) {
            if ($nonSync) {
                $out .= '{' . strlen($lit) . "+}\r\n" . $lit . $parts[$i + 1];
            } else {
                $this->write($out . '{' . strlen($lit) . "}\r\n");
                $out = '';
                $cont = $this->readLine();
                while (str_starts_with($cont, '* ')) {
                    $cont = $this->readLine();
                }
                if (!str_starts_with($cont, '+')) {
                    throw new MailException('IMAP: serwer odrzucił dane: ' . trim($cont));
                }
                $out = $lit . $parts[$i + 1];
            }
        }
        $this->write($out . "\r\n");
        return $this->readResponse($tag);
    }

    /** Wstawia literał (dowolne bajty) do komendy - użyj razem z parametrem $literals */
    public static function lit(): string
    {
        return "\x01LIT\x01";
    }

    private function readResponse(string $tag): array
    {
        $untagged = [];
        for (;;) {
            [$raw, $lits] = $this->readLogicalLine();
            if (str_starts_with($raw, $tag . ' ')) {
                $rest = substr($raw, strlen($tag) + 1);
                $status = strtoupper(strtok($rest, ' '));
                $text = trim((string) substr($rest, strlen($status)));
                if ($status !== 'OK') {
                    throw new MailException('IMAP: ' . mb_substr($text, 0, 200), 502, $status);
                }
                return ['untagged' => $untagged, 'status' => $status, 'text' => $text];
            }
            if (str_starts_with($raw, '+')) {
                continue;
            }
            $untagged[] = ['raw' => $raw, 'lits' => $lits];
        }
    }

    /** Czyta jedną logiczną linię odpowiedzi; literały zastępuje znacznikiem \0<n>\0 */
    private function readLogicalLine(): array
    {
        $raw = '';
        $lits = [];
        for (;;) {
            $line = $this->readLine();
            if (preg_match('/\{(\d+)\}\r\n$/', $line, $m)) {
                $n = (int) $m[1];
                if ($n > self::MAX_LITERAL) {
                    throw new MailException('Wiadomość jest zbyt duża', 413);
                }
                $raw .= substr($line, 0, -strlen($m[0])) . "\0" . count($lits) . "\0";
                $lits[] = $this->readBytes($n);
                continue;
            }
            $raw .= rtrim($line, "\r\n");
            return [$raw, $lits];
        }
    }

    // ------------------------------------------------------------------ parser odpowiedzi

    /** Zamienia linię odpowiedzi na zagnieżdżone tablice tokenów */
    public static function parse(string $raw, array $lits): array
    {
        $pos = 0;
        $len = strlen($raw);
        $stack = [[]];
        while ($pos < $len) {
            $c = $raw[$pos];
            if ($c === ' ') { $pos++; continue; }
            if ($c === '(') { $stack[] = []; $pos++; continue; }
            if ($c === ')') {
                $list = array_pop($stack);
                if (!$stack) { $stack = [[]]; }
                $stack[count($stack) - 1][] = $list;
                $pos++;
                continue;
            }
            if ($c === '"') {
                $pos++;
                $s = '';
                while ($pos < $len && $raw[$pos] !== '"') {
                    if ($raw[$pos] === '\\' && $pos + 1 < $len) { $pos++; }
                    $s .= $raw[$pos++];
                }
                $pos++;
                $stack[count($stack) - 1][] = $s;
                continue;
            }
            if ($c === "\0") {
                $end = strpos($raw, "\0", $pos + 1);
                $idx = (int) substr($raw, $pos + 1, $end - $pos - 1);
                $stack[count($stack) - 1][] = $lits[$idx] ?? '';
                $pos = $end + 1;
                continue;
            }
            // atom (z obsługą sekcji w nawiasach kwadratowych, np. BODY[HEADER.FIELDS (A B)]<0>)
            $start = $pos;
            $depth = 0;
            while ($pos < $len) {
                $ch = $raw[$pos];
                if ($ch === '[') { $depth++; }
                elseif ($ch === ']') { $depth--; }
                elseif ($depth <= 0 && ($ch === ' ' || $ch === '(' || $ch === ')')) { break; }
                $pos++;
            }
            $atom = substr($raw, $start, $pos - $start);
            $stack[count($stack) - 1][] = strtoupper($atom) === 'NIL' ? null : $atom;
        }
        while (count($stack) > 1) {
            $list = array_pop($stack);
            $stack[count($stack) - 1][] = $list;
        }
        return $stack[0];
    }

    /** Lista par klucz-wartość z odpowiedzi FETCH -> tablica asocjacyjna (klucze wielkimi literami) */
    public static function pairs(array $list): array
    {
        $out = [];
        for ($i = 0; $i + 1 < count($list); $i += 2) {
            $out[strtoupper((string) $list[$i])] = $list[$i + 1];
        }
        return $out;
    }

    // ------------------------------------------------------------------ kodowanie argumentów

    /** Argument tekstowy: zwykły cudzysłów albo literał (dla znaków specjalnych / nie-ASCII) */
    public static function arg(string $s, array &$lits): string
    {
        if ($s === '' || preg_match('/[\x00-\x1f\x7f-\xff"\\\\]/', $s)) {
            $lits[] = $s;
            return self::lit();
        }
        return '"' . $s . '"';
    }

    public static function quote(string $s): string
    {
        if (preg_match('/[\x00\r\n]/', $s)) {
            throw new MailException('Niedozwolone znaki', 400);
        }
        return '"' . addcslashes($s, "\"\\") . '"';
    }

    /** Nazwa folderu w zmodyfikowanym UTF-7 (RFC 3501) */
    public static function mailbox(string $utf8): string
    {
        return self::quote(mb_convert_encoding($utf8, 'UTF7-IMAP', 'UTF-8'));
    }

    public static function decodeMailbox(string $m): string
    {
        $d = @mb_convert_encoding($m, 'UTF-8', 'UTF7-IMAP');
        return $d === false || $d === '' ? $m : $d;
    }

    public static function uidSet(array $uids): string
    {
        $clean = [];
        foreach ($uids as $u) {
            if (is_int($u) || (is_string($u) && ctype_digit($u))) {
                $n = (int) $u;
                if ($n > 0) { $clean[] = $n; }
            }
        }
        return implode(',', array_unique($clean));
    }

    // ------------------------------------------------------------------ komendy wysokiego poziomu

    public function select(string $folder, bool $readOnly = false): void
    {
        if ($this->selected === $folder && $this->selectedReadOnly === $readOnly) {
            $this->command('NOOP');
            return;
        }
        try {
            $r = $this->command(($readOnly ? 'EXAMINE ' : 'SELECT ') . self::mailbox($folder));
        } catch (MailException $e) {
            // dołączamy odpowiedź serwera poczty, żeby błąd był możliwy do zdiagnozowania (np. "Mailbox doesn't exist", limit połączeń)
            $why = preg_replace('/^IMAP:\s*/', '', $e->getMessage());
            throw new MailException('Nie można otworzyć folderu: ' . $folder . ($why !== '' ? ' (serwer poczty: ' . $why . ')' : ''), $e->getCode() === 502 && $e->imapStatus === null ? 502 : 404);
        }
        $this->selected = $folder;
        $this->selectedReadOnly = $readOnly;
        $this->exists = 0;
        foreach ($r['untagged'] as $u) {
            if (preg_match('/^\* (\d+) EXISTS/i', $u['raw'], $m)) { $this->exists = (int) $m[1]; }
            if (preg_match('/\[UIDVALIDITY (\d+)\]/i', $u['raw'], $m)) { $this->uidValidity = (int) $m[1]; }
        }
    }

    /** @return array<int, array> lista wyników FETCH (pary) */
    public function fetch(string $set, string $items, bool $uid = true): array
    {
        $r = $this->command(($uid ? 'UID FETCH ' : 'FETCH ') . $set . ' (' . $items . ')');
        $out = [];
        foreach ($r['untagged'] as $u) {
            if (!preg_match('/^\* (\d+) FETCH /i', $u['raw'], $m)) {
                if (preg_match('/^\* (\d+) EXISTS/i', $u['raw'], $mm)) { $this->exists = (int) $mm[1]; }
                continue;
            }
            $tokens = self::parse($u['raw'], $u['lits']);
            $data = self::pairs($tokens[3] ?? []);
            $data['SEQ'] = (int) $m[1];
            $out[] = $data;
        }
        return $out;
    }

    /** @return int[] */
    public function search(string $criteria, array $literals = []): array
    {
        $r = $this->command('UID SEARCH ' . $criteria, $literals);
        $ids = [];
        foreach ($r['untagged'] as $u) {
            if (preg_match('/^\* SEARCH(.*)$/i', $u['raw'], $m)) {
                foreach (preg_split('/\s+/', trim($m[1])) as $x) {
                    if (ctype_digit($x)) { $ids[] = (int) $x; }
                }
            }
        }
        return $ids;
    }

    public function append(string $folder, string $raw, array $flags = []): void
    {
        $this->command('APPEND ' . self::mailbox($folder) . ' (' . implode(' ', $flags) . ') ' . self::lit(), [$raw]);
    }
}
