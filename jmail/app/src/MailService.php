<?php
// Operacje pocztowe: foldery, lista, odczyt, flagi, przenoszenie, wysyłka
declare(strict_types=1);

namespace Jmail;

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception as MailerException;

final class MailService
{
    private ?Imap $imap = null;
    private const SPECIAL_ORDER = ['\\Inbox', '\\Flagged', '\\Drafts', '\\Sent', '\\Archive', '\\Junk', '\\Trash'];
    private const NAME_GUESS = [
        '\\Sent' => '/^(sent|sent items|sent messages|wysłane|elementy wysłane)$/iu',
        '\\Trash' => '/^(trash|deleted|deleted items|deleted messages|kosz|elementy usunięte)$/iu',
        '\\Junk' => '/^(junk|spam|junk e-?mail|wiadomości-śmieci)$/iu',
        '\\Drafts' => '/^(drafts|kopie robocze|wersje robocze)$/iu',
        '\\Archive' => '/^(archive|archiwum)$/iu',
    ];

    public function __construct(private array $acc, private ?string $password = null) {}

    private function pass(): string
    {
        return $this->password ?? (string) $this->acc['password'];
    }

    public function imap(): Imap
    {
        if (!$this->imap) {
            $i = new Imap($this->acc['imap_host'], (int) $this->acc['imap_port'], $this->acc['imap_security'], (bool) $this->acc['allow_invalid_cert']);
            $i->connect($this->acc['username'], $this->pass());
            $this->imap = $i;
        }
        return $this->imap;
    }

    // ---------------------------------------------------------------- test połączenia
    public function test(): void
    {
        try { $this->imap(); }
        catch (MailException $e) { throw new HttpError(str_starts_with($e->getMessage(), 'IMAP') ? $e->getMessage() : 'IMAP: ' . $e->getMessage(), 400); }
        try {
            $m = $this->mailer();
            if (!$m->smtpConnect()) { throw new HttpError('SMTP: nie udało się połączyć', 400); }
            $m->smtpClose();
        } catch (MailerException $e) {
            throw new HttpError('SMTP: ' . $this->smtpError($e->getMessage()), 400);
        }
    }

    private function smtpError(string $m): string
    {
        return match (true) {
            (bool) preg_match('/authenticate/i', $m) => 'logowanie nie powiodło się (zły login lub hasło)',
            (bool) preg_match('/certificate|SSL|TLS|crypto/i', $m) => 'certyfikat TLS serwera jest nieprawidłowy lub STARTTLS niedostępny',
            (bool) preg_match('/connect/i', $m) => 'nie można połączyć się z serwerem (host/port)',
            default => mb_substr(strip_tags($m), 0, 200),
        };
    }

    // ---------------------------------------------------------------- foldery
    public function folders(): array
    {
        $imap = $this->imap();
        $useStatus = $imap->has('LIST-STATUS');
        $ret = [];
        if ($imap->has('SPECIAL-USE')) { $ret[] = 'SPECIAL-USE'; }
        if ($useStatus) { $ret[] = 'STATUS (MESSAGES UNSEEN)'; }
        $r = $imap->command('LIST "" "*"' . ($ret ? ' RETURN (' . implode(' ', $ret) . ')' : ''));
        $folders = [];
        $status = [];
        foreach ($r['untagged'] as $u) {
            $t = Imap::parse($u['raw'], $u['lits']);
            if (strtoupper((string) ($t[1] ?? '')) === 'LIST') {
                $flags = array_map('strtolower', array_map('strval', (array) $t[2]));
                $path = (string) $t[4];
                $folders[$path] = ['flags' => $flags, 'delim' => $t[3] ?? null];
            } elseif (strtoupper((string) ($t[1] ?? '')) === 'STATUS') {
                $status[(string) $t[2]] = Imap::pairs((array) $t[3]);
            }
        }
        $out = [];
        foreach ($folders as $path => $f) {
            if (in_array('\\noselect', $f['flags'], true) || in_array('\\nonexistent', $f['flags'], true)) { continue; }
            if (!$useStatus) {
                try {
                    $s = $imap->command('STATUS ' . Imap::quote((string) $path) . ' (MESSAGES UNSEEN)');
                    foreach ($s['untagged'] as $u) { $t = Imap::parse($u['raw'], $u['lits']); $status[$path] = Imap::pairs((array) ($t[3] ?? [])); }
                } catch (MailException) { /* */ }
            }
            $name = Imap::decodeMailbox((string) $path);
            $delim = is_string($f['delim']) && $f['delim'] !== '' ? $f['delim'] : null;
            $short = $delim && str_contains($name, $delim) ? substr($name, strrpos($name, $delim) + strlen($delim)) : $name;
            $special = strtoupper($name) === 'INBOX' ? '\\Inbox' : null;
            foreach (['\\sent' => '\\Sent', '\\trash' => '\\Trash', '\\junk' => '\\Junk', '\\drafts' => '\\Drafts', '\\archive' => '\\Archive', '\\flagged' => '\\Flagged'] as $fl => $role) {
                if (!$special && in_array($fl, $f['flags'], true)) { $special = $role; }
            }
            if (!$special) {
                foreach (self::NAME_GUESS as $role => $re) { if (preg_match($re, $short)) { $special = $role; } }
            }
            $st = $status[$path] ?? [];
            $out[] = [
                'path' => $name, 'name' => $short, 'delimiter' => $delim, 'specialUse' => $special,
                'depth' => $delim ? substr_count($name, $delim) : 0,
                'unseen' => (int) ($st['UNSEEN'] ?? 0), 'messages' => (int) ($st['MESSAGES'] ?? 0),
            ];
        }
        $seen = [];
        foreach ($out as &$f) {
            if ($f['specialUse']) {
                if (isset($seen[$f['specialUse']])) { $f['specialUse'] = null; } else { $seen[$f['specialUse']] = true; }
            }
        }
        unset($f);
        usort($out, function ($a, $b) {
            $ia = array_search($a['specialUse'], self::SPECIAL_ORDER, true); $ib = array_search($b['specialUse'], self::SPECIAL_ORDER, true);
            $ia = $ia === false ? 99 : $ia; $ib = $ib === false ? 99 : $ib;
            return $ia <=> $ib ?: strcoll($a['path'], $b['path']);
        });
        return $out;
    }

