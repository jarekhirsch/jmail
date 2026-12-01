<?php
// Ostrzeżenia przed phishingiem i złośliwymi wiadomościami (także pisanymi przez AI, bez błędów językowych).
// Nie ocenia "stylu" tekstu - opiera się na sygnałach technicznych, których AI nie ukryje.
declare(strict_types=1);

namespace Jmail;

final class Phishing
{
    // rozszerzenia wykonywalne / skrypty / strony / obrazy dysków / makra
    private const DANGEROUS_EXT = ['exe', 'scr', 'com', 'pif', 'bat', 'cmd', 'msi', 'msp', 'dll', 'cpl', 'jar', 'js', 'jse', 'mjs', 'vbs', 'vbe',
        'wsf', 'wsh', 'hta', 'ps1', 'psm1', 'lnk', 'url', 'reg', 'iso', 'img', 'vhd', 'vhdx', 'one', 'chm', 'appx', 'msix', 'appinstaller',
        'html', 'htm', 'shtml', 'xhtml', 'mht', 'mhtml', 'svg', 'svgz', 'xll', 'docm', 'xlsm', 'pptm', 'dotm', 'xltm', 'potm', 'library-ms',
        'search-ms', 'settingcontent-ms', 'application', 'gadget', 'scf', 'iqy', 'slk', 'apk', 'xz', 'cab'];
    private const ARCHIVE_EXT = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'ace', 'arj', 'z'];
    private const DOC_EXT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'txt', 'jpg', 'jpeg', 'png', 'gif', 'csv', 'rtf'];
    private const TWO_LEVEL = ['com.pl', 'net.pl', 'org.pl', 'edu.pl', 'gov.pl', 'info.pl', 'biz.pl', 'waw.pl', 'co.uk', 'org.uk', 'ac.uk',
        'gov.uk', 'com.au', 'co.jp', 'com.br', 'co.nz', 'co.za', 'com.tr', 'com.ua', 'co.in', 'com.cn'];
    private const SHORTENERS = ['bit.ly', 't.co', 'tinyurl.com', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly', 'shorturl.at', 't.ly', 'rb.gy', 'tiny.cc'];

    public static function registrable(string $host): string
    {
        $host = strtolower(rtrim($host, '.'));
        if (filter_var($host, FILTER_VALIDATE_IP)) { return $host; }
        $p = explode('.', $host);
        $n = count($p);
        if ($n <= 2) { return $host; }
        $last2 = $p[$n - 2] . '.' . $p[$n - 1];
        return in_array($last2, self::TWO_LEVEL, true) ? $p[$n - 3] . '.' . $last2 : $last2;
    }

    private static function skeleton(string $s): string
    {
        $s = strtolower($s);
        $s = strtr($s, ['0' => 'o', '1' => 'l', 'i' => 'l', '|' => 'l', '3' => 'e', '5' => 's', '$' => 's', '4' => 'a', '@' => 'a', '7' => 't', '8' => 'b', '-' => '', '_' => '']);
        return str_replace(['rn', 'vv', 'cl', 'ii'], ['m', 'w', 'd', 'u'], $s);
    }

    /** Czy domena udaje jedną z naszych (literówka, homoglif, inna końcówka) */
    public static function lookalike(string $dom, array $own): ?string
    {
        $dom = strtolower($dom);
        $reg = self::registrable($dom);
        foreach ($own as $o) {
            $oreg = self::registrable($o);
            if ($reg === $oreg) { return null; } // to nasza domena (lub subdomena)
        }
        $label = explode('.', $reg)[0];
        foreach ($own as $o) {
            $oreg = self::registrable($o);
            $olabel = explode('.', $oreg)[0];
            if (strlen($olabel) < 4) { continue; }
            if ($label === $olabel) { return $o; } // ta sama nazwa, inna końcówka (mojafirma.com vs mojafirma.pl)
            if (self::skeleton($label) === self::skeleton($olabel)) { return $o; }
            if (levenshtein($label, $olabel) <= (strlen($olabel) >= 8 ? 2 : 1)) { return $o; }
            if (strlen($olabel) >= 6 && str_contains($label, $olabel) && strlen($label) <= strlen($olabel) + 12) { return $o; } // mojafirma-faktury.com
        }
        return null;
    }

    private static function mixedScript(string $s): bool
    {
        $latin = preg_match('/\p{Latin}/u', $s);
        $other = preg_match('/[\p{Cyrillic}\p{Greek}\p{Armenian}\p{Cherokee}]/u', $s);
        return $latin && $other;
    }

    private static function idn(string $host): string
    {
        if (str_contains($host, 'xn--') && function_exists('idn_to_utf8')) {
            $u = @idn_to_utf8($host, IDNA_DEFAULT, INTL_IDNA_VARIANT_UTS46);
            if (is_string($u) && $u !== '') { return $u; }
        }
        return $host;
    }

    /** Ocena załącznika po nazwie i (opcjonalnie) po pierwszych bajtach treści */
    public static function attachmentRisk(string $filename, string $type, ?string $head): ?array
    {
        $name = strtolower(trim($filename));
        $parts = explode('.', $name);
        $ext = count($parts) > 1 ? end($parts) : '';
        $prev = count($parts) > 2 ? $parts[count($parts) - 2] : '';
        if ($head !== null) {
            $h = strtolower(ltrim(substr($head, 0, 1024), "\xEF\xBB\xBF \t\r\n"));
            if (str_starts_with($head, 'MZ')) { return ['danger', 'plik wykonywalny Windows (program)']; }
            if (str_contains($h, '<svg')) { return ['danger', 'obraz SVG z kodem (częsty nośnik phishingu, np. „poczta głosowa”)']; }
            if (preg_match('/<(html|script|iframe|form|meta\s+http-equiv|!doctype\s+html)/', $h)) { return ['danger', 'strona HTML (może podrobić stronę logowania)']; }
        }
        if (in_array($ext, self::DANGEROUS_EXT, true)) {
            if (in_array($prev, self::DOC_EXT, true)) { return ['danger', 'podwójne rozszerzenie (.' . $prev . '.' . $ext . ') udaje dokument']; }
            return ['danger', 'typ pliku .' . $ext . ' może uruchomić kod lub otworzyć fałszywą stronę'];
        }
        if (in_array($type, ['image/svg+xml', 'text/html', 'application/xhtml+xml', 'application/x-msdownload', 'application/x-msdos-program', 'application/hta', 'application/javascript', 'text/javascript'], true)) {
            return ['danger', 'typ ' . $type . ' może zawierać kod'];
        }
        if (in_array($ext, self::ARCHIVE_EXT, true)) { return ['warn', 'archiwum: sprawdź zawartość przed otwarciem, szczególnie jeśli jest na hasło']; }
        if ($ext === 'ics') { return ['warn', 'zaproszenie z kalendarza: nie klikaj linków od nieznanych nadawców']; }
        return null;
    }

    /** Analiza linków w (oczyszczonym) HTML: tekst udający inny adres, adresy IP, punycode, skracacze */
    public static function links(string $html): array
    {
        $out = ['mismatch' => [], 'ip' => [], 'punycode' => [], 'shortener' => [], 'count' => 0, 'suspicious' => []];
        if (trim($html) === '' || !class_exists(\DOMDocument::class)) { return $out; }
        $doc = new \DOMDocument();
        $prev = libxml_use_internal_errors(true);
        $doc->loadHTML('<?xml encoding="UTF-8"><div>' . $html . '</div>', LIBXML_NONET | LIBXML_NOERROR);
        libxml_clear_errors();
        libxml_use_internal_errors($prev);
        foreach ($doc->getElementsByTagName('a') as $a) {
            $href = trim($a->getAttribute('href'));
            if (!preg_match('#^https?://#i', $href)) { continue; }
            $host = strtolower((string) parse_url($href, PHP_URL_HOST));
            if ($host === '') { continue; }
            $out['count']++;
            $text = trim(preg_replace('/\s+/u', ' ', $a->textContent));
            if (preg_match('#^(?:https?://)?((?:[a-z0-9\p{L}-]+\.)+[a-z\p{L}]{2,})(?:[/:?\#]|\s|$)#iu', $text, $m)) {
                $shown = strtolower($m[1]);
                if (self::registrable($shown) !== self::registrable($host)) {
                    $out['mismatch'][] = ['text' => mb_substr($text, 0, 80), 'host' => self::idn($host)];
                    $out['suspicious'][] = $href;
                }
            }
            if (filter_var($host, FILTER_VALIDATE_IP) || preg_match('/^\[?[0-9a-f:]+\]?$/', $host)) { $out['ip'][] = $host; $out['suspicious'][] = $href; }
            if (str_contains($host, 'xn--')) { $out['punycode'][] = self::idn($host); $out['suspicious'][] = $href; }
            if (in_array(self::registrable($host), self::SHORTENERS, true) || in_array($host, self::SHORTENERS, true)) { $out['shortener'][] = $host; }
        }
        $out['suspicious'] = array_values(array_unique($out['suspicious']));
        return $out;
    }

    public static function authResults(string $hdr): array
    {
        $r = ['dmarc' => null, 'spf' => null, 'dkim' => null];
        // tylko pierwszy (najwyższy) nagłówek - dodany przez nasz serwer; niższe mógł dopisać nadawca.
        // Wynik służy wyłącznie do OSTRZEGANIA (fail), nigdy do oznaczania wiadomości jako "zaufanej".
        $unfolded = preg_replace('/\r?\n[ \t]+/', ' ', $hdr);
        if (preg_match('/^Authentication-Results:(.*)$/mi', $unfolded, $m)) {
            foreach (['dmarc', 'spf', 'dkim'] as $k) {
                if (preg_match('/\b' . $k . '=([a-z]+)/i', $m[1], $mm)) { $r[$k] = strtolower($mm[1]); }
            }
        }
        if ($r['spf'] === null && preg_match('/^Received-SPF:\s*([a-z]+)/mi', $unfolded, $m)) { $r['spf'] = strtolower($m[1]); }
        return $r;
    }

    private const RE_PAYMENT = '/(przelew|numer\w* (konta|rachunku)|rachun\w* bankow|zmian\w* (numeru )?(konta|rachunku)|nowy (numer|rachunek)|nowe konto bankowe|karty? podarunkow|kod\w* blik|\bblik\b|kryptowalut|bitcoin|\busdt\b|dopłat\w*|faktur\w* (zaległ|nieopłac|do zapłaty|pilna)|wire transfer|bank (details|account)|gift ?cards?|payment (details|change)|overdue invoice|iban)/iu';
    private const RE_CREDENTIALS = '/(hasł\w* (wygas|wygaś|zostanie|wymaga)|zweryfikuj (swoje )?(konto|tożsamość|dane)|potwierdź (swoje )?(dane|konto|logowanie|tożsamość)|zaloguj się (tutaj|ponownie|aby)|skrzynk\w* (jest )?(pełna|zablokowan|zostanie)|odblokuj konto|password (expir|reset|will)|verify your (account|identity|mailbox)|confirm your (account|identity|password)|unusual (sign-in|activity)|mailbox (is )?(full|suspend))/iu';
    private const RE_URGENT = '/(pilne|pilnie|natychmiast|niezwłocznie|w ciągu 24|ostatnie (ostrzeżenie|wezwanie)|dyskretn|poufn|nie dzwoń|urgent|immediately|asap|final notice|confidential)/iu';

    /**
     * @param array $ctx from, replyTo, subject, text, html (oczyszczony), auth, attachments(risk[]), qr[], own(domeny), knownSender(callable)
     * @return array{warnings: list<array{level:string, code:string, text:string}>, suspiciousLinks: list<string>}
     */
    public static function analyze(array $ctx): array
    {
        $w = [];
        $add = function (string $level, string $code, string $text) use (&$w) { $w[] = ['level' => $level, 'code' => $code, 'text' => $text]; };
        $from = $ctx['from'][0] ?? ['name' => '', 'address' => ''];
        $addr = strtolower($from['address']);
        $fromDom = substr((string) strrchr($addr, '@'), 1);
        $own = $ctx['own'];
        $isOwn = $fromDom !== '' && in_array(self::registrable($fromDom), array_map([self::class, 'registrable'], $own), true);
        $auth = $ctx['auth'];
        $authFail = $auth['dmarc'] === 'fail' || in_array($auth['spf'], ['fail', 'softfail'], true) && $auth['dkim'] !== 'pass' || ($auth['dkim'] === 'fail' && $auth['spf'] !== 'pass');

        if ($authFail) {
            $add($isOwn ? 'danger' : 'danger', 'auth', $isOwn
                ? 'Ktoś podszywa się pod Twoją domenę (' . $fromDom . '): serwer nie potwierdził nadawcy (SPF/DKIM/DMARC).'
                : 'Serwer nie potwierdził, że wiadomość naprawdę pochodzi z domeny ' . $fromDom . ' (SPF/DKIM/DMARC).');
        }
        if ($fromDom !== '' && ($like = self::lookalike($fromDom, $own))) {
            $add('danger', 'lookalike', 'Domena nadawcy ' . self::idn($fromDom) . ' łudząco przypomina Twoją domenę ' . $like . '.');
        }
        if (str_contains($fromDom, 'xn--') || self::mixedScript($fromDom)) {
            $add('warn', 'idn', 'Adres nadawcy zawiera znaki z innego alfabetu: ' . self::idn($fromDom) . '.');
        }
        if (preg_match('/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i', $from['name'], $mm) && strtolower($mm[0]) !== $addr) {
            $add('danger', 'display_spoof', 'Nazwa nadawcy udaje adres ' . $mm[0] . ', a naprawdę pisze ' . $addr . '.');
        } elseif (self::mixedScript($from['name'])) {
            $add('warn', 'name_script', 'Nazwa nadawcy miesza znaki różnych alfabetów.');
        } elseif (!$isOwn) {
            foreach ($own as $o) {
                if (stripos($from['name'], explode('.', $o)[0]) !== false && strlen(explode('.', $o)[0]) >= 4) {
                    $add('warn', 'name_own', 'Nazwa nadawcy zawiera nazwę Twojej domeny, ale wiadomość przyszła z zewnątrz (' . $addr . ').');
                    break;
                }
            }
        }
        $replyMismatch = false;
        foreach ($ctx['replyTo'] as $rt) {
            $rd = substr((string) strrchr(strtolower($rt['address']), '@'), 1);
            if ($rd !== '' && self::registrable($rd) !== self::registrable($fromDom)) {
                $replyMismatch = true;
                $add('warn', 'reply_to', 'Odpowiedź trafi na inny adres niż nadawca: ' . $rt['address'] . '.');
                break;
            }
        }
        $links = self::links($ctx['html']);
        foreach (array_slice($links['mismatch'], 0, 3) as $l) {
            $add('danger', 'link_mismatch', 'Link „' . $l['text'] . '” w rzeczywistości prowadzi do ' . $l['host'] . '.');
        }
        if ($links['ip']) { $add('warn', 'link_ip', 'Link prowadzi bezpośrednio na adres IP (' . $links['ip'][0] . ') zamiast na domenę.'); }
        if ($links['punycode']) { $add('warn', 'link_idn', 'Link prowadzi do domeny z nietypowymi znakami: ' . $links['punycode'][0] . '.'); }
        if ($links['shortener']) { $add('info', 'link_short', 'Wiadomość zawiera skrócony link (' . $links['shortener'][0] . '), który ukrywa docelowy adres.'); }

        $dangerAtt = array_filter($ctx['attachments'], fn($r) => $r && $r[0] === 'danger');
        if ($dangerAtt) { $add('danger', 'attachment', 'Załącznik może być niebezpieczny: ' . reset($dangerAtt)[1] . '.'); }
        foreach (array_slice($ctx['qr'], 0, 2) as $q) {
            $host = parse_url($q, PHP_URL_HOST);
            $add('warn', 'qr', 'Obrazek zawiera kod QR prowadzący do ' . ($host ? self::idn((string) $host) : mb_substr($q, 0, 60)) . '. Nie skanuj kodów QR z maili, żeby się logować lub płacić.');
        }

        $body = $ctx['subject'] . "\n" . mb_substr($ctx['text'], 0, 20000);
        $payment = (bool) preg_match(self::RE_PAYMENT, $body);
        $creds = (bool) preg_match(self::RE_CREDENTIALS, $body);
        $urgent = (bool) preg_match(self::RE_URGENT, $body);
        $risky = $authFail || $replyMismatch || $links['mismatch'] || array_filter($w, fn($x) => in_array($x['code'], ['lookalike', 'display_spoof', 'idn'], true));
        $known = null;
        if (($payment || $creds || $links['count'] || $ctx['attachments']) && !$isOwn) {
            $known = ($ctx['knownSender'])($addr);
        }
        if ($payment && ($risky || $known === false)) {
            $add('danger', 'payment', 'Wiadomość dotyczy pieniędzy (przelew, numer konta, płatność)' . ($known === false ? ' od kogoś, z kim wcześniej nie pisałeś' : '') . '. Potwierdź prośbę inną drogą, np. telefonicznie na znany Ci numer.');
        } elseif ($creds && ($risky || $known === false || $links['count'] > 0)) {
            $add('warn', 'credentials', 'Wiadomość prosi o logowanie lub potwierdzenie danych. Nie loguj się z linku w mailu, wejdź na stronę samodzielnie.');
        } elseif ($urgent && $risky) {
            $add('warn', 'urgent', 'Wiadomość wywiera presję czasu, co jest typowe dla oszustw.');
        }
        if ($known === false && ($links['count'] > 0 || $ctx['attachments']) && $w) {
            $add('info', 'first_contact', 'To pierwsza wiadomość od ' . $addr . '.');
        }
        // najpierw najpoważniejsze
        $rank = ['danger' => 0, 'warn' => 1, 'info' => 2];
        usort($w, fn($a, $b) => $rank[$a['level']] <=> $rank[$b['level']]);
        return ['warnings' => $w, 'suspiciousLinks' => $links['suspicious']];
    }
}
