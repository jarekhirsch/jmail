# jmail

[English](README.md) | **Polski** | [Deutsch](README.de.md) | [Español](README.es.md) | [Français](README.fr.md) | [Українська](README.uk.md)

**Bezpieczna, prosta nakładka na Twoją pocztę w stylu Gmaila.** Webmail i aplikacja PWA w PHP, którą wgrywasz przez FTP na zwykły hosting
i logujesz się do niej adresem e-mail oraz hasłem swojej skrzynki. Bez własnych kont, bez administratora, bez bazy z hasłami.

![Licencja MIT](https://img.shields.io/badge/licencja-MIT-green) ![PHP 8.1+](https://img.shields.io/badge/PHP-8.1%2B-777bb4) ![Testy](https://img.shields.io/badge/testy-127%20API%20%2B%2010%20i18n%20%2B%20UI-brightgreen) ![PWA](https://img.shields.io/badge/PWA-tak-5a0fc8) ![Języki](https://img.shields.io/badge/j%C4%99zyki-PL%20EN%20DE%20ES%20FR%20UK-blue)

<p align="center"><img src="docs/screenshots/lista.png" alt="Lista wiadomości w jmail" width="900"></p>

## Dlaczego jmail

Stworzony z myślą o poczcie na własnej domenie (np. na Hostido przez DirectAdmin), gdzie nie ma SSH ani Dockera, a zwykły webmail
bywa toporny albo mało bezpieczny. jmail łączy się z serwerem poczty przez IMAP i SMTP i niczego nie przechowuje poza drobnymi ustawieniami.

- **Logowanie jak w poczcie:** adres + hasło skrzynki. Hasło żyje tylko w zaszyfrowanej sesji (AES-256-GCM), klucz jest w ciasteczku przeglądarki.
  Kradzież bazy czy plików z FTP nie daje dostępu do poczty.
- **Instalacja w przeglądarce:** wgrywasz pliki, otwierasz stronę, wpisujesz nazwę serwera poczty. Instalator sam się usuwa.
- **Interfejs znany z Gmaila:** foldery, gwiazdki, skróty klawiszowe, wyszukiwanie, responsywny układ i instalacja jako aplikacja (PWA).
- **Sześć języków interfejsu:** polski, angielski, niemiecki, hiszpański, francuski i ukraiński, wybierane automatycznie według przeglądarki i przełączane w dowolnej chwili.

## Funkcje

| Poczta | Wygoda | Bezpieczeństwo |
|---|---|---|
| Wiele skrzynek w jednej sesji, przełączanie w menu awatara jak w Gmailu | **Cofnij wysyłanie** (5 do 30 s) | Ochrona przed phishingiem: SPF/DKIM/DMARC, podszywanie pod Twoją domenę, łudząco podobne domeny, fałszywe linki |
| **Wątki (konwersacje)** z nagłówków maili | Przypomnienie o zapomnianym załączniku | Treść maili w izolowanej ramce, bez skryptów, obrazy zewnętrzne ukryte do kliknięcia |
| Aliasy nadawcy z własnym podpisem | Szablony (szybkie odpowiedzi) | Rozpoznawanie niebezpiecznych załączników po zawartości (SVG, HTML, podwójne rozszerzenia) |
| Podpowiedzi adresów z Wysłanych i Odebranych, bez zapisu kontaktów | Podgląd obrazów i tekstów bez pobierania | Logowanie dwuetapowe (TOTP), ochrona CSRF, blokady prób logowania |
| Stopka z formatowaniem i logo | Pasek zajętości skrzynki | Cloudflare Turnstile przy logowaniu (opcjonalnie) |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/watek.png" alt="Widok wątku"><br><sub>Widok wątku z rozwijanymi wiadomościami</sub></td>
<td width="50%"><img src="docs/screenshots/phishing.png" alt="Ostrzeżenie przed phishingiem"><br><sub>Ostrzeżenie przed podejrzanym linkiem</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/konta.png" alt="Przełączanie skrzynek"><br><sub>Przełączanie skrzynek w menu awatara</sub></td>
<td><img src="docs/screenshots/ustawienia.png" alt="Aliasy i szablony"><br><sub>Aliasy nadawcy i szablony w ustawieniach</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/lang-de.png" alt="Interfejs po niemiecku"><br><sub>Interfejs po niemiecku</sub></td>
<td><img src="docs/screenshots/lang-uk.png" alt="Interfejs po ukraińsku"><br><sub>Interfejs po ukraińsku, z wyborem języka w menu</sub></td>
</tr>
</table>

## Języki

Interfejs, komunikaty serwera (błędy, limity) i ostrzeżenia antyphishingowe są dostępne po **polsku, angielsku, niemiecku, hiszpańsku, francusku i ukraińsku**.
Przy pierwszej wizycie język jest brany z przeglądarki. Zmienisz go na stronie logowania i w menu awatara, a wybór zapamiętuje się w przeglądarce.
Jednorazowy instalator (`install.php`) mówi w tych samych sześciu językach (`install.php?lang=de` i tak dalej).

Celowo nie jest tłumaczony opcjonalny „tryb wulgarny” (tylko po polsku) ani treść samych maili.

**Dodanie języka** to jedna kolumna w [`jmail/i18n-data.js`](jmail/i18n-data.js) i jedna linia na liście `LANGS` w [`jmail/i18n.js`](jmail/i18n.js).
Test `tests/i18n.test.mjs` sprawdza, czy niczego nie brakuje (każdy tekst z kodu, każdy komunikat serwera, każdy znacznik `{}`).

## Szybki start

1. W panelu hostingu włącz HTTPS (Let's Encrypt) i PHP 8.1+ (rozszerzenia `pdo_sqlite`, `mbstring`, `openssl`, `iconv`, `dom`).
2. Wgraj przez FTP zawartość folderu [`jmail/`](jmail) do katalogu strony (razem z ukrytymi plikami `.htaccess` i `.user.ini`).
3. Otwórz stronę. Instalator poprosi o utworzenie pustego pliku potwierdzającego dostęp do serwera, a potem o nazwę serwera poczty
   (np. `host123456.hostido.net.pl`).
4. Zaloguj się adresem i hasłem swojej skrzynki.

Pełna instrukcja z rozwiązywaniem problemów: [`docs/INSTALL.pl.md`](docs/INSTALL.pl.md) (po angielsku: [`docs/INSTALL.md`](docs/INSTALL.md)).
Aktualizacja istniejącej instalacji: wgraj nowe pliki na stare, bez nadpisywania `config.php`, `data/` i `app/key.php`.

## Bezpieczeństwo

Aplikacja jest zaprojektowana tak, żeby minimalizować, co może pójść źle:

- połączenia tylko z serwerem poczty z `config.php` i tylko dla domen Twojego konta hostingowego, z weryfikacją certyfikatu TLS,
- hasła nigdy w bazie ani w plikach, sesje z bezwzględnym limitem życia (7 dni) i wygasaniem po 12 godzinach bezczynności,
- ciasteczko `__Host-` (HttpOnly, Secure, SameSite=Strict), CSRF, ścisła polityka CSP, HSTS, COOP/CORP, brak CORS,
- treść maili czyszczona przez HTML Purifier i pokazywana w ramce bez skryptów, bez zewnętrznych zasobów,
- blokada na 15 minut po 8 nieudanych próbach logowania (adres, IP) i opcjonalny Cloudflare Turnstile,
- ślady błędów PHP w logach nie zawierają haseł (`zend.exception_ignore_args`).

Jeśli znajdziesz lukę, zgłoś ją prywatnie (zakładka *Security* tego repozytorium) zamiast otwierać publiczne zgłoszenie.
Szczegóły: [`SECURITY.md`](SECURITY.md).

## Świadome ograniczenia

jmail nie wysyła wiadomości o zaplanowanej godzinie, nie wysyła powiadomień push i nie ustawia autoodpowiedzi na urlop, bo wszystkie te funkcje
wymagałyby, żeby serwer działał w Twoim imieniu pod Twoją nieobecność, czyli trzymał hasło skrzynki. To przeczy głównej zasadzie projektu.
Podglądu PDF też nie ma (z powodów izolacji). Autoodpowiedź ustawisz w panelu poczty hostingu.

## Technologia

PHP 8.1+ (bez frameworka), SQLite (tylko ustawienia i sesje), własny klient IMAP, PHPMailer, HTML Purifier, frontend w czystym JavaScripcie bez bibliotek
i bez kroku budowania. Zależności PHP są dołączone w `jmail/app/vendor`, bo docelowe środowisko ma tylko FTP.

## Testy

127 testów API (m.in. bezpieczeństwo, izolacja sesji, instalator, phishing, test ofensywny), 10 testów tłumaczeń oraz test w prawdziwej przeglądarce (Playwright), który przełącza też wszystkie sześć języków.
Jak je uruchomić: [`tests/README.md`](tests/README.md).

## Licencja

[MIT](LICENSE). Możesz używać, kopiować, zmieniać i rozpowszechniać jmail, także komercyjnie, pod warunkiem pozostawienia informacji o prawach autorskich
i oznaczenia pierwotnego twórcy: **Jarek Hirsch ([hirsch.lt](https://hirsch.lt))**. Biblioteki w `jmail/app/vendor` mają własne licencje, opisane w
[`jmail/THIRD-PARTY.txt`](jmail/THIRD-PARTY.txt).