    private function findSpecial(string $role): ?string
    {
        foreach ($this->folders() as $f) { if ($f['specialUse'] === $role) { return $f['path']; } }
        return null;
    }

    // ---------------------------------------------------------------- lista
    public function listMessages(string $folder, int $page, string $q, bool $threads = false): array
    {
        $imap = $this->imap();
        $imap->select($folder, true);
        $pageSize = 50;
        $total = $imap->exists;
        $uidMode = false;
        $rows = null;
        $tmembers = [];
        $heavy = 'UID FLAGS INTERNALDATE RFC822.SIZE ENVELOPE BODYSTRUCTURE';
        if ($threads && $q === '') {
            // widok wątków: ostatnie THREAD_WINDOW wiadomości są grupowane, starsze idą jako zwykła lista
            if (!$total) { return ['total' => 0, 'messages' => [], 'threads' => true]; }
            $tg = $this->threadGroups($imap);
            $groups = $tg['groups'];
            $nG = count($groups);
            $tailTotal = $tg['start'] - 1;
            $total = $nG + $tailTotal;
            $from = ($page - 1) * $pageSize;
            if ($from >= $total) { return ['total' => $total, 'messages' => [], 'threads' => true]; }
            $take = min($pageSize, $total - $from);
            $latest = [];
            for ($i = $from; $i < $from + $take && $i < $nG; $i++) {
                $latest[] = $groups[$i]['latest'];
                if (count($groups[$i]['members']) > 1) { $tmembers[$groups[$i]['latest']] = $groups[$i]['members']; }
            }
            $rows = $latest ? $imap->fetch(implode(',', $latest), $heavy, true) : [];
            $tailCount = $take - count($latest);
            if ($tailCount > 0) {
                $end = $tailTotal - max(0, $from - $nG);
                $rows = array_merge($rows, $imap->fetch(max(1, $end - $tailCount + 1) . ':' . $end, $heavy, false));
            }
        } elseif ($q !== '') {
            $lits = [];
            try {
                $uids = $imap->search('CHARSET UTF-8 TEXT ' . Imap::arg($q, $lits), $lits);
            } catch (MailException $e) {
                if (preg_match('/[\x80-\xff]/', $q)) { throw $e; }
                $lits = [];
                $uids = $imap->search('TEXT ' . Imap::arg($q, $lits), $lits);
            }
            rsort($uids);
            $total = count($uids);
            $slice = array_slice($uids, ($page - 1) * $pageSize, $pageSize);
            if (!$slice) { return ['total' => $total, 'messages' => []]; }
            $range = implode(',', $slice);
            $uidMode = true;
        } else {
            if (!$total) { return ['total' => 0, 'messages' => []]; }
            $end = $total - ($page - 1) * $pageSize;
            if ($end < 1) { return ['total' => $total, 'messages' => []]; }
            $start = max(1, $end - $pageSize + 1);
            $range = $start . ':' . $end;
        }
        if ($rows === null) { $rows = $imap->fetch($range, $heavy, $uidMode); }
        usort($rows, fn($a, $b) => $b['SEQ'] <=> $a['SEQ']);

        // podgląd treści: pierwsze 2 KB części tekstowej, cache w bazie
        $prefix = $this->acc['email'] . ':' . $imap->uidValidity . ':' . $folder . ':';
        $keys = array_map(fn($r) => $prefix . $r['UID'], $rows);
        $cached = [];
        if ($keys) {
            foreach (Db::all('SELECT k, v FROM snippets WHERE k IN (' . implode(',', array_fill(0, count($keys), '?')) . ')', $keys) as $c) { $cached[$c['k']] = $c['v']; }
        }
        $groups = [];
        $structs = [];
        foreach ($rows as $r) {
            $structs[$r['UID']] = Mime::structure($r['BODYSTRUCTURE'] ?? null);
            if (isset($cached[$prefix . $r['UID']])) { continue; }
            $bp = Mime::bodyParts($structs[$r['UID']]);
            $node = $bp['plain'] ?? $bp['html'];
            if (!$node) { $cached[$prefix . $r['UID']] = ''; continue; }
            $groups[$node['part']][] = [$r['UID'], $node];
        }
        $ins = Db::pdo()->prepare('INSERT OR REPLACE INTO snippets (k, v, at) VALUES (?,?,?)');
        foreach ($groups as $part => $items) {
            $byUid = [];
            foreach ($items as [$uid, $node]) { $byUid[$uid] = $node; }
            try {
                foreach ($imap->fetch(implode(',', array_keys($byUid)), 'UID BODY.PEEK[' . $part . ']<0.2048>') as $f) {
                    $uid = (int) $f['UID'];
                    $node = $byUid[$uid] ?? null;
                    if (!$node) { continue; }
                    $raw = '';
                    foreach ($f as $k => $v) { if (str_starts_with((string) $k, 'BODY[')) { $raw = (string) $v; } }
                    $text = $this->decodeSnippet($raw, $node);
                    $cached[$prefix . $uid] = $text;
                    $ins->execute([$prefix . $uid, $text, time()]);
                }
            } catch (MailException) { /* podgląd jest opcjonalny */ }
        }
        if (random_int(1, 50) === 1) { Db::run('DELETE FROM snippets WHERE at < ?', [time() - 30 * 86400]); }

        $msgs = [];
        foreach ($rows as $r) {
            $env = $r['ENVELOPE'] ?? [];
            $flags = array_map('strtolower', array_map('strval', (array) ($r['FLAGS'] ?? [])));
            $date = self::isoDate($env[0] ?? null) ?? self::isoDate($r['INTERNALDATE'] ?? null);
            $msgs[] = [
                'uid' => (int) $r['UID'],
                'subject' => Mime::decodeHeader($env[1] ?? ''),
                'from' => Mime::addresses($env[2] ?? null),
                'to' => Mime::addresses($env[5] ?? null),
                'date' => $date,
                'seen' => in_array('\\seen', $flags, true),
                'flagged' => in_array('\\flagged', $flags, true),
                'answered' => in_array('\\answered', $flags, true),
                'attachments' => Mime::hasAttachments($structs[$r['UID']]),
                'size' => (int) ($r['RFC822.SIZE'] ?? 0),
                'snippet' => $cached[$prefix . $r['UID']] ?? '',
            ];
            if (isset($tmembers[(int) $r['UID']])) {
                $info = array_map(fn($m) => self::memberInfo($m), $tmembers[(int) $r['UID']]);
                $last = count($msgs) - 1;
                $msgs[$last]['thread'] = $info;
                $msgs[$last]['count'] = count($info);
                $msgs[$last]['seen'] = !in_array(false, array_column($info, 'seen'), true);
            }
        }
        return ['total' => $total, 'messages' => $msgs] + ($threads && $q === '' ? ['threads' => true] : []);
    }

