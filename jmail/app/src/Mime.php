<?php
// Dekodowanie nagłówków, kodowań i struktury MIME (BODYSTRUCTURE) zwracanej przez IMAP
declare(strict_types=1);

namespace Jmail;

final class Mime
{
    public static function utf8(string $s): string
    {
        return mb_check_encoding($s, 'UTF-8') ? $s : mb_convert_encoding($s, 'UTF-8', 'ISO-8859-1');
    }

    /** Usuwa znaki sterujące i znaki zmiany kierunku tekstu (np. U+202E), którymi maskuje się rozszerzenia plików */
    public static function clean(string $s): string
    {
        return (string) preg_replace('/[\x{0000}-\x{001F}\x{007F}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}\x{FEFF}]/u', '', $s);
    }

    public static function decodeHeader(?string $s): string
    {
        if ($s === null || $s === '') { return ''; }
        if (str_contains($s, '=?')) {
            $s = preg_replace('/\?=\s+=\?/', '?==?', $s); // sąsiednie encoded-words bez spacji
            $d = @iconv_mime_decode($s, ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8');
            if ($d === false) { $d = mb_decode_mimeheader($s); }
            $s = $d;
        }
        return trim(self::clean(preg_replace('/[\r\n\t]+/', ' ', self::utf8($s))));
    }

    public static function normalizeCharset(?string $cs): string
    {
        $cs = strtolower(trim((string) $cs, " \"'"));
        return match ($cs) {
            '', 'us-ascii', 'ascii', 'utf8', 'unicode-1-1-utf-8' => 'utf-8',
            'ks_c_5601-1987' => 'cp949',
            'gb2312' => 'gbk',
            default => $cs,
        };
    }

    public static function toUtf8(string $data, ?string $charset): string
    {
        $cs = self::normalizeCharset($charset);
        if ($cs === 'utf-8') { return mb_scrub($data, 'UTF-8'); }
        $out = @iconv($cs, 'UTF-8//IGNORE', $data);
        if ($out === false) {
            try { $out = mb_convert_encoding($data, 'UTF-8', $cs); } catch (\Throwable) { $out = self::utf8($data); }
        }
        return mb_scrub($out, 'UTF-8');
    }

    public static function decodeTransfer(string $data, ?string $enc): string
    {
        return match (strtolower((string) $enc)) {
            'base64' => (string) base64_decode(preg_replace('/[^A-Za-z0-9+\/=]/', '', $data)),
            'quoted-printable' => quoted_printable_decode($data),
            default => $data,
        };
    }

    /** Parametry (lista klucz wartość) -> tablica; obsługa RFC 2231 (filename*=utf-8''...) */
    public static function params($list): array
    {
        $out = [];
        if (!is_array($list)) { return $out; }
        $parts = [];
        for ($i = 0; $i + 1 < count($list); $i += 2) {
            $k = strtolower((string) $list[$i]);
            $v = (string) $list[$i + 1];
            if (preg_match('/^([^*]+)\*(\d+)?(\*)?$/', $k, $m)) {
                $parts[$m[1]][(int) ($m[2] ?? 0)] = [$v, isset($m[3]) || ($m[2] ?? '') === '' ];
                continue;
            }
            $out[$k] = self::decodeHeader($v);
        }
        foreach ($parts as $name => $segs) {
            ksort($segs);
            $val = '';
            $charset = 'utf-8';
            $first = true;
            foreach ($segs as [$v, $encoded]) {
                if ($encoded) {
                    if ($first && preg_match("/^([^']*)'[^']*'(.*)$/s", $v, $m)) { $charset = $m[1] ?: 'utf-8'; $v = $m[2]; }
                    $v = rawurldecode($v);
                }
                $val .= $v;
                $first = false;
            }
            $out[$name] = self::clean(self::toUtf8($val, $charset));
        }
        return $out;
    }

    /** BODYSTRUCTURE -> drzewo węzłów */
    public static function structure($b, string $prefix = ''): array
    {
        if (!is_array($b) || !$b) { return ['part' => '1', 'type' => 'text/plain', 'params' => [], 'children' => []]; }
        if (is_array($b[0])) {
            $children = [];
            $i = 0;
            while ($i < count($b) && is_array($b[$i])) {
                $id = $prefix === '' ? (string) ($i + 1) : $prefix . '.' . ($i + 1);
                $children[] = self::structure($b[$i], $id);
                $i++;
            }
            $sub = strtolower((string) ($b[$i] ?? 'mixed'));
            return ['part' => $prefix ?: '', 'type' => 'multipart/' . $sub, 'params' => self::params($b[$i + 1] ?? null), 'children' => $children];
        }
        $type = strtolower((string) $b[0]) . '/' . strtolower((string) $b[1]);
        $node = [
            'part' => $prefix === '' ? '1' : $prefix,
            'type' => $type,
            'params' => self::params($b[2] ?? null),
            'id' => isset($b[3]) ? trim((string) $b[3], '<> ') : null,
            'encoding' => strtolower((string) ($b[5] ?? '7bit')),
            'size' => (int) ($b[6] ?? 0),
            'children' => [],
        ];
        $idx = 7;
        if (str_starts_with($type, 'text/')) { $idx += 1; }
        if ($type === 'message/rfc822' || $type === 'message/global') { $idx += 3; }
        $disp = $b[$idx + 1] ?? null; // po md5
        if (is_array($disp)) {
            $node['disposition'] = strtolower((string) ($disp[0] ?? ''));
            $node['dparams'] = self::params($disp[1] ?? null);
        } else {
            $node['disposition'] = null;
            $node['dparams'] = [];
        }
        $node['filename'] = $node['dparams']['filename'] ?? $node['params']['name'] ?? null;
        return $node;
    }

    public static function leaves(array $node): array
    {
        if (!$node['children']) { return [$node]; }
        $out = [];
        foreach ($node['children'] as $c) { array_push($out, ...self::leaves($c)); }
        return $out;
    }

    public static function isAttachment(array $n): bool
    {
        if (str_starts_with($n['type'], 'multipart/')) { return false; }
        if ($n['disposition'] === 'attachment') { return true; }
        if ($n['type'] === 'message/rfc822') { return true; }
        if ($n['disposition'] === 'inline' && $n['id']) { return false; }
        if ($n['filename']) { return true; }
        return !str_starts_with($n['type'], 'text/') && !$n['id'];
    }

    /** Wybiera część z treścią: preferuje HTML (z multipart/alternative), inaczej tekst */
    public static function bodyParts(array $root): array
    {
        $html = null; $plain = null;
        foreach (self::leaves($root) as $n) {
            if (self::isAttachment($n)) { continue; }
            if ($n['type'] === 'text/html' && !$html) { $html = $n; }
            if ($n['type'] === 'text/plain' && !$plain) { $plain = $n; }
        }
        return ['html' => $html, 'plain' => $plain];
    }

    public static function hasAttachments(array $root): bool
    {
        foreach (self::leaves($root) as $n) {
            if (self::isAttachment($n)) { return true; }
        }
        return false;
    }

    public static function addresses($list): array
    {
        $out = [];
        if (!is_array($list)) { return $out; }
        foreach ($list as $a) {
            if (!is_array($a) || ($a[2] ?? null) === null) { continue; }
            $addr = self::utf8((string) $a[2]) . (isset($a[3]) ? '@' . self::utf8((string) $a[3]) : '');
            $out[] = ['name' => self::decodeHeader($a[0] ?? ''), 'address' => $addr];
        }
        return $out;
    }

    public static function htmlToText(string $html): string
    {
        $t = preg_replace('#<(style|script|head)\b[^>]*>.*?</\1>#is', ' ', $html);
        $t = preg_replace('/<[^>]*>/', ' ', $t);
        return html_entity_decode($t, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    public static function snippet(string $text): string
    {
        $t = trim(preg_replace('/\s+/u', ' ', $text) ?? '');
        return mb_substr($t, 0, 200);
    }
}
