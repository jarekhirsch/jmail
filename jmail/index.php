<?php
// jmail, MIT License, Copyright (c) 2026 Jarek Hirsch (hirsch.lt). Patrz plik LICENSE.
// Strona aplikacji (HTML) z nagłówkami bezpieczeństwa
require __DIR__ . '/app/bootstrap.php';

if (!Jmail\App::httpsOk()) {
    $host = preg_match('/^[a-z0-9.-]+(:\d+)?$/i', (string) ($_SERVER['HTTP_HOST'] ?? '')) ? $_SERVER['HTTP_HOST'] : '';
    if ($host !== '') {
        header('Location: https://' . preg_replace('/:\d+$/', '', $host) . ($_SERVER['REQUEST_URI'] ?? '/'), true, 301);
        exit;
    }
    http_response_code(400);
    exit('Wymagane HTTPS');
}
Jmail\App::securityHeaders();

// Serwer poczty nieustawiony: prowadzimy do instalatora. Ustawiony: instalator nie ma prawa zostać.
if (Jmail\App::mailPolicy() === null) {
    if (is_file(__DIR__ . '/install.php')) { header('Location: install.php', true, 302); exit; }
} else {
    @unlink(__DIR__ . '/install.php');
}
$cf = Jmail\App::turnstile() ? ' https://challenges.cloudflare.com' : ''; // widżet Turnstile tylko, gdy włączony
header("Content-Security-Policy: default-src 'self'; script-src 'self'$cf; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'$cf; frame-src 'self'$cf; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
header('X-Frame-Options: DENY');
header('Cache-Control: no-cache');
header('Content-Type: text/html; charset=utf-8');
// Wersja plików interfejsu w adresie (app.js?v=...): po aktualizacji przeglądarka, Cloudflare i inne cache'e muszą pobrać nowe pliki,
// inaczej nowy HTML mógłby działać ze starym app.js (błąd typu "Cannot read properties of undefined").
$ver = substr(md5(implode('|', array_map(fn($f) => @filemtime(__DIR__ . '/' . $f) . ':' . @filesize(__DIR__ . '/' . $f), ['app.js', 'i18n.js', 'i18n-data.js', 'style.css', 'app/views/index.html']))), 0, 10);
echo str_replace(['href="style.css"', 'src="app.js"', 'src="i18n.js"', 'src="i18n-data.js"'], ['href="style.css?v=' . $ver . '"', 'src="app.js?v=' . $ver . '"', 'src="i18n.js?v=' . $ver . '"', 'src="i18n-data.js?v=' . $ver . '"'], (string) file_get_contents(__DIR__ . '/app/views/index.html'));