    private const THREAD_WINDOW = 1000;

    private static function cleanId($v): ?string
    {
        return is_string($v) && preg_match('/<[^<>\s]+>/', $v, $m) ? strtolower($m[0]) : null;
    }

    /** @return array{0:string,1:bool} temat bez przedrostków Re:/Fwd:/Odp: oraz czy je miał */
    private static function baseSubject(string $subject): array
    {
        $s = trim($subject);
        $reply = false;
        while (preg_match('/^(re|fwd?|odp|odpowiedź|sv|aw|vs|antw|rv|tr|відп|пер)\s*(\[\d+\])?\s*:\s*/iu', $s, $m)) {
            $s = substr($s, strlen($m[0]));
            $reply = true;
        }
        return [mb_strtolower(preg_replace('/\s+/u', ' ', trim($s))), $reply];
    }

    private static function memberInfo(array $r): array
    {
        $env = $r['ENVELOPE'] ?? [];
        $flags = array_map('strtolower', array_map('strval', (array) ($r['FLAGS'] ?? [])));
        return [
            'uid' => (int) $r['UID'],
            'seen' => in_array('\\seen', $flags, true),
            'flagged' => in_array('\\flagged', $flags, true),
            'from' => Mime::addresses($env[2] ?? null),
            'to' => Mime::addresses($env[5] ?? null),
            'date' => self::isoDate($env[0] ?? null) ?? self::isoDate($r['INTERNALDATE'] ?? null),
        ];
    }

    /**
     * Grupuje ostatnie wiadomości folderu w wątki (nagłówki Message-ID / In-Reply-To, a gdy ich brakuje,
     * ten sam temat z przedrostkiem Re:). Nic nie jest zapisywane.
     * @return array{groups: list<array{latest:int, members:list<array>}>, start:int}  grupy od najnowszej
     */
    private function threadGroups(Imap $imap): array
    {
        $total = $imap->exists;
        if ($total < 1) { return ['groups' => [], 'start' => 1]; }
        $start = max(1, $total - self::THREAD_WINDOW + 1);
        $rows = $imap->fetch($start . ':' . $total, 'UID FLAGS INTERNALDATE ENVELOPE', false);
        usort($rows, fn($a, $b) => $a['SEQ'] <=> $b['SEQ']);
        $n = count($rows);
        $parent = $n ? range(0, $n - 1) : [];
        $find = function (int $x) use (&$parent): int {
            while ($parent[$x] !== $x) { $parent[$x] = $parent[$parent[$x]]; $x = $parent[$x]; }
            return $x;
        };
        $union = function (int $a, int $b) use (&$parent, $find): void {
            $ra = $find($a); $rb = $find($b);
            if ($ra !== $rb) { $parent[max($ra, $rb)] = min($ra, $rb); }
        };
        $byId = [];
        foreach ($rows as $i => $r) {
            $id = self::cleanId($r['ENVELOPE'][9] ?? null);
            if ($id !== null && !isset($byId[$id])) { $byId[$id] = $i; }
        }
        $byReply = [];
        $buckets = [];
        $bucketReply = [];
        foreach ($rows as $i => $r) {
            $env = $r['ENVELOPE'] ?? [];
            $rep = self::cleanId($env[8] ?? null);
            if ($rep !== null) {
                if (isset($byId[$rep])) { $union($i, $byId[$rep]); }
                if (isset($byReply[$rep])) { $union($i, $byReply[$rep]); } else { $byReply[$rep] = $i; }
            }
            [$base, $isRe] = self::baseSubject(Mime::decodeHeader($env[1] ?? ''));
            if ($base !== '') {
                $buckets[$base][] = $i;
                $bucketReply[$base] = ($bucketReply[$base] ?? false) || $isRe || $rep !== null;
            }
        }
        foreach ($buckets as $base => $idx) {
            if (count($idx) > 1 && $bucketReply[$base]) { foreach ($idx as $j) { $union($j, $idx[0]); } }
        }
        $g = [];
        foreach ($rows as $i => $r) { $g[$find($i)][] = $r; }
        $groups = [];
        foreach ($g as $members) {
            $last = end($members);
            $groups[] = ['latest' => (int) $last['UID'], 'seq' => (int) $last['SEQ'], 'members' => $members];
        }
        usort($groups, fn($a, $b) => $b['seq'] <=> $a['seq']);
        return ['groups' => $groups, 'start' => $start];
    }

