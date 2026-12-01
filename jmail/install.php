<?php
// jmail, MIT License, Copyright (c) 2026 Jarek Hirsch (hirsch.lt). Patrz plik LICENSE.
// ============================================================================
//  jmail: instalator w przeglądarce. Po udanej instalacji USUWA SAM SIEBIE.
//
//  Zabezpieczenie: zanim cokolwiek zrobi, instalator prosi o utworzenie przez FTP
//  pustego pliku o nazwie wyliczonej dla Twojej przeglądarki. Kto nie ma zapisu na
//  serwerze (nie ma dostępu FTP), nie może zainstalować aplikacji ani przejąć jej.
// ============================================================================
declare(strict_types=1);

require __DIR__ . '/app/bootstrap.php';

use Jmail\App;
use Jmail\Tls;

if (!App::httpsOk()) {
    $host = preg_match('/^[a-z0-9.-]+(:\d+)?$/i', (string) ($_SERVER['HTTP_HOST'] ?? '')) ? $_SERVER['HTTP_HOST'] : '';
    if ($host !== '') {
        header('Location: https://' . preg_replace('/:\d+$/', '', $host) . ($_SERVER['REQUEST_URI'] ?? '/'), true, 301);
        exit;
    }
    http_response_code(400);
    exit('Wymagane HTTPS');
}
App::securityHeaders();
header("Content-Security-Policy: default-src 'self'; script-src 'none'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
header('X-Frame-Options: DENY');
header('Cache-Control: no-store');
header('Referrer-Policy: same-origin'); // przy no-referrer przeglądarki wysyłają Origin: null dla formularzy
header('Content-Type: text/html; charset=utf-8');

function e(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

// ---- język instalatora: ?lang=xx, potem Accept-Language; bez nagłówka zostaje polski; nieobsługiwany język: angielski ----
const INSTALL_LANGS = ['pl' => 'Polski', 'en' => 'English', 'de' => 'Deutsch', 'es' => 'Español', 'fr' => 'Français', 'uk' => 'Українська'];
function lang(): string
{
    static $l = null;
    if ($l !== null) { return $l; }
    $q = $_GET['lang'] ?? '';
    if (is_string($q) && isset(INSTALL_LANGS[$q])) { return $l = $q; }
    $h = strtolower(trim((string) ($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '')));
    if ($h === '' || $h === '*') { return $l = 'pl'; }
    foreach (explode(',', $h) as $part) {
        $c = substr(trim(explode(';', $part)[0]), 0, 2);
        if (isset(INSTALL_LANGS[$c])) { return $l = $c; }
    }
    return $l = 'en';
}
/** Tłumaczy tekst instalatora (kluczem jest tekst polski). {} = kolejny argument (do HTML podawaj je już po e()) */
function t(string $pl, string ...$args): string
{
    static $tr = null;
    if ($tr === null) { $tr = json_decode(installTranslations(), true) ?: []; }
    $s = $pl;
    if (lang() !== 'pl') { $i = array_search(lang(), array_slice(array_keys(INSTALL_LANGS), 1), true); $s = $tr[$pl][$i] ?? $pl; }
    foreach ($args as $a) { $p = strpos($s, '{}'); if ($p === false) { break; } $s = substr_replace($s, $a, $p, 2); }
    return $s;
}
/** Nazwy i podpowiedzi kontroli środowiska pochodzą z App::checks() po polsku */
function tCheck(string $s): string
{
    return preg_match('/^Rozszerzenie (\w+)$/', $s, $m) ? t('Rozszerzenie {}', $m[1]) : t($s);
}
function langLinks(): string
{
    $out = [];
    foreach (INSTALL_LANGS as $code => $name) { $out[] = $code === lang() ? '<b>' . e($name) . '</b>' : '<a href="install.php?lang=' . $code . '">' . e($name) . '</a>'; }
    return '<p class="muted lang-links" id="installLangs">' . implode(' · ', $out) . '</p>';
}

function render(string $inner, int $status = 200): never
{
    http_response_code($status);
    echo '<!doctype html><html lang="' . lang() . '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex,nofollow"><title>' . e(t('Instalacja jmail')) . '</title>'
        . '<link rel="icon" href="icons/favicon-32.png"><link rel="stylesheet" href="style.css"></head><body>'
        . '<section class="login"><div class="login-card setup-card" id="installer"><img src="icons/icon.svg" alt="" width="56" height="56">'
        . $inner . langLinks() . '</div></section></body></html>';
    exit;
}

// ---- już skonfigurowane (serwer poczty ustawiony): instalator jest zbędny i niebezpieczny, więc znika ----
if (App::mailPolicy() !== null) {
    @unlink(__FILE__);
    render('<h1>' . t('jmail jest już zainstalowany') . '</h1><p class="muted">' . t('Instalator jest wyłączony')
        . (is_file(__FILE__) ? t(' (usuń plik install.php ręcznie przez FTP)') : t(' i został usunięty')) . '.</p>'
        . '<p><a class="btn primary" href="./">' . t('Przejdź do logowania') . '</a></p>', 403);
}

// ---- tożsamość przeglądarki instalującej: losowy, niewidoczny dla JS znacznik ----
$cookie = App::isHttps() ? '__Host-jmail_inst' : 'jmail_inst';
$nonce = $_COOKIE[$cookie] ?? '';
if (!is_string($nonce) || !preg_match('/^[a-f0-9]{48}$/', $nonce)) { $nonce = bin2hex(random_bytes(24)); }
setcookie($cookie, $nonce, ['expires' => time() + 7200, 'path' => '/', 'secure' => App::isHttps(), 'httponly' => true, 'samesite' => 'Strict']);
$code = substr(hash('sha256', 'jmail-install-code:' . $nonce), 0, 20);
$csrf = hash('sha256', 'jmail-install-csrf:' . $nonce);
$proofName = 'jmail-' . $code . '.txt';
$proofFile = __DIR__ . '/' . $proofName;

const HOST_RE = '/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/';
const DOMAIN_RE = '/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/';

/** Sprawdza, czy z tego hostingu da się połączyć z serwerem poczty (z weryfikacją certyfikatu). null = OK */
function probeMail(string $host): ?string
{
    if (!preg_match('/^(tls|starttls):(\d{1,5})$/', strtolower(trim((string) App::$config['mail_imap'])), $m)) { return t('Błędne mail_imap w config.php'); }
    $tls = $m[1] === 'tls';
    $ctx = stream_context_create($tls ? ['ssl' => Tls::contextOptions($host, false)] : []);
    $fp = @stream_socket_client(($tls ? 'ssl://' : 'tcp://') . $host . ':' . $m[2], $errno, $errstr, 6, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) {
        return t('Nie mogę bezpiecznie połączyć się z serwerem {} ({}). ', $host . ':' . $m[2], trim((string) $errstr))
            . t('Sprawdź nazwę serwera poczty (w DirectAdmin: „Host FTP/Poczta/SSH/MySQL (z zewnątrz)”). Dla certyfikatu musi to być nazwa hostXXXXXX.hostido.net.pl, a nie mail.twojadomena.pl.');
    }
    fclose($fp);
    return null;
}

/** Wpisuje serwer (i opcjonalnie domeny) do config.php. Zwraca komunikat błędu albo null. */
function patchConfig(string $file, string $host, ?array $domains, ?array $ts = null): ?string
{
    $src = @file_get_contents($file);
    if ($src === false) { return t('Nie mogę odczytać config.php.'); }
    $new = preg_replace_callback("/^([ \t]*'mail_server'\s*=>\s*)'[^'\\\\\n]*'(\s*,)/m", static fn($m) => $m[1] . var_export($host, true) . $m[2], $src, 1, $n1);
    if ($new === null || $n1 !== 1) { return 'noedit'; }
    if ($domains !== null) {
        $list = '[' . implode(', ', array_map(static fn($d) => var_export($d, true), $domains)) . ']';
        $new = preg_replace_callback("/^([ \t]*'allowed_domains'\s*=>\s*)\[[^\]\n]*\](\s*,)/m", static fn($m) => $m[1] . $list . $m[2], $new, 1, $n2);
        if ($new === null || $n2 !== 1) { return 'noedit'; }
    }
    if ($ts !== null) {
        foreach (['turnstile_site_key' => $ts['site'], 'turnstile_secret' => $ts['secret']] as $k => $v) {
            $new = preg_replace_callback("/^([ \t]*'" . $k . "'\\s*=>\\s*)'[^'\\\\\n]*'(\\s*,)/m", static fn($m) => $m[1] . var_export($v, true) . $m[2], $new, 1, $nn);
            if ($new === null || $nn !== 1) { return 'noedit'; }
        }
    }
    $tmp = $file . '.tmp';
    if (@file_put_contents($tmp, $new, LOCK_EX) === false) { @unlink($tmp); return 'nowrite'; }
    @chmod($tmp, @fileperms($file) ? (fileperms($file) & 0777) : 0644);
    if (!@rename($tmp, $file)) { @unlink($tmp); return 'nowrite'; }
    if (function_exists('opcache_invalidate')) { @opcache_invalidate($file, true); }
    $chk = (static fn() => require $file)();
    $ok = is_array($chk) && ($chk['mail_server'] ?? null) === $host && ($domains === null || array_values((array) ($chk['allowed_domains'] ?? [])) === array_values($domains))
        && ($ts === null || (($chk['turnstile_site_key'] ?? null) === $ts['site'] && ($chk['turnstile_secret'] ?? null) === $ts['secret']));
    if (!$ok) {
        @file_put_contents($file, $src, LOCK_EX);
        if (function_exists('opcache_invalidate')) { @opcache_invalidate($file, true); }
        return 'noedit';
    }
    return null;
}

$manualHint = t("Nie udało się zapisać config.php automatycznie. Otwórz plik config.php (przez FTP lub Menedżer plików), wpisz w nim linię 'mail_server' => 'twoj-serwer', i wgraj go na serwer. Potem wróć tu i kliknij Zainstaluj ponownie.");

$vals = ['mail_server' => (string) App::$config['mail_server'], 'domains' => '', 'ts_site' => (string) App::$config['turnstile_site_key'], 'ts_secret' => ''];
$error = '';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    foreach (['mail_server', 'domains'] as $k) {
        $vals[$k] = is_string($_POST[$k] ?? null) ? mb_substr(trim((string) $_POST[$k]), 0, 600) : '';
    }
    foreach (['ts_site' => 'turnstile_site_key', 'ts_secret' => 'turnstile_secret'] as $k => $f) {
        $vals[$k] = is_string($_POST[$f] ?? null) ? mb_substr(trim((string) $_POST[$f]), 0, 200) : '';
    }
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    if ($origin === 'null') { $origin = ''; } // ochronę zapewniają token CSRF i ciasteczko SameSite=Strict
    $oh = $origin !== '' ? (parse_url($origin, PHP_URL_HOST) . (parse_url($origin, PHP_URL_PORT) ? ':' . parse_url($origin, PHP_URL_PORT) : '')) : '';

    do {
        if ($origin !== '' && !hash_equals(strtolower((string) ($_SERVER['HTTP_HOST'] ?? '')), strtolower($oh))) { $error = t('Niedozwolone źródło żądania.'); http_response_code(403); break; }
        if (!hash_equals($csrf, (string) ($_POST['csrf'] ?? ''))) { $error = t('Sesja instalacji wygasła. Odśwież stronę i spróbuj ponownie.'); http_response_code(403); break; }
        if (!is_file($proofFile)) { $error = t('Nie widzę pliku {} w katalogu instalatora. Utwórz go (pusty) przez FTP i kliknij Zainstaluj ponownie.', $proofName); http_response_code(403); break; }
        foreach (App::checks(false, false) as $c) {
            if (!$c['ok'] && $c['name'] !== 'Połączenie HTTPS') { $error = t('Niespełniony wymóg: {}', tCheck($c['name']) . (!empty($c['info']) ? ' (' . tCheck((string) $c['info']) . ')' : '')); break 2; }
        }
        if (App::dataDirExposed() === true) { $error = t('Katalog danych jest publicznie dostępny. Przenieś go poza public_html (data_dir w config.php).'); break; }

        $host = strtolower($vals['mail_server']);
        if (!preg_match(HOST_RE, $host)) { $error = t('Podaj poprawną nazwę serwera poczty, np. host123456.hostido.net.pl.'); break; }
        $manual = null;
        if ($vals['domains'] !== '') {
            $manual = array_values(array_unique(array_map('strtolower', array_filter(preg_split('/[\s,;]+/', $vals['domains']) ?: []))));
            foreach ($manual as $d) { if (!preg_match(DOMAIN_RE, $d)) { $error = t('Niepoprawna domena: {}', $d); break 2; } }
            sort($manual);
        } elseif (!App::allowedDomains()) { $error = t('Nie wykryto domen na koncie. Wpisz je ręcznie (oddzielone przecinkami).'); break; }

        $tsNew = null;
        if ($vals['ts_site'] !== '' || $vals['ts_secret'] !== '') {
            $kre = '/^[0-9A-Za-z_-]{10,100}$/';
            if (!preg_match($kre, $vals['ts_site']) || !preg_match($kre, $vals['ts_secret'])) { $error = t('Cloudflare Turnstile: podaj oba klucze (Site Key i Secret Key) w poprawnej postaci albo zostaw oba pola puste.'); break; }
            $tsNew = ['site' => $vals['ts_site'], 'secret' => $vals['ts_secret']];
        }

        if ($pe = probeMail($host)) { $error = $pe; break; }

        $cfgFile = __DIR__ . '/config.php';
        $needCfg = $host !== strtolower(trim((string) App::$config['mail_server'])) || ($manual !== null && $manual !== array_values((array) App::$config['allowed_domains']))
            || ($tsNew !== null && ($tsNew['site'] !== (string) App::$config['turnstile_site_key'] || $tsNew['secret'] !== (string) App::$config['turnstile_secret']));
        if ($needCfg) {
            $pr = patchConfig($cfgFile, $host, $manual, $tsNew);
            if ($pr === 'noedit' || $pr === 'nowrite') { $error = $manualHint; break; }
            if ($pr !== null) { $error = $pr; break; }
        }

        // sprzątanie: plik potwierdzający, porzucone pliki z wcześniejszych prób i sam instalator
        foreach ((array) glob(__DIR__ . '/jmail-*.txt') as $f) { if (preg_match('/\/jmail-[a-f0-9]{20}\.txt$/', (string) $f)) { @unlink((string) $f); } }
        setcookie($cookie, '', ['expires' => time() - 3600, 'path' => '/', 'secure' => App::isHttps(), 'httponly' => true, 'samesite' => 'Strict']);
        @unlink(__FILE__);
        $gone = !is_file(__FILE__);
        render('<h1>' . t('Gotowe') . '</h1><p>' . t('jmail jest skonfigurowany dla serwera <b>{}</b>. Logujesz się adresem e-mail i hasłem swojej skrzynki.', e($host)) . '</p>'
            . '<p class="muted">' . ($gone ? t('Plik install.php został usunięty z serwera.') : t('<b>Usuń plik install.php przez FTP</b> (nie udało się go usunąć automatycznie). Jest już wyłączony, ale nie powinien tam zostać.')) . '</p>'
            . '<p class="muted">' . ($tsNew !== null ? t('Ochrona przed botami (Cloudflare Turnstile) jest włączona na stronie logowania. ') : '') . t('Po zalogowaniu możesz włączyć logowanie dwuetapowe: menu konta, „Logowanie dwuetapowe”. Jeśli zaraz po instalacji logowanie zgłosi brak konfiguracji, odczekaj minutę (serwer odświeża pamięć podręczną).') . '</p>'
            . '<p><a class="btn primary" href="./">' . t('Zaloguj się') . '</a></p>');
    } while (false);
}

// ---- formularz ----
$checks = App::checks(true, false);
$list = '';
foreach ($checks as $c) {
    $list .= '<li class="' . ($c['ok'] ? 'ok' : 'bad') . '">' . ($c['ok'] ? '✓ ' : '✗ ') . e(tCheck($c['name']))
        . (!empty($c['info']) ? '<div class="muted">' . e(tCheck((string) $c['info'])) . '</div>' : '') . '</li>';
}
$domains = App::allowedDomains();
$proofOk = is_file($proofFile);

render('<h1>' . t('Instalacja jmail') . '</h1><p class="muted">' . t('To jedyna konfiguracja. Ten plik zniknie z serwera po udanej instalacji, a logować będziesz się adresem i hasłem skrzynki.') . '</p>'
    . '<ul id="installChecks" class="checks">' . $list . '</ul>'
    . '<h2>' . t('Krok 1. Potwierdź, że to Twój serwer') . '</h2>'
    . '<p>' . t('Utwórz przez FTP (albo Menedżer plików w DirectAdmin) <b>pusty plik</b> o nazwie <code id="proofName">{}</code> w tym samym katalogu, w którym leży plik install.php (obok index.php). Dzięki temu nikt poza Tobą nie zainstaluje aplikacji. Nazwa jest ważna tylko dla tej przeglądarki, więc nie zamykaj tej strony.', e($proofName)) . '</p>'
    . '<p id="proofStatus" class="' . ($proofOk ? 'ok' : 'bad') . '">' . ($proofOk ? t('✓ Plik znaleziony.') : t('✗ Nie widzę jeszcze tego pliku.')) . ' <a href="install.php?lang=' . lang() . '">' . t('Sprawdź ponownie') . '</a></p>'
    . '<form method="post" action="install.php?lang=' . lang() . '" autocomplete="off">'
    . '<input type="hidden" name="csrf" value="' . e($csrf) . '">'
    . '<h2>' . t('Krok 2. Serwer poczty i domeny') . '</h2>'
    . '<label class="field"><span>' . t('Serwer poczty (w DirectAdmin: „Host FTP/Poczta/SSH/MySQL (z zewnątrz)”)') . '</span>'
    . '<input name="mail_server" required maxlength="253" placeholder="host123456.hostido.net.pl" value="' . e($vals['mail_server']) . '"></label>'
    . '<label class="field"><span>' . t('Domeny skrzynek (zostaw puste, aby użyć wykrytych')
    . ($domains ? ': ' . e(implode(', ', $domains)) : t(': nie wykryto żadnych, wpisz własne')) . ')</span>'
    . '<input name="domains" maxlength="600" placeholder="mojadomena.pl, innadomena.pl" value="' . e($vals['domains']) . '"></label>'
    . '<h2>' . t('Krok 3 (opcjonalny). Ochrona logowania przed botami') . '</h2>'
    . '<p class="muted">' . t('Cloudflare Turnstile: w panelu Cloudflare wejdź w <b>Turnstile</b> → <b>Add widget</b>, jako domenę podaj adres tej strony i skopiuj tu oba klucze. Zostaw puste, jeśli nie chcesz tej ochrony (możesz ją dodać później w config.php).') . '</p>'
    . '<label class="field"><span>' . t('Site Key (klucz publiczny)') . '</span><input name="turnstile_site_key" maxlength="100" autocomplete="off" value="' . e($vals['ts_site']) . '"></label>'
    . '<label class="field"><span>' . t('Secret Key (klucz tajny)') . '</span><input name="turnstile_secret" maxlength="100" autocomplete="off" value=""></label>'
    . ($error !== '' ? '<p id="installError" class="error" role="alert">' . e($error) . '</p>' : '')
    . '<button class="btn primary" type="submit">' . t('Zainstaluj') . '</button></form>', $error === '' ? 200 : (http_response_code() >= 400 ? http_response_code() : 400));

/* Tłumaczenia instalatora: tekst polski => [en, de, es, fr, uk]. Plik znika razem z instalatorem. */
function installTranslations(): string
{
    return <<<'JSON'
{
"Instalacja jmail": [
"jmail setup",
"jmail-Installation",
"Instalación de jmail",
"Installation de jmail",
"Встановлення jmail"
],
"jmail jest już zainstalowany": [
"jmail is already installed",
"jmail ist bereits installiert",
"jmail ya está instalado",
"jmail est déjà installé",
"jmail уже встановлено"
],
"Instalator jest wyłączony": [
"The installer is disabled",
"Der Installer ist deaktiviert",
"El instalador está desactivado",
"L'installateur est désactivé",
"Інсталятор вимкнено"
],
" (usuń plik install.php ręcznie przez FTP)": [
" (delete install.php manually via FTP)",
" (lösche install.php manuell per FTP)",
" (elimina install.php manualmente por FTP)",
" (supprimez install.php manuellement par FTP)",
" (видаліть файл install.php вручну через FTP)"
],
" i został usunięty": [
" and has been deleted",
" und wurde gelöscht",
" y se ha eliminado",
" et a été supprimé",
" і був видалений"
],
"Przejdź do logowania": [
"Go to sign-in",
"Zur Anmeldung",
"Ir al inicio de sesión",
"Aller à la connexion",
"Перейти до входу"
],
"Błędne mail_imap w config.php": [
"Invalid mail_imap in config.php",
"Ungültiges mail_imap in config.php",
"mail_imap no válido en config.php",
"mail_imap non valide dans config.php",
"Некоректний mail_imap у config.php"
],
"Nie mogę bezpiecznie połączyć się z serwerem {} ({}). ": [
"Cannot securely connect to the server {} ({}). ",
"Sichere Verbindung zum Server {} nicht möglich ({}). ",
"No puedo conectar de forma segura con el servidor {} ({}). ",
"Connexion sécurisée au serveur {} impossible ({}). ",
"Не вдається безпечно з'єднатися із сервером {} ({}). "
],
"Sprawdź nazwę serwera poczty (w DirectAdmin: „Host FTP/Poczta/SSH/MySQL (z zewnątrz)”). Dla certyfikatu musi to być nazwa hostXXXXXX.hostido.net.pl, a nie mail.twojadomena.pl.": [
"Check the mail server name (in DirectAdmin: the external FTP/mail/SSH/MySQL host). For the certificate it must be the hosting server name (e.g. hostXXXXXX.hostido.net.pl), not mail.yourdomain.com.",
"Prüfe den Namen des Mailservers (in DirectAdmin: der externe FTP-/Mail-/SSH-/MySQL-Host). Für das Zertifikat muss es der Name des Hosting-Servers sein (z. B. hostXXXXXX.hostido.net.pl), nicht mail.deinedomain.de.",
"Comprueba el nombre del servidor de correo (en DirectAdmin: el host externo de FTP/correo/SSH/MySQL). Para el certificado debe ser el nombre del servidor de alojamiento (p. ej. hostXXXXXX.hostido.net.pl), no mail.tudominio.es.",
"Vérifiez le nom du serveur de messagerie (dans DirectAdmin : l'hôte externe FTP/messagerie/SSH/MySQL). Pour le certificat, il doit s'agir du nom du serveur d'hébergement (p. ex. hostXXXXXX.hostido.net.pl), et non de mail.votredomaine.fr.",
"Перевірте назву поштового сервера (у DirectAdmin: зовнішній хост FTP/пошти/SSH/MySQL). Для сертифіката це має бути назва сервера хостингу (наприклад, hostXXXXXX.hostido.net.pl), а не mail.vashdomen.ua."
],
"Nie mogę odczytać config.php.": [
"Cannot read config.php.",
"config.php kann nicht gelesen werden.",
"No puedo leer config.php.",
"Impossible de lire config.php.",
"Не вдається прочитати config.php."
],
"Nie udało się zapisać config.php automatycznie. Otwórz plik config.php (przez FTP lub Menedżer plików), wpisz w nim linię 'mail_server' => 'twoj-serwer', i wgraj go na serwer. Potem wróć tu i kliknij Zainstaluj ponownie.": [
"Could not write config.php automatically. Open config.php (via FTP or the file manager), enter the line 'mail_server' => 'your-server', and upload it. Then come back here and click Install again.",
"config.php konnte nicht automatisch geschrieben werden. Öffne config.php (per FTP oder Dateimanager), trage die Zeile 'mail_server' => 'dein-server', ein und lade die Datei hoch. Komm dann hierher zurück und klicke erneut auf Installieren.",
"No se pudo escribir config.php automáticamente. Abre config.php (por FTP o con el administrador de archivos), escribe la línea 'mail_server' => 'tu-servidor', y súbelo. Después vuelve aquí y pulsa Instalar de nuevo.",
"Impossible d'écrire config.php automatiquement. Ouvrez config.php (par FTP ou avec le gestionnaire de fichiers), saisissez la ligne 'mail_server' => 'votre-serveur', puis téléversez-le. Revenez ensuite ici et cliquez de nouveau sur Installer.",
"Не вдалося автоматично записати config.php. Відкрийте config.php (через FTP або файловий менеджер), впишіть рядок 'mail_server' => 'ваш-сервер', і завантажте файл на сервер. Потім поверніться сюди й натисніть «Встановити» ще раз."
],
"Niedozwolone źródło żądania.": [
"Request origin not allowed.",
"Herkunft der Anfrage nicht erlaubt.",
"Origen de la solicitud no permitido.",
"Origine de la requête non autorisée.",
"Недозволене джерело запиту."
],
"Sesja instalacji wygasła. Odśwież stronę i spróbuj ponownie.": [
"The setup session has expired. Refresh the page and try again.",
"Die Installationssitzung ist abgelaufen. Lade die Seite neu und versuche es erneut.",
"La sesión de instalación ha caducado. Actualiza la página e inténtalo de nuevo.",
"La session d'installation a expiré. Actualisez la page et réessayez.",
"Сеанс встановлення завершився. Оновіть сторінку й спробуйте ще раз."
],
"Nie widzę pliku {} w katalogu instalatora. Utwórz go (pusty) przez FTP i kliknij Zainstaluj ponownie.": [
"I cannot see the file {} in the installer folder. Create it (empty) via FTP and click Install again.",
"Ich finde die Datei {} im Installer-Verzeichnis nicht. Lege sie (leer) per FTP an und klicke erneut auf Installieren.",
"No veo el archivo {} en la carpeta del instalador. Créalo (vacío) por FTP y pulsa Instalar de nuevo.",
"Je ne vois pas le fichier {} dans le dossier de l'installateur. Créez-le (vide) par FTP et cliquez de nouveau sur Installer.",
"Не бачу файлу {} у теці інсталятора. Створіть його (порожній) через FTP і натисніть «Встановити» ще раз."
],
"Niespełniony wymóg: {}": [
"Requirement not met: {}",
"Anforderung nicht erfüllt: {}",
"Requisito no cumplido: {}",
"Exigence non satisfaite : {}",
"Вимогу не виконано: {}"
],
"Katalog danych jest publicznie dostępny. Przenieś go poza public_html (data_dir w config.php).": [
"The data folder is publicly accessible. Move it outside public_html (data_dir in config.php).",
"Das Datenverzeichnis ist öffentlich erreichbar. Verschiebe es außerhalb von public_html (data_dir in config.php).",
"La carpeta de datos es de acceso público. Muévela fuera de public_html (data_dir en config.php).",
"Le dossier de données est accessible publiquement. Déplacez-le hors de public_html (data_dir dans config.php).",
"Тека даних публічно доступна. Перенесіть її за межі public_html (data_dir у config.php)."
],
"Podaj poprawną nazwę serwera poczty, np. host123456.hostido.net.pl.": [
"Enter a valid mail server name, e.g. host123456.hostido.net.pl.",
"Gib einen gültigen Mailserver-Namen ein, z. B. host123456.hostido.net.pl.",
"Introduce un nombre de servidor de correo válido, p. ej. host123456.hostido.net.pl.",
"Saisissez un nom de serveur de messagerie valide, p. ex. host123456.hostido.net.pl.",
"Введіть правильну назву поштового сервера, наприклад host123456.hostido.net.pl."
],
"Nie wykryto domen na koncie. Wpisz je ręcznie (oddzielone przecinkami).": [
"No domains were detected on the account. Enter them manually (comma-separated).",
"Auf dem Konto wurden keine Domains erkannt. Gib sie manuell ein (durch Kommas getrennt).",
"No se detectaron dominios en la cuenta. Introdúcelos manualmente (separados por comas).",
"Aucun domaine détecté sur le compte. Saisissez-les manuellement (séparés par des virgules).",
"Домени на обліковому записі не виявлено. Введіть їх вручну (через кому)."
],
"Gotowe": [
"Done",
"Fertig",
"Listo",
"Terminé",
"Готово"
],
"jmail jest skonfigurowany dla serwera <b>{}</b>. Logujesz się adresem e-mail i hasłem swojej skrzynki.": [
"jmail is configured for the server <b>{}</b>. You sign in with the email address and password of your mailbox.",
"jmail ist für den Server <b>{}</b> konfiguriert. Du meldest dich mit E-Mail-Adresse und Passwort deines Postfachs an.",
"jmail está configurado para el servidor <b>{}</b>. Inicias sesión con el correo electrónico y la contraseña de tu buzón.",
"jmail est configuré pour le serveur <b>{}</b>. Vous vous connectez avec l'adresse e-mail et le mot de passe de votre boîte.",
"jmail налаштовано для сервера <b>{}</b>. Ви входите за адресою e-mail і паролем своєї скриньки."
],
"Plik install.php został usunięty z serwera.": [
"The file install.php has been deleted from the server.",
"Die Datei install.php wurde vom Server gelöscht.",
"El archivo install.php se ha eliminado del servidor.",
"Le fichier install.php a été supprimé du serveur.",
"Файл install.php видалено із сервера."
],
"<b>Usuń plik install.php przez FTP</b> (nie udało się go usunąć automatycznie). Jest już wyłączony, ale nie powinien tam zostać.": [
"<b>Delete install.php via FTP</b> (it could not be deleted automatically). It is already disabled, but it should not stay there.",
"<b>Lösche install.php per FTP</b> (es konnte nicht automatisch gelöscht werden). Die Datei ist bereits deaktiviert, sollte aber nicht dort bleiben.",
"<b>Elimina install.php por FTP</b> (no se pudo eliminar automáticamente). Ya está desactivado, pero no debería quedarse ahí.",
"<b>Supprimez install.php par FTP</b> (la suppression automatique a échoué). Il est déjà désactivé, mais il ne doit pas y rester.",
"<b>Видаліть install.php через FTP</b> (автоматично видалити не вдалося). Він уже вимкнений, але не повинен там залишатися."
],
"Ochrona przed botami (Cloudflare Turnstile) jest włączona na stronie logowania. ": [
"Bot protection (Cloudflare Turnstile) is enabled on the sign-in page. ",
"Der Bot-Schutz (Cloudflare Turnstile) ist auf der Anmeldeseite aktiviert. ",
"La protección antibot (Cloudflare Turnstile) está activada en la página de inicio de sesión. ",
"La protection anti-bot (Cloudflare Turnstile) est activée sur la page de connexion. ",
"Захист від ботів (Cloudflare Turnstile) увімкнено на сторінці входу. "
],
"Po zalogowaniu możesz włączyć logowanie dwuetapowe: menu konta, „Logowanie dwuetapowe”. Jeśli zaraz po instalacji logowanie zgłosi brak konfiguracji, odczekaj minutę (serwer odświeża pamięć podręczną).": [
"After signing in you can turn on two-step sign-in: account menu, “Two-step sign-in and sessions”. If sign-in reports missing configuration right after installation, wait a minute (the server refreshes its cache).",
"Nach der Anmeldung kannst du die Zwei-Faktor-Anmeldung aktivieren: Kontomenü, „Zwei-Faktor-Anmeldung und Sitzungen“. Meldet die Anmeldung direkt nach der Installation eine fehlende Konfiguration, warte eine Minute (der Server aktualisiert seinen Cache).",
"Después de iniciar sesión puedes activar la verificación en dos pasos: menú de la cuenta, «Verificación en dos pasos y sesiones». Si justo tras la instalación el inicio de sesión indica que falta la configuración, espera un minuto (el servidor actualiza su caché).",
"Après la connexion, vous pouvez activer la connexion en deux étapes : menu du compte, « Connexion en deux étapes et sessions ». Si juste après l'installation la connexion signale une configuration manquante, attendez une minute (le serveur actualise son cache).",
"Після входу можна ввімкнути двоетапний вхід: меню облікового запису, «Двоетапний вхід і сеанси». Якщо одразу після встановлення вхід повідомляє про відсутність налаштувань, зачекайте хвилину (сервер оновлює кеш)."
],
"Zaloguj się": [
"Sign in",
"Anmelden",
"Iniciar sesión",
"Se connecter",
"Увійти"
],
"To jedyna konfiguracja. Ten plik zniknie z serwera po udanej instalacji, a logować będziesz się adresem i hasłem skrzynki.": [
"This is the only setup. This file disappears from the server after a successful installation, and you will sign in with the address and password of your mailbox.",
"Das ist die einzige Konfiguration. Diese Datei verschwindet nach erfolgreicher Installation vom Server, und du meldest dich mit Adresse und Passwort deines Postfachs an.",
"Esta es la única configuración. Este archivo desaparece del servidor tras una instalación correcta, y iniciarás sesión con la dirección y la contraseña de tu buzón.",
"C'est la seule configuration. Ce fichier disparaît du serveur après une installation réussie, et vous vous connecterez avec l'adresse et le mot de passe de votre boîte.",
"Це єдине налаштування. Цей файл зникне із сервера після успішного встановлення, а входити ви будете за адресою й паролем скриньки."
],
"Krok 1. Potwierdź, że to Twój serwer": [
"Step 1. Confirm that this is your server",
"Schritt 1. Bestätige, dass dies dein Server ist",
"Paso 1. Confirma que este es tu servidor",
"Étape 1. Confirmez qu'il s'agit de votre serveur",
"Крок 1. Підтвердьте, що це ваш сервер"
],
"Utwórz przez FTP (albo Menedżer plików w DirectAdmin) <b>pusty plik</b> o nazwie <code id=\"proofName\">{}</code> w tym samym katalogu, w którym leży plik install.php (obok index.php). Dzięki temu nikt poza Tobą nie zainstaluje aplikacji. Nazwa jest ważna tylko dla tej przeglądarki, więc nie zamykaj tej strony.": [
"Create an <b>empty file</b> named <code id=\"proofName\">{}</code> via FTP (or the DirectAdmin file manager) in the same folder as install.php (next to index.php). This way nobody but you can install the app. The name is valid only for this browser, so do not close this page.",
"Lege per FTP (oder den DirectAdmin-Dateimanager) eine <b>leere Datei</b> mit dem Namen <code id=\"proofName\">{}</code> im selben Verzeichnis wie install.php an (neben index.php). So kann außer dir niemand die Anwendung installieren. Der Name gilt nur für diesen Browser, schließe diese Seite also nicht.",
"Crea por FTP (o con el administrador de archivos de DirectAdmin) un <b>archivo vacío</b> llamado <code id=\"proofName\">{}</code> en la misma carpeta que install.php (junto a index.php). Así nadie más que tú puede instalar la aplicación. El nombre solo vale para este navegador, así que no cierres esta página.",
"Créez par FTP (ou avec le gestionnaire de fichiers de DirectAdmin) un <b>fichier vide</b> nommé <code id=\"proofName\">{}</code> dans le même dossier que install.php (à côté de index.php). Ainsi, personne d'autre que vous ne peut installer l'application. Le nom n'est valable que pour ce navigateur, ne fermez donc pas cette page.",
"Створіть через FTP (або файловий менеджер DirectAdmin) <b>порожній файл</b> з назвою <code id=\"proofName\">{}</code> у тій самій теці, де лежить install.php (поруч з index.php). Так ніхто, крім вас, не встановить застосунок. Назва дійсна лише для цього браузера, тож не закривайте цю сторінку."
],
"✓ Plik znaleziony.": [
"✓ File found.",
"✓ Datei gefunden.",
"✓ Archivo encontrado.",
"✓ Fichier trouvé.",
"✓ Файл знайдено."
],
"✗ Nie widzę jeszcze tego pliku.": [
"✗ I cannot see the file yet.",
"✗ Ich sehe die Datei noch nicht.",
"✗ Todavía no veo el archivo.",
"✗ Je ne vois pas encore le fichier.",
"✗ Поки що не бачу цього файлу."
],
"Sprawdź ponownie": [
"Check again",
"Erneut prüfen",
"Comprobar de nuevo",
"Vérifier à nouveau",
"Перевірити ще раз"
],
"Krok 2. Serwer poczty i domeny": [
"Step 2. Mail server and domains",
"Schritt 2. Mailserver und Domains",
"Paso 2. Servidor de correo y dominios",
"Étape 2. Serveur de messagerie et domaines",
"Крок 2. Поштовий сервер і домени"
],
"Serwer poczty (w DirectAdmin: „Host FTP/Poczta/SSH/MySQL (z zewnątrz)”)": [
"Mail server (in DirectAdmin: the external FTP/mail/SSH/MySQL host)",
"Mailserver (in DirectAdmin: der externe FTP-/Mail-/SSH-/MySQL-Host)",
"Servidor de correo (en DirectAdmin: el host externo de FTP/correo/SSH/MySQL)",
"Serveur de messagerie (dans DirectAdmin : l'hôte externe FTP/messagerie/SSH/MySQL)",
"Поштовий сервер (у DirectAdmin: зовнішній хост FTP/пошти/SSH/MySQL)"
],
"Domeny skrzynek (zostaw puste, aby użyć wykrytych": [
"Mailbox domains (leave empty to use the detected ones",
"Postfach-Domains (leer lassen, um die erkannten zu verwenden",
"Dominios de los buzones (déjalo vacío para usar los detectados",
"Domaines des boîtes (laissez vide pour utiliser ceux détectés",
"Домени скриньок (залиште порожнім, щоб використати виявлені"
],
": nie wykryto żadnych, wpisz własne": [
": none detected, enter your own",
": keine erkannt, gib eigene ein",
": no se detectó ninguno, introduce los tuyos",
": aucun détecté, saisissez les vôtres",
": не виявлено жодного, введіть власні"
],
"Krok 3 (opcjonalny). Ochrona logowania przed botami": [
"Step 3 (optional). Protect sign-in from bots",
"Schritt 3 (optional). Anmeldung vor Bots schützen",
"Paso 3 (opcional). Proteger el inicio de sesión de los bots",
"Étape 3 (facultative). Protéger la connexion contre les robots",
"Крок 3 (необов'язковий). Захист входу від ботів"
],
"Cloudflare Turnstile: w panelu Cloudflare wejdź w <b>Turnstile</b> → <b>Add widget</b>, jako domenę podaj adres tej strony i skopiuj tu oba klucze. Zostaw puste, jeśli nie chcesz tej ochrony (możesz ją dodać później w config.php).": [
"Cloudflare Turnstile: in the Cloudflare dashboard open <b>Turnstile</b> → <b>Add widget</b>, enter the address of this site as the domain and copy both keys here. Leave empty if you do not want this protection (you can add it later in config.php).",
"Cloudflare Turnstile: Öffne im Cloudflare-Dashboard <b>Turnstile</b> → <b>Add widget</b>, gib die Adresse dieser Seite als Domain an und kopiere beide Schlüssel hierher. Lass die Felder leer, wenn du diesen Schutz nicht möchtest (du kannst ihn später in config.php ergänzen).",
"Cloudflare Turnstile: en el panel de Cloudflare abre <b>Turnstile</b> → <b>Add widget</b>, indica la dirección de este sitio como dominio y copia aquí ambas claves. Déjalo vacío si no quieres esta protección (puedes añadirla más tarde en config.php).",
"Cloudflare Turnstile : dans le tableau de bord Cloudflare, ouvrez <b>Turnstile</b> → <b>Add widget</b>, indiquez l'adresse de ce site comme domaine et copiez ici les deux clés. Laissez vide si vous ne souhaitez pas cette protection (vous pourrez l'ajouter plus tard dans config.php).",
"Cloudflare Turnstile: у панелі Cloudflare відкрийте <b>Turnstile</b> → <b>Add widget</b>, вкажіть адресу цього сайту як домен і скопіюйте сюди обидва ключі. Залиште порожнім, якщо не хочете цього захисту (його можна додати пізніше в config.php)."
],
"Site Key (klucz publiczny)": [
"Site Key (public key)",
"Site Key (öffentlicher Schlüssel)",
"Site Key (clave pública)",
"Site Key (clé publique)",
"Site Key (відкритий ключ)"
],
"Secret Key (klucz tajny)": [
"Secret Key (private key)",
"Secret Key (geheimer Schlüssel)",
"Secret Key (clave secreta)",
"Secret Key (clé secrète)",
"Secret Key (секретний ключ)"
],
"Zainstaluj": [
"Install",
"Installieren",
"Instalar",
"Installer",
"Встановити"
],
"PHP 8.1 lub nowszy": [
"PHP 8.1 or newer",
"PHP 8.1 oder neuer",
"PHP 8.1 o posterior",
"PHP 8.1 ou plus récent",
"PHP 8.1 або новіший"
],
"Rozszerzenie {}": [
"Extension {}",
"Erweiterung {}",
"Extensión {}",
"Extension {}",
"Розширення {}"
],
"Połączenie HTTPS": [
"HTTPS connection",
"HTTPS-Verbindung",
"Conexión HTTPS",
"Connexion HTTPS",
"З'єднання HTTPS"
],
"Włącz certyfikat SSL (Let's Encrypt) w panelu hostingu": [
"Enable the SSL certificate (Let's Encrypt) in the hosting panel",
"Aktiviere das SSL-Zertifikat (Let's Encrypt) im Hosting-Panel",
"Activa el certificado SSL (Let's Encrypt) en el panel del alojamiento",
"Activez le certificat SSL (Let's Encrypt) dans le panneau de l'hébergeur",
"Увімкніть SSL-сертифікат (Let's Encrypt) у панелі хостингу"
],
"Zapis w katalogu danych": [
"Write access to the data folder",
"Schreibzugriff auf das Datenverzeichnis",
"Escritura en la carpeta de datos",
"Écriture dans le dossier de données",
"Запис у теку даних"
],
"Serwer poczty (mail_server w config.php)": [
"Mail server (mail_server in config.php)",
"Mailserver (mail_server in config.php)",
"Servidor de correo (mail_server en config.php)",
"Serveur de messagerie (mail_server dans config.php)",
"Поштовий сервер (mail_server у config.php)"
],
"Wpisz nazwę serwera, np. host123456.hostido.net.pl": [
"Enter the server name, e.g. host123456.hostido.net.pl",
"Gib den Servernamen ein, z. B. host123456.hostido.net.pl",
"Introduce el nombre del servidor, p. ej. host123456.hostido.net.pl",
"Saisissez le nom du serveur, p. ex. host123456.hostido.net.pl",
"Введіть назву сервера, наприклад host123456.hostido.net.pl"
],
"Domeny skrzynek": [
"Mailbox domains",
"Postfach-Domains",
"Dominios de los buzones",
"Domaines des boîtes",
"Домени скриньок"
],
"Nie wykryto domen. Wpisz je w allowed_domains w config.php": [
"No domains detected. Enter them in allowed_domains in config.php",
"Keine Domains erkannt. Trage sie in allowed_domains in config.php ein",
"No se detectaron dominios. Introdúcelos en allowed_domains en config.php",
"Aucun domaine détecté. Saisissez-les dans allowed_domains dans config.php",
"Домени не виявлено. Впишіть їх в allowed_domains у config.php"
],
"Katalog danych niedostępny z internetu": [
"Data folder not reachable from the internet",
"Datenverzeichnis nicht aus dem Internet erreichbar",
"Carpeta de datos no accesible desde internet",
"Dossier de données inaccessible depuis Internet",
"Тека даних недоступна з інтернету"
],
"Nie udało się sprawdzić automatycznie. Otwórz w przeglądarce adres .../data/probe.txt: powinien pokazać błąd 403 lub 404.": [
"Could not check automatically. Open .../data/probe.txt in the browser: it should show a 403 or 404 error.",
"Automatische Prüfung nicht möglich. Öffne im Browser .../data/probe.txt: Es sollte ein Fehler 403 oder 404 erscheinen.",
"No se pudo comprobar automáticamente. Abre en el navegador .../data/probe.txt: debería mostrar un error 403 o 404.",
"Vérification automatique impossible. Ouvrez .../data/probe.txt dans le navigateur : une erreur 403 ou 404 doit s'afficher.",
"Не вдалося перевірити автоматично. Відкрийте в браузері .../data/probe.txt: має з'явитися помилка 403 або 404."
],
"Serwer nie obsługuje plików .htaccess. Przenieś katalog data poza public_html i ustaw data_dir w config.php.": [
"The server does not support .htaccess files. Move the data folder outside public_html and set data_dir in config.php.",
"Der Server unterstützt keine .htaccess-Dateien. Verschiebe das Verzeichnis data außerhalb von public_html und setze data_dir in config.php.",
"El servidor no admite archivos .htaccess. Mueve la carpeta data fuera de public_html y define data_dir en config.php.",
"Le serveur ne prend pas en charge les fichiers .htaccess. Déplacez le dossier data hors de public_html et définissez data_dir dans config.php.",
"Сервер не підтримує файли .htaccess. Перенесіть теку data за межі public_html і задайте data_dir у config.php."
],
"Niepoprawna domena: {}": [
"Invalid domain: {}",
"Ungültige Domain: {}",
"Dominio no válido: {}",
"Domaine non valide : {}",
"Некоректний домен: {}"
],
"Cloudflare Turnstile: podaj oba klucze (Site Key i Secret Key) w poprawnej postaci albo zostaw oba pola puste.": [
"Cloudflare Turnstile: enter both keys (Site Key and Secret Key) in the correct format or leave both fields empty.",
"Cloudflare Turnstile: Gib beide Schlüssel (Site Key und Secret Key) im richtigen Format ein oder lass beide Felder leer.",
"Cloudflare Turnstile: introduce ambas claves (Site Key y Secret Key) en el formato correcto o deja ambos campos vacíos.",
"Cloudflare Turnstile : saisissez les deux clés (Site Key et Secret Key) au bon format ou laissez les deux champs vides.",
"Cloudflare Turnstile: введіть обидва ключі (Site Key і Secret Key) у правильному форматі або залиште обидва поля порожніми."
]
}
JSON;
}
