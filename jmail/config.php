<?php
// ============================================================================
//  jmail - konfiguracja. Zwykle NIE musisz tu nic zmieniać: serwer poczty i
//  domeny wpisze instalator (install.php). Edytuj ten plik tylko, gdy chcesz
//  zmienić ustawienia po instalacji.
// ============================================================================
return [
    // SERWER POCZTY (wpisuje instalator). jmail łączy się WYŁĄCZNIE z tym serwerem.
    // Hostido: nazwa usługi z DirectAdmin (pole "Host FTP/Poczta/SSH/MySQL (z zewnątrz)").
    'mail_server' => '',            // np. 'host123456.hostido.net.pl'
    'mail_imap' => 'tls:993',       // Hostido: SSL/TLS, port 993
    'mail_smtp' => 'tls:465',       // Hostido: SSL/TLS, port 465

    // Domeny, z których można dodawać skrzynki. Puste = jmail sam odczyta domeny
    // z Twojego konta hostingowego (katalog domains/ w DirectAdmin).
    // Możesz też wpisać ręcznie, np. ['mojadomena.pl', 'innadomena.pl'].
    'allowed_domains' => [],

    // OCHRONA PRZED BOTAMI przy logowaniu: Cloudflare Turnstile (darmowe, bez obrazków do klikania).
    // Klucze wpisuje instalator, albo wklej je tu: Cloudflare -> Turnstile -> Add widget (domena tej strony).
    // Puste = bez weryfikacji. Klucz tajny nigdy nie trafia do przeglądarki.
    'turnstile_site_key' => '',
    'turnstile_secret' => '',

    // Czas życia sesji w godzinach (przedłużany przy aktywności).
    'session_hours' => 12,
    // Bezwzględny limit życia sesji w dniach (po tym czasie trzeba zalogować się ponownie, nawet przy ciągłym użyciu)
    'session_max_days' => 7,

    // Maksymalny łączny rozmiar załączników w MB (hosting może mieć niższy limit PHP).
    'max_upload_mb' => 25,

    // Katalog danych (baza). Domyślnie ./data, chroniony plikiem .htaccess.
    // Jeśli hosting nie obsługuje .htaccess (np. nginx), przenieś katalog data
    // POZA public_html i wpisz tu pełną ścieżkę, np. '/home/uzytkownik/jmail-data'.
    'data_dir' => '',

    // Tylko do testów lokalnych bez HTTPS. Na serwerze ZAWSZE true.
    'require_https' => true,

    // Ustaw true tylko, jeśli hosting działa za proxy, które przekazuje
    // X-Forwarded-Proto (np. Cloudflare "Flexible SSL"), a jmail nie wykrywa HTTPS.
    'trust_proxy_https' => false,

    // Nagłówek z prawdziwym IP klienta, gdy strona jest za Cloudflare: 'HTTP_CF_CONNECTING_IP'.
    // Zostaw pusty, jeśli nie używasz takiego proxy (inaczej ktoś mógłby podrobić IP).
    'client_ip_header' => '',
];