    /** Wiadomości wątku, do którego należy $uid (do widoku konwersacji). Poza oknem wątków: tylko ta wiadomość. */
    public function thread(string $folder, int $uid): array
    {
        $imap = $this->imap();
        $imap->select($folder, true);
        foreach ($this->threadGroups($imap)['groups'] as $g) {
            foreach ($g['members'] as $m) {
                if ((int) $m['UID'] === $uid) { return array_map(fn($x) => self::memberInfo($x), $g['members']); }
            }
        }
        return [];
    }

    /**
     * Zajętość skrzynki (IMAP QUOTA, RFC 2087). Zwraca null, gdy serwer nie podaje limitu.
     * @return array{used:int,limit:int}|null  wartości w bajtach
     */
    public function quota(): ?array
    {
        $imap = $this->imap();
        if (!$imap->has('QUOTA')) { return null; }
        try {
            $res = $imap->command('GETQUOTAROOT ' . Imap::mailbox('INBOX'));
        } catch (MailException $e) {
            return null; // brak limitów na koncie to nie błąd
        }
        foreach ($res['untagged'] as $u) {
            if (preg_match('/^\*?\s*QUOTA\s+\S+\s+\((.*)\)\s*$/i', $u['raw'], $m)
                && preg_match('/\bSTORAGE\s+(\d+)\s+(\d+)/i', $m[1], $q) && (int) $q[2] > 0) {
                return ['used' => (int) $q[1] * 1024, 'limit' => (int) $q[2] * 1024];
            }
        }
        return null;
    }

    /**
     * Podpowiedzi adresów budowane na bieżąco z poczty: do kogo pisałeś (Wysłane: Do, DW) i kto pisał do Ciebie (Odebrane: Od).
     * Nic nie jest zapisywane w bazie jmail. Wynik trafia tylko do przeglądarki (pamięć okna).
     * @return array<int, array{email:string,name:string,sent:int,recv:int}>
     */
    public function contacts(): array
    {
        $imap = $this->imap();
        $own = [];
        foreach ([$this->acc['email']] as $e) { $own[strtolower($e)] = true; }
        $map = [];
        $add = function (array $list, string $kind, int $rank) use (&$map, $own) {
            foreach ($list as $a) {
                $addr = strtolower(trim($a['address']));
                if (!filter_var($addr, FILTER_VALIDATE_EMAIL) || strlen($addr) > 254 || isset($own[$addr])) { continue; }
                if ($kind === 'recv' && preg_match('/(^|[._+-])(no-?reply|donotreply|mailer-daemon|bounce[sd]?|postmaster)([._+-]|@)/i', $addr)) { continue; }
                $name = trim(Mime::clean(str_replace(["\r", "\n"], ' ', $a['name'])));
                if (str_contains($name, '@') || mb_strlen($name) > 80) { $name = ''; }
                $c = &$map[$addr];
                if (!isset($c)) { $c = ['email' => $addr, 'name' => '', 'sent' => 0, 'recv' => 0, 'last' => 0]; }
                $c[$kind]++;
                if ($c['name'] === '' || ($kind === 'sent' && $name !== '')) { $c['name'] = $name !== '' ? $name : $c['name']; }
                $c['last'] = max($c['last'], $rank);
                unset($c);
            }
        };
        $scan = function (string $folder, callable $each) use ($imap) {
            try {
                $imap->select($folder, true);
                $n = $imap->exists;
                if (!$n) { return; }
                $rows = $imap->fetch(max(1, $n - 299) . ':' . $n, 'ENVELOPE', false);
                foreach ($rows as $r) { $each($r['ENVELOPE'] ?? [], (int) $r['SEQ']); }
            } catch (MailException) { /* brak folderu = brak podpowiedzi z niego */ }
        };
        $sent = $this->findSpecial('\\Sent');
        if ($sent) {
            $scan($sent, function ($env, $seq) use ($add) {
                $add(Mime::addresses($env[5] ?? null), 'sent', $seq);
                $add(Mime::addresses($env[6] ?? null), 'sent', $seq);
            });
        }
        $inbox = $this->findSpecial('\\Inbox') ?? 'INBOX';
        $scan($inbox, function ($env, $seq) use ($add) { $add(Mime::addresses($env[2] ?? null), 'recv', $seq); });
        // najpierw ci, do których pisałeś; potem według liczby kontaktów i świeżości
        usort($map, fn($a, $b) => [$b['sent'] > 0, $b['sent'] * 3 + $b['recv'], $b['last']] <=> [$a['sent'] > 0, $a['sent'] * 3 + $a['recv'], $a['last']]);
        return array_map(fn($c) => ['email' => $c['email'], 'name' => $c['name'], 'sent' => $c['sent'], 'recv' => $c['recv']], array_slice(array_values($map), 0, 500));
    }

    private function decodeSnippet(string $raw, array $node): string
    {
        if ($node['encoding'] === 'base64') {
            $b = preg_replace('/[^A-Za-z0-9+\/=]/', '', $raw);
            $raw = (string) base64_decode(substr($b, 0, strlen($b) - strlen($b) % 4));
        } elseif ($node['encoding'] === 'quoted-printable') {
            $raw = quoted_printable_decode(preg_replace('/=[0-9A-Fa-f]?$/', '', $raw));
        }
        $text = Mime::toUtf8($raw, $node['params']['charset'] ?? null);
        if ($node['type'] === 'text/html') { $text = Mime::htmlToText($text); }
        return Mime::snippet($text);
    }

    public static function isoDate($d): ?string
    {
        if (!is_string($d) || $d === '') { return null; }
        $d = preg_replace('/\s*\([^)]*\)\s*$/', '', $d);
        $t = strtotime($d);
        return $t ? gmdate('Y-m-d\TH:i:s\Z', $t) : null;
    }

    // ---------------------------------------------------------------- pojedyncza wiadomość
    private function loadMeta(string $folder, int $uid): array
    {
        $imap = $this->imap();
        $imap->select($folder, true);
        $rows = $imap->fetch((string) $uid, 'UID FLAGS RFC822.SIZE ENVELOPE BODYSTRUCTURE BODY.PEEK[HEADER.FIELDS (REFERENCES REPLY-TO AUTHENTICATION-RESULTS RECEIVED-SPF)]');
        $row = null;
        foreach ($rows as $r) { if ((int) ($r['UID'] ?? 0) === $uid) { $row = $r; } }
        if (!$row) { throw new HttpError('Wiadomość nie istnieje', 404); }
        $row['STRUCT'] = Mime::structure($row['BODYSTRUCTURE'] ?? null);
        $hdr = '';
        foreach ($row as $k => $v) { if (str_starts_with((string) $k, 'BODY[HEADER')) { $hdr = (string) $v; } }
        $row['HDR'] = $hdr;
        return $row;
    }

    private function fetchPart(int $uid, string $part, int $max = 40 * 1024 * 1024): string
    {
        if (!preg_match('/^\d+(\.\d+)*$/', $part)) { throw new HttpError('Nieprawidłowa część', 400); }
        foreach ($this->imap()->fetch((string) $uid, 'UID BODY.PEEK[' . $part . ']') as $r) {
            if ((int) ($r['UID'] ?? 0) !== $uid) { continue; }
            foreach ($r as $k => $v) { if (str_starts_with((string) $k, 'BODY[')) { return (string) $v; } }
        }
        return '';
    }

    /** Pierwsze bajty części (zdekodowane) - do rozpoznania typu po zawartości */
    private function partHead(int $uid, array $node, int $len = 2048): string
    {
        foreach ($this->imap()->fetch((string) $uid, 'UID BODY.PEEK[' . $node['part'] . ']<0.' . $len . '>') as $r) {
            foreach ($r as $k => $v) {
                if (!str_starts_with((string) $k, 'BODY[')) { continue; }
                $raw = (string) $v;
                if ($node['encoding'] === 'base64') {
                    $b = preg_replace('/[^A-Za-z0-9+\/=]/', '', $raw);
                    return (string) base64_decode(substr($b, 0, strlen($b) - strlen($b) % 4));
                }
                return $node['encoding'] === 'quoted-printable' ? quoted_printable_decode($raw) : $raw;
            }
        }
        return '';
    }

    /** Odczyt kodów QR z obrazków (wymaga rozszerzenia GD; bez niego pomijane) */
    private function qrCodes(int $uid, array $nodes): array
    {
        if (!extension_loaded('gd') || !class_exists(\chillerlan\QRCode\QRCode::class)) { return []; }
        $out = [];
        foreach (array_slice($nodes, 0, 4) as $n) {
            if ($n['size'] > 2 * 1024 * 1024 || !preg_match('#^image/(png|jpe?g|gif)$#', $n['type'])) { continue; }
            try {
                $bin = Mime::decodeTransfer($this->fetchPart($uid, $n['part']), $n['encoding']);
                $info = @getimagesizefromstring($bin);
                if (!$info || $info[0] * $info[1] > 12_000_000) { continue; }
                $o = new \chillerlan\QRCode\QROptions();
                $o->readerUseImagickIfAvailable = false;
                $res = (new \chillerlan\QRCode\QRCode($o))->readFromBlob($bin);
                $data = trim((string) $res->data);
                if ($data !== '') { $out[] = mb_substr($data, 0, 500); }
            } catch (\Throwable) { /* brak kodu QR */ }
        }
        return $out;
    }

    private function partText(int $uid, ?array $node): string
    {
        if (!$node) { return ''; }
        $raw = $this->fetchPart($uid, $node['part']);
        return Mime::toUtf8(Mime::decodeTransfer($raw, $node['encoding']), $node['params']['charset'] ?? null);
    }

    public function getMessage(string $folder, int $uid): array
    {
        $m = $this->loadMeta($folder, $uid);
        $env = $m['ENVELOPE'];
        $flags = array_map('strtolower', array_map('strval', (array) ($m['FLAGS'] ?? [])));
        $bp = Mime::bodyParts($m['STRUCT']);
        $text = $bp['plain'] ? $this->partText($uid, $bp['plain']) : ($bp['html'] ? trim(preg_replace('/[ \t]+/', ' ', Mime::htmlToText($this->partText($uid, $bp['html'])))) : '');
        $html = $bp['html'] ? $this->partText($uid, $bp['html']) : '';
        $refs = [];
        if (preg_match('/^References:\s*(.+?)(?:\r?\n(?!\s)|$)/ims', $m['HDR'], $mm)) {
            preg_match_all('/<[^<>\s]+>/', $mm[1], $all);
            $refs = $all[0];
        }
        $atts = [];
        $risks = [];
        $images = [];
        foreach (Mime::leaves($m['STRUCT']) as $n) {
            if (str_starts_with($n['type'], 'image/') && ($n['id'] || Mime::isAttachment($n))) { $images[] = $n; }
            if (!Mime::isAttachment($n)) { continue; }
            $fname = $n['filename'] ?: ($n['type'] === 'message/rfc822' ? 'wiadomosc.eml' : 'zalacznik-' . $n['part']);
            $head = null;
            if ($n['size'] < 30 * 1024 * 1024 && !preg_match('#^(image/(png|jpe?g|gif|webp)|audio/|video/)#', $n['type'])) {
                try { $head = $this->partHead($uid, $n); } catch (MailException) { $head = null; }
            }
            $risk = Phishing::attachmentRisk($fname, $n['type'], $head);
            $risks[] = $risk;
            $atts[] = [
                'idx' => $n['part'],
                'filename' => $fname,
                'contentType' => $n['type'], 'size' => $n['encoding'] === 'base64' ? (int) floor($n['size'] * 3 / 4) : $n['size'],
                'risk' => $risk ? ['level' => $risk[0], 'reason' => $risk[1]] : null,
            ];
        }
        $from = Mime::addresses($env[2] ?? null);
        $replyToList = preg_match('/^Reply-To:/im', $m['HDR']) ? Mime::addresses($env[4] ?? null) : [];
        $own = array_merge(App::allowedDomains(), (array) ($this->acc['own_domains'] ?? []));
        $own = array_values(array_unique(array_filter($own)));
        $analysis = Phishing::analyze([
            'from' => $from, 'replyTo' => $replyToList, 'subject' => Mime::decodeHeader($env[1] ?? ''), 'text' => $text,
            'html' => $this->renderBody($m, $uid), 'auth' => Phishing::authResults($m['HDR']),
            'attachments' => $risks, 'qr' => $this->qrCodes($uid, $images), 'own' => $own,
            'knownSender' => fn(string $addr) => $this->knownSender($folder, $addr),
        ]);
        return [
            'uid' => $uid,
            'subject' => Mime::decodeHeader($env[1] ?? ''),
            'from' => Mime::addresses($env[2] ?? null),
            'to' => Mime::addresses($env[5] ?? null),
            'cc' => Mime::addresses($env[6] ?? null),
            'replyTo' => $replyToList,
            'date' => self::isoDate($env[0] ?? null),
            'messageId' => is_string($env[9] ?? null) && preg_match('/^<[^<>\s]+>$/', trim($env[9])) ? trim($env[9]) : null,
            'references' => $refs,
            'text' => $text,
            'hasHtml' => $html !== '',
            'remoteImages' => (bool) (preg_match('/<img[^>]+src\s*=\s*["\']?\s*(https?:)?\/\//i', $html) || preg_match('/url\(\s*["\']?\s*(https?:)?\/\//i', $html)),
            'flagged' => in_array('\\flagged', $flags, true),
            'seen' => in_array('\\seen', $flags, true),
            'attachments' => $atts,
            'warnings' => $analysis['warnings'],
            'suspiciousLinks' => $analysis['suspiciousLinks'],
        ];
    }

    /** Czy już korespondowaliśmy z tym adresem (wysłaliśmy do niego coś) */
    private function knownSender(string $folder, string $addr): bool
    {
        if (!filter_var($addr, FILTER_VALIDATE_EMAIL)) { return false; }
        try {
            // "znajomy" = ktoś, do kogo sami coś wysłaliśmy (sama liczba otrzymanych maili nic nie znaczy - atakujący może wysłać kilka)
            $imap = $this->imap();
            $sent = $this->findSpecial('\\Sent');
            if ($sent) {
                $imap->select($sent, true);
                $lits = [];
                if ($imap->search('TO ' . Imap::arg($addr, $lits), $lits)) { return true; }
            }
        } catch (MailException) { return true; } // w razie wątpliwości nie straszymy
        return false;
    }

    public function bodyHtml(string $folder, int $uid): string
    {
        return $this->renderBody($this->loadMeta($folder, $uid), $uid);
    }

    private function renderBody(array $m, int $uid): string
    {
        $bp = Mime::bodyParts($m['STRUCT']);
        if ($bp['html']) {
            $html = $this->partText($uid, $bp['html']);
            // obrazki osadzone (cid:) -> data:
            $byCid = [];
            foreach (Mime::leaves($m['STRUCT']) as $n) {
                if ($n['id'] && str_starts_with($n['type'], 'image/') && $n['size'] < 7 * 1024 * 1024) { $byCid[$n['id']] = $n; }
            }
            if ($byCid) {
                $html = preg_replace_callback('/cid:([^"\'\s)>]+)/i', function ($mm) use ($byCid, $uid) {
                    $n = $byCid[rawurldecode($mm[1])] ?? null;
                    if (!$n || !preg_match('#^image/(png|jpe?g|gif|webp|bmp)$#', $n['type'])) { return 'about:blank'; }
                    return 'data:' . $n['type'] . ';base64,' . base64_encode(Mime::decodeTransfer($this->fetchPart($uid, $n['part']), $n['encoding']));
                }, $html);
            }
        } else {
            $text = $bp['plain'] ? $this->partText($uid, $bp['plain']) : '';
            $esc = htmlspecialchars($text, ENT_QUOTES, 'UTF-8');
            $esc = preg_replace('#\bhttps?://[^\s<>"\']+#', '<a href="$0">$0</a>', $esc);
            $html = '<div class="plain">' . $esc . '</div>';
        }
        return Sanitizer::incoming($html);
    }

    public function attachment(string $folder, int $uid, string $part): array
    {
        $m = $this->loadMeta($folder, $uid);
        foreach (Mime::leaves($m['STRUCT']) as $n) {
            if ($n['part'] === $part) {
                return ['filename' => $n['filename'] ?: 'zalacznik', 'contentType' => $n['type'],
                    'content' => Mime::decodeTransfer($this->fetchPart($uid, $part), $n['encoding'])];
            }
        }
        throw new HttpError('Brak załącznika', 404);
    }

    // ---------------------------------------------------------------- akcje
    public function setFlags(string $folder, array $uids, array $add, array $remove): void
    {
        $allowed = ['\\Seen', '\\Flagged', '\\Answered'];
        $add = array_values(array_intersect($add, $allowed));
        $remove = array_values(array_intersect($remove, $allowed));
        $set = Imap::uidSet($uids);
        if ($set === '') { return; }
        $imap = $this->imap();
        $imap->select($folder);
        if ($add) { $imap->command('UID STORE ' . $set . ' +FLAGS.SILENT (' . implode(' ', $add) . ')'); }
        if ($remove) { $imap->command('UID STORE ' . $set . ' -FLAGS.SILENT (' . implode(' ', $remove) . ')'); }
    }

    public function move(string $folder, array $uids, string $target): array
    {
        $set = Imap::uidSet($uids);
        if ($set === '') { return ['moved' => 0]; }
        $dest = $target;
        $roles = ['trash' => '\\Trash', 'archive' => '\\Archive', 'junk' => '\\Junk', 'inbox' => '\\Inbox'];
        if (isset($roles[$target])) {
            $dest = $this->findSpecial($roles[$target]);
            if (!$dest && $target === 'archive') {
                try { $this->imap()->command('CREATE ' . Imap::mailbox('Archive')); } catch (MailException) { /* */ }
                $dest = 'Archive';
            }
            if (!$dest && $target === 'trash') { $this->delete($folder, $uids); return ['deleted' => true]; }
            if (!$dest) { throw new HttpError('Na serwerze nie ma takiego folderu', 400); }
        }
        if ($dest === $folder) {
            if ($target === 'trash') { $this->delete($folder, $uids); return ['deleted' => true]; }
            return ['moved' => 0];
        }
        $imap = $this->imap();
        $imap->select($folder);
        if ($imap->has('MOVE')) {
            $imap->command('UID MOVE ' . $set . ' ' . Imap::mailbox($dest));
        } else {
            $imap->command('UID COPY ' . $set . ' ' . Imap::mailbox($dest));
            $this->expungeUids($set);
        }
        return ['moved' => count(explode(',', $set)), 'dest' => $dest];
    }

    private function expungeUids(string $set): void
    {
        $imap = $this->imap();
        $imap->command('UID STORE ' . $set . ' +FLAGS.SILENT (\\Deleted)');
        if ($imap->has('UIDPLUS')) { $imap->command('UID EXPUNGE ' . $set); }
        else { $imap->command('EXPUNGE'); }
    }

    public function delete(string $folder, array $uids): void
    {
        $set = Imap::uidSet($uids);
        if ($set === '') { return; }
        $this->imap()->select($folder);
        $this->expungeUids($set);
    }

    // ---------------------------------------------------------------- wysyłka
    private function mailer(): PHPMailer
    {
        $m = new PHPMailer(true);
        $m->isSMTP();
        $m->Host = $this->acc['smtp_host'];
        $m->Port = (int) $this->acc['smtp_port'];
        $m->SMTPAuth = true;
        $m->Username = $this->acc['username'];
        $m->Password = $this->pass();
        $m->SMTPSecure = $this->acc['smtp_security'] === 'tls' ? PHPMailer::ENCRYPTION_SMTPS : PHPMailer::ENCRYPTION_STARTTLS;
        $m->SMTPAutoTLS = false;
        $m->SMTPOptions = ['ssl' => Tls::contextOptions($this->acc['smtp_host'], (bool) $this->acc['allow_invalid_cert'])];
        $m->Timeout = 20;
        $m->CharSet = PHPMailer::CHARSET_UTF8;
        $m->Encoding = PHPMailer::ENCODING_BASE64;
        $m->XMailer = 'jmail';
        return $m;
    }

    public static function parseAddresses(?string $str): array
    {
        $out = [];
        $str = (string) $str;
        if (preg_match('/[\r\n]/', $str)) { throw new HttpError('Nieprawidłowy adres', 400); }
        preg_match_all('/("[^"]*"|[^,;])+/', $str, $m);
        foreach ($m[0] as $p) {
            $p = trim($p);
            if ($p === '') { continue; }
            if (preg_match('/^(.*)<([^>]+)>$/', $p, $mm)) { $name = trim(trim($mm[1]), '"'); $addr = trim($mm[2]); }
            else { $name = ''; $addr = $p; }
            if (!preg_match('/^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/', $addr) || !PHPMailer::validateAddress($addr)) {
                throw new HttpError('Nieprawidłowy adres: ' . mb_substr($p, 0, 100), 400);
            }
            $out[] = [$addr, $name];
        }
        return $out;
    }

    public function send(array $b, array $files): array
    {
        $to = self::parseAddresses($b['to'] ?? '');
        $cc = self::parseAddresses($b['cc'] ?? '');
        $bcc = self::parseAddresses($b['bcc'] ?? '');
        if (!$to && !$cc && !$bcc) { throw new HttpError('Podaj co najmniej jednego odbiorcę', 400); }
        if (count($to) + count($cc) + count($bcc) > 100) { throw new HttpError('Za dużo odbiorców (maks. 100)', 400); }

        $m = $this->mailer();
        // nadawca: skrzynka albo jej alias (tylko z domen konta); koperta SMTP zawsze z zalogowanej skrzynki
        $fromEmail = $this->acc['email'];
        $fromName = $this->acc['display_name'] ?: '';
        $want = strtolower(trim((string) ($b['from'] ?? '')));
        if ($want !== '' && $want !== strtolower($this->acc['email'])) {
            $hit = null;
            foreach ((array) ($this->acc['aliases'] ?? []) as $al) { if (strtolower((string) ($al['email'] ?? '')) === $want) { $hit = $al; } }
            if (!$hit || !in_array(substr((string) strrchr($want, '@'), 1), App::allowedDomains(), true)) { throw new HttpError('Nieznany adres nadawcy', 400); }
            $fromEmail = $hit['email'];
            if (($hit['name'] ?? '') !== '') { $fromName = $hit['name']; }
        }
        $m->setFrom($fromEmail, $fromName, false);
        $m->Sender = $this->acc['email'];
        foreach ($to as [$a, $n]) { $m->addAddress($a, $n); }
        foreach ($cc as [$a, $n]) { $m->addCC($a, $n); }
        foreach ($bcc as [$a, $n]) { $m->addBCC($a, $n); }
        $m->Subject = mb_substr(str_replace(["\r", "\n"], ' ', (string) ($b['subject'] ?? '')), 0, 900);
        $text = (string) ($b['text'] ?? '');
        $html = (string) ($b['html'] ?? '');
        if ($html !== '') {
            $m->isHTML(true);
            $body = Sanitizer::outgoing($html);
            // obrazki data: (np. logo w stopce) -> osadzone załączniki cid:, bo Gmail/Outlook nie pokazują data:
            $n = 0;
            $body = preg_replace_callback('#src="data:(image/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=\s]+)"#', function ($mm) use ($m, &$n) {
                $bin = base64_decode(preg_replace('/\s+/', '', $mm[2]), true);
                if ($bin === false || strlen($bin) > 2 * 1024 * 1024 || ++$n > 10) { return 'src=""'; }
                $cid = 'img' . $n . '.' . bin2hex(random_bytes(6)) . '@jmail';
                $ext = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/gif' => 'gif', 'image/webp' => 'webp'][$mm[1]];
                $m->addStringEmbeddedImage($bin, $cid, 'obraz' . $n . '.' . $ext, PHPMailer::ENCODING_BASE64, $mm[1]);
                return 'src="cid:' . $cid . '"';
            }, $body);
            $m->Body = $body;
            $m->AltBody = $text;
        } else {
            $m->Body = $text;
        }
        $domain = substr(strrchr($this->acc['email'], '@') ?: '@localhost', 1);
        $m->MessageID = '<' . bin2hex(random_bytes(8)) . '-' . bin2hex(random_bytes(8)) . '@' . $domain . '>';
        $inReply = (string) ($b['inReplyTo'] ?? '');
        if (preg_match('/^<[^<>\s]+>$/', $inReply)) { $m->addCustomHeader('In-Reply-To', $inReply); }
        $refs = array_slice(array_values(array_filter(preg_split('/\s+/', (string) ($b['references'] ?? '')), fn($r) => (bool) preg_match('/^<[^<>\s]+>$/', $r))), -30);
        if ($refs) { $m->addCustomHeader('References', implode(' ', $refs)); }
        foreach ($files as $f) {
            $m->addStringAttachment($f['content'], $f['name'], PHPMailer::ENCODING_BASE64, $f['type'] ?: 'application/octet-stream');
        }
        if (!empty($b['fwdFolder']) && !empty($b['fwdUid'])) {
            $meta = $this->loadMeta((string) $b['fwdFolder'], (int) $b['fwdUid']);
            foreach (Mime::leaves($meta['STRUCT']) as $n) {
                if (!Mime::isAttachment($n)) { continue; }
                $content = Mime::decodeTransfer($this->fetchPart((int) $b['fwdUid'], $n['part']), $n['encoding']);
                $m->addStringAttachment($content, $n['filename'] ?: 'zalacznik', PHPMailer::ENCODING_BASE64, $n['type']);
            }
        }
        try {
            $m->send();
        } catch (MailerException $e) {
            throw new HttpError('Wysyłka nie powiodła się: ' . $this->smtpError($m->ErrorInfo ?: $e->getMessage()), 502);
        }
        if ((int) $this->acc['save_sent']) {
            try {
                $sent = $this->findSpecial('\\Sent');
                if ($sent) { $this->imap()->append($sent, $m->getSentMIMEMessage(), ['\\Seen']); }
            } catch (\Throwable $e) {
                error_log('jmail: zapis w Wysłanych nie powiódł się: ' . $e->getMessage());
            }
        }
        return ['ok' => true, 'messageId' => $m->MessageID];
    }
}
