# jmail: instalacja na Hostido (przez FTP)

[English](INSTALL.md) | **Polski**

jmail to webmail w stylu Gmaila do skrzynek z Twoich domen. Działa na zwykłym hostingu PHP: wgrywasz pliki przez FTP,
a całą resztę (instalację, logowanie, logowanie dwuetapowe, stopki) robisz w przeglądarce. Nie potrzebujesz SSH ani Node.js.

**Jak się logujesz:** adresem e-mail i hasłem swojej skrzynki, tak jak w zwykłej poczcie. jmail nie ma własnych kont, administratora ani
hasła do aplikacji. To tylko bezpieczna nakładka na Twoją pocztę na Hostido.

W repozytorium:

- `jmail/` **to wgrywasz na serwer** (zawartość tego folderu),
- `docs/INSTALL.pl.md`: ten plik (po angielsku: `docs/INSTALL.md`),
- `tests/`: automatyczne testy (nie wgrywaj ich na serwer).

## 1. Przygotowanie w panelu Hostido (DirectAdmin)

1. **Adres aplikacji.** Najprościej subdomena, np. `poczta.twojadomena.pl`, albo podkatalog strony, np. `twojadomena.pl/poczta/`.
2. **Certyfikat SSL.** Włącz darmowy Let's Encrypt dla tej domeny/subdomeny. Bez HTTPS jmail nie pozwoli się zalogować.
3. **Wersja PHP.** PHP 8.2 lub 8.3 z rozszerzeniami `pdo_sqlite`, `mbstring`, `openssl`, `iconv`, `dom` (zwykle włączone domyślnie; `gd` przyda się do wykrywania kodów QR w mailach). Instalator wszystko sprawdzi.
4. **Nazwa serwera poczty.** Na pulpicie DirectAdmin odczytaj pole **„Host FTP/Poczta/SSH/MySQL (z zewnątrz)”**, np. `host123456.hostido.net.pl`. Wpiszesz ją w instalatorze.

Plików nie musisz przed wgraniem edytować.

## 2. Wgraj pliki przez FTP

1. W FileZilli połącz się z szyfrowaniem **„Wymagaj jawnego FTP przez TLS”** (dane FTP masz w DirectAdmin). Unikaj zwykłego, nieszyfrowanego FTP.
2. Wejdź do katalogu docelowego, np. `domains/twojadomena.pl/public_html/poczta/` (albo katalog subdomeny).
3. Wgraj **całą zawartość** folderu `jmail/`, łącznie z ukrytymi plikami `.htaccess` i `.user.ini`
   (FileZilla wysyła je normalnie; w Finderze na Macu są niewidoczne, ale są w folderze) oraz plikiem `install.php`.

## 3. Instalacja w przeglądarce (instalator sam się usunie)

1. Otwórz `https://poczta.twojadomena.pl/` (albo `https://twojadomena.pl/poczta/`). Przekieruje Cię na stronę instalatora.
2. Lista kontroli na górze ma być zielona (PHP, rozszerzenia, HTTPS, zapis w katalogu danych, dane niedostępne z internetu).
3. **Krok 1: potwierdź, że to Twój serwer.** Instalator pokazuje nazwę pliku, np. `jmail-3f9a...c1.txt`.
   Utwórz **pusty plik** o tej nazwie przez FTP (FileZilla: prawy przycisk w oknie serwera, „Utwórz nowy plik”)
   albo w Menedżerze plików DirectAdmin, w tym samym katalogu, w którym leży `install.php`. Nie zamykaj strony instalatora.
   Dzięki temu nikt poza Tobą (kto nie ma dostępu FTP) nie może uruchomić instalacji ani przejąć aplikacji.
4. **Krok 2: serwer poczty i domeny.** Wpisz nazwę serwera z DirectAdmin (np. `host123456.hostido.net.pl`). Pole domen zostaw puste:
   instalator pokaże wykryte domeny z Twojego konta. Jeśli nic nie wykrył, wpisz domeny ręcznie, oddzielone przecinkami.
   Instalator sprawdza, czy z hostingu da się bezpiecznie połączyć z tym serwerem (z weryfikacją certyfikatu), i dopiero wtedy zapisuje ustawienia do `config.php`.
5. **Krok 3 (opcjonalny): ochrona przed botami.** Wklej klucze Cloudflare Turnstile (jak je zdobyć: punkt 8 poniżej) albo zostaw pola puste.
6. Kliknij **Zainstaluj**. Żadnego konta ani hasła nie zakładasz.
7. Po sukcesie zobaczysz „Gotowe”, a plik `install.php` oraz plik potwierdzający **znikną z serwera same**.
   Gdyby serwer nie pozwolił ich usunąć, instalator o tym poinformuje: usuń wtedy `install.php` ręcznie przez FTP (jest już wyłączony).
8. Zaloguj się adresem i hasłem swojej skrzynki. Opcjonalnie włącz **logowanie dwuetapowe** dla tej skrzynki: menu z literą w kółku
   (prawy górny róg) → **„Logowanie dwuetapowe i sesje”** → zeskanuj kod QR aplikacją (Google Authenticator, Aegis, 1Password, Bitwarden).

Instalator nie ma żadnego hasła do odgadnięcia. Bez możliwości zapisu plików na serwerze nie da się go dokończyć, a ponowne wgranie `install.php`
po instalacji nic nie daje (od razu się wyłącza i usuwa).

## 4. Logowanie i dodatkowe skrzynki

Na stronie logowania wpisz pełny adres (np. `jan@twojadomena.pl`) i hasło tej skrzynki. jmail sprawdza je na serwerze poczty.
Hasło nie jest zapisywane w bazie: trzymane jest tylko w zaszyfrowanej sesji, a klucz jest wyłącznie w ciasteczku Twojej przeglądarki.

Żeby dodać kolejną skrzynkę, kliknij swój awatar w prawym górnym rogu (jak w Gmailu) i wybierz „Dodaj kolejną skrzynkę”, wpisz początek adresu, wybierz domenę i podaj hasło tej skrzynki. Przełączasz się między skrzynkami w tym samym menu, klikając wybraną skrzynkę.
Dodatkowe skrzynki żyją tylko do wylogowania (lub wygaśnięcia sesji), potem dodajesz je znowu. Stopka i nazwa nadawcy każdej skrzynki
zapamiętują się na stałe, bo są przypisane do adresu.

W lewym dolnym rogu, pod folderami, jest pasek „Wykorzystano X z Y” (zajętość skrzynki, jak w Gmailu). Pokazuje się tylko wtedy, gdy serwer poczty Hostido podaje limit. Jeśli go nie widzisz, serwer po prostu nie udostępnia tej informacji.

## 5. Stopka (podpis)

Ikona koła zębatego (ustawienia skrzynki) → **Podpis (stopka)**. Możesz pogrubić tekst, dodać link i **logo** (PNG/JPG do 300 KB).
Logo jest wysyłane jako obrazek osadzony w mailu, więc wyświetla się też u odbiorców w Gmailu i Outlooku. Każda skrzynka ma własną stopkę, zapamiętaną na stałe.

## 6. Podpowiedzi adresów

Podczas pisania wiadomości (pola Do, DW, UDW) jmail podpowiada adresy: najpierw tych, do kogo pisałeś (z folderu „Wysłane”, razem z DW),
potem tych, którzy pisali do Ciebie (z „Odebrane”). Pomija Twój własny adres i adresy typu `no-reply`. Wystarczy wpisać fragment nazwy lub adresu,
wybrać strzałkami i Enterem (albo kliknięciem) i od razu pisać kolejnego odbiorcę.

Lista powstaje na bieżąco z ostatnich ok. 300 wiadomości w każdym z tych folderów, prosto z serwera poczty. jmail **nie zapisuje** jej
nigdzie (ani w bazie, ani w plikach), więc nie ma książki adresowej do wykradzenia ani do synchronizowania.

## 6a. Wygoda codzienna

- **Cofnij wysyłanie.** Po kliknięciu „Wyślij” wiadomość czeka kilka sekund (domyślnie 8) w Twojej przeglądarce i widzisz pasek „Cofnij”.
  Czas zmienisz w ustawieniach skrzynki (5 do 30 sekund albo wyłączone). W trakcie odliczania nie zamykaj karty: przeglądarka o to zapyta.
- **Przypomnienie o załączniku.** Jeśli w treści piszesz o załączniku („w załączeniu”, „załączam”, „attached”), a niczego nie dołączyłeś, jmail zapyta przed wysłaniem.
- **Wątki (konwersacje).** Lista pokazuje jeden wiersz na rozmowę z licznikiem wiadomości; po otwarciu widzisz ostatnią wiadomość rozwiniętą, a starsze zwinięte
  (kliknij, aby rozwinąć). Wątki powstają z nagłówków maili (a gdy ich brakuje, z tematu z „Re:”) i są liczone na bieżąco z ostatnich 1000 wiadomości folderu,
  starsze wyświetlają się zwykłą listą. Nic nie jest zapisywane. Wyłączysz je w ustawieniach skrzynki.
- **Aliasy nadawcy.** Ustawienia skrzynki → „Dodatkowe adresy nadawcy”. Dodaj np. `kontakt@twojadomena.pl` z własną nazwą i podpisem.
  W oknie pisania wybierasz go w polu „Od”, a odpowiedź na wiadomość wysłaną na alias sama wychodzi z tego aliasu. Alias musi być z domeny Twojego konta
  i musi istnieć na serwerze poczty (alias lub przekierowanie w DirectAdmin). Wiadomość zawsze idzie z Twojej zalogowanej skrzynki, zmienia się tylko nagłówek „Od”.
- **Szablony (szybkie odpowiedzi).** Ustawienia skrzynki → „Szablony”. W oknie pisania ikona kartki wstawia wybrany szablon (czysty tekst).
- **Podgląd załączników.** Kliknięcie obrazka lub pliku tekstowego otwiera podgląd bez pobierania (strzałki przechodzą między załącznikami, Esc zamyka).
  PDF-y i inne pliki są nadal pobierane, bo wyświetlanie ich w tej samej domenie osłabiałoby izolację.
- **Zajętość skrzynki.** W lewym dolnym rogu pasek „Wykorzystano X z Y”, o ile serwer poczty podaje limit.
- **Przełączanie skrzynek.** Awatar w prawym górnym rogu, jak w Gmailu.

## 7. Instalacja jako aplikacja (PWA)

- Komputer (Chrome/Edge): ikona instalacji w pasku adresu albo menu konta → „Zainstaluj aplikację”.
- Android: menu ⋮ → „Zainstaluj aplikację”.
- iPhone/iPad (Safari): Udostępnij → „Do ekranu początkowego”.

## 8. Ochrona logowania przed botami (Cloudflare Turnstile)

Turnstile to darmowa, niewidoczna dla ludzi alternatywa dla „captchy”. Na stronie logowania pojawia się mały widżet, a serwer jmail przed sprawdzeniem
hasła pyta Cloudflare, czy to człowiek. Boty bez zaliczonego wyzwania nie zużywają limitu prób hasła, więc nie zablokują Ci skrzynki.

1. W panelu Cloudflare: **Turnstile** → **Add widget**. Nazwa dowolna, **Hostname**: adres tej strony (np. `poczta.auraphoto.pl`), tryb **Managed**.
2. Skopiuj **Site Key** (publiczny) i **Secret Key** (tajny).
3. Wklej je w kroku 3 instalatora. Jeśli aplikacja jest już zainstalowana, otwórz `config.php` przez FTP i wpisz je w liniach
   `'turnstile_site_key' => '...',` i `'turnstile_secret' => '...',` (jeśli Twój config.php ich nie ma, dopisz te dwie linie przed `'session_hours'`).
   Po minucie (odświeżenie pamięci podręcznej PHP) widżet pojawi się przy logowaniu.
4. Wyłączenie: usuń oba klucze z `config.php`.

Gdy Cloudflare jest chwilowo nieosiągalny dla Twojego hostingu, logowanie jest odrzucane z odpowiednim komunikatem (to celowe: lepiej nie wpuścić niż wpuścić bota).
Secret Key leży w `config.php` na serwerze (plik PHP, niedostępny z internetu) i nigdy nie trafia do przeglądarki.

## Ochrona przed phishingiem (także mailami pisanymi przez AI)

Maile pisane przez AI nie mają błędów językowych, więc jmail nie ocenia stylu, tylko sygnały techniczne. Nad podejrzaną wiadomością pokazuje
czerwony lub żółty baner z konkretnym powodem:

- serwer nie potwierdził nadawcy (SPF/DKIM/DMARC), w tym **ktoś podszywa się pod Twoją domenę** (oszustwo „na prezesa”),
- domena **łudząco podobna do Twojej** (literówka, `0` zamiast `o`, inna końcówka) albo zapisana znakami innego alfabetu,
- nazwa nadawcy udająca inny adres, „odpowiedz do” na obcy adres,
- **link, którego tekst pokazuje inny adres** niż ten, do którego prowadzi; linki na adres IP i z dziwnymi znakami.
  Kliknięcie takiego linku nie otwiera strony od razu, tylko pokazuje, dokąd naprawdę prowadzi,
- **niebezpieczne załączniki** rozpoznawane po zawartości, nie tylko po nazwie: SVG z kodem (także podpisane jako „.txt”), strony HTML,
  programy, podwójne rozszerzenia (`faktura.pdf.exe`), ukryte rozszerzenia (znak odwracający tekst). Pobranie wymaga potwierdzenia,
- **kody QR** na obrazkach (pokazuje, dokąd prowadzą),
- prośby o **przelew lub zmianę numeru konta** od kogoś, do kogo wcześniej nie pisałeś.

Zwykłe maile (np. od znajomych, newslettery z poprawną weryfikacją) nie dostają ostrzeżeń. jmail nie ma wbudowanego asystenta AI,
więc ukryte w mailach polecenia dla AI (prompt injection) nie mają tu na co zadziałać.

## Języki interfejsu

Język wybierasz na stronie logowania (lista na dole karty) albo w menu awatara → **„Język”**. Do wyboru: polski, angielski, niemiecki, hiszpański,
francuski i ukraiński. Przy pierwszej wizycie jmail bierze język z przeglądarki (nieobsługiwany język: angielski), a wybór zapamiętuje w tej przeglądarce.
Tłumaczone są też komunikaty serwera i ostrzeżenia antyphishingowe. Instalator (`install.php`) wybiera język po nagłówku przeglądarki albo parametrze
`?lang=` (np. `install.php?lang=en`); bez nagłówka pokazuje polski.

## Tryb wulgarny

Menu konta → **„Tryb wulgarny”** (tylko przy języku polskim). Zmienia napisy interfejsu (np. „Przeszukaj tę skurwolską pocztę”, „Utwórz jebany mail”, „Wyślij tę kurwę”,
nazwy folderów). Ostrzeżenia bezpieczeństwa zostają czytelne. Ustawienie jest zapamiętywane w danej przeglądarce.

## Kopie zapasowe i aktualizacje

To opcjonalne: same maile są na serwerze poczty, a w jmail są tylko stopki, nazwy nadawcy i ustawienia 2FA. Żadnych haseł skrzynek ani kontaktów.
Jeśli chcesz mieć kopię, pobierz przez FTP katalog **`data/`**, plik **`app/key.php`** i **`config.php`**.
`app/key.php` to klucz, którym zaszyfrowane są sekrety 2FA. Bez niego trzeba ponownie włączyć 2FA.

Aktualizacja: wgraj nowe pliki na stare, ale **nie nadpisuj** `config.php` i nie usuwaj `data/` ani `app/key.php`. Nie wgrywaj ponownie `install.php`.
Gdyby kiedyś zniknął katalog `data/`, po prostu zaloguj się ponownie: stracisz tylko stopki i ustawienia 2FA.

Aktualizacja ze starszej wersji (z kontami jmail i hasłem administratora): po wgraniu nowych plików stare konta jmail, ich hasła i 2FA przestają
istnieć, logujesz się już skrzynką. Stopki, nazwy nadawcy i ustawienie zapisu wysłanych są przenoszone według adresu skrzynki.

## Bezpieczeństwo (co jest zrobione)

- jmail łączy się **wyłącznie z serwerem z `config.php`** i tylko z **domenami z Twojego konta hostingowego**;
  login do poczty to zawsze adres skrzynki (nie da się wysyłać jako ktoś inny). Zasady są sprawdzane przy każdym użyciu skrzynki,
- **brak własnych kont i haseł jmail**: nie ma czego włamać się „do aplikacji”. Hasło skrzynki jest sprawdzane na serwerze poczty,
- hasła skrzynek nie leżą w bazie ani w plikach: istnieją tylko w zaszyfrowanej (AES-256-GCM) sesji, a klucz jest tylko w ciasteczku.
  Kradzież bazy lub plików z FTP nie daje dostępu do poczty,
- instalator wymaga dowodu dostępu do serwera (plik wgrany przez FTP, inny dla każdej przeglądarki) i sam się usuwa,
- opcjonalne logowanie dwuetapowe TOTP dla skrzynki (także przy dodawaniu jej jako dodatkowej), z ochroną przed ponownym użyciem kodu,
- blokada na 15 minut po 8 nieudanych próbach (adres, IP): logowania, kodu 2FA i dodawania skrzynek (jmail nie posłuży do zgadywania haseł). Ten sam
  limit liczy się też na adres, więc ktoś znający Twój adres może na 15 minut zablokować nowe logowania. Zalogowane urządzenia działają dalej,
- sesje w ciasteczku `__Host-` (HttpOnly, Secure, SameSite=Strict), w bazie tylko skrót tokenu; „Wyloguj ze wszystkich urządzeń” kończy wszystkie sesje skrzynki,
- ochrona CSRF, ścisła polityka CSP, HSTS, blokada osadzania w ramkach, brak CORS,
- treść maili czyszczona (HTMLPurifier) i wyświetlana w odizolowanej ramce bez skryptów; obrazy zewnętrzne (piksele śledzące) ukryte do kliknięcia,
- bezwzględny limit życia sesji: 7 dni (`session_max_days` w `config.php`) mimo ciągłego użycia, a przy bezczynności wygasa po 12 godzinach,
- nagłówki `Cross-Origin-Resource-Policy`, `Cross-Origin-Opener-Policy`, HSTS, `nosniff`; ślady błędów PHP w logach serwera nie zawierają haseł (`zend.exception_ignore_args`),
- aliasy nadawcy ograniczone do domen Twojego konta, a nagłówki wiadomości są czyszczone z wstrzyknięć,
- katalogi `app/` i `data/` zablokowane dla przeglądarki, baza o losowej nazwie, instalator sam sprawdza, czy dane nie są publiczne.

## Gdy coś nie działa

- **Folder (np. Wysłane) się nie ładuje**: panel pokaże teraz komunikat „Nie można otworzyć folderu: ... (serwer poczty: ...)” z dokładną odpowiedzią serwera. Prześlij mi ten tekst, wtedy dopasuję apkę do nazw folderów Hostido.
- **Błąd „Cannot read properties of undefined” na stronie logowania po aktualizacji**: przeglądarka albo Cloudflare podsunęły stary plik `app.js`.
  Nowa wersja dodaje numer wersji do adresów plików, więc to się nie powtórzy. Jednorazowo: odśwież stronę z pominięciem cache (Ctrl+Shift+R),
  a w Cloudflare: Caching → Configuration → **Purge Everything**.

- **„Wymagane połączenie HTTPS”**: włącz SSL dla domeny w DirectAdmin. Za Cloudflare w trybie „Flexible” przełącz na „Full” albo ustaw `trust_proxy_https => true`.
- **Instalator nie wykrył domen**: wpisz je ręcznie w kroku 2 (oddzielone przecinkami).
- **„Nie udało się zapisać config.php automatycznie”**: otwórz `config.php`, wpisz w linii `'mail_server' => '',` nazwę serwera, wgraj plik i uruchom instalator ponownie.
- **„Nie mogę bezpiecznie połączyć się z serwerem”**: wpisz nazwę `hostXXXXXX.hostido.net.pl`, a nie `mail.twojadomena.pl` (certyfikat jest wystawiony na nazwę serwera).
- **Błąd certyfikatu przy logowaniu**: w `config.php` ustaw `mail_server` na `hostXXXXXX.hostido.net.pl`, a nie `mail.twojadomena.pl`.
- **Czerwony punkt „Katalog danych niedostępny z internetu” w instalatorze**: przenieś katalog `data` poza `public_html` (np. `domains/twojadomena.pl/jmail-data`) i wpisz pełną ścieżkę w `data_dir`.
- **„Nie mogę zapisać pliku klucza”**: nadaj katalogom `app` i `data` prawo zapisu (FileZilla: prawy klik → Uprawnienia pliku → 755).
- **Za duży załącznik**: limit to 25 MB (plik `.user.ini`); hosting może mieć niższy limit, zmienisz go w ustawieniach PHP w DirectAdmin.

## Czego (jeszcze) nie ma

Wersji roboczych zapisywanych na serwerze, wysyłania o zaplanowanej godzinie, powiadomień push i autoodpowiedzi na urlop (wszystkie wymagałyby, żeby serwer działał w Twoim imieniu
bez Ciebie, czyli trzymał hasło skrzynki, a tego świadomie nie robimy; autoodpowiedź ustawisz w DirectAdmin) oraz własnej, edytowalnej książki adresowej
(podpowiedzi adresów są liczone z poczty, patrz punkt 6). Podgląd PDF też pominięto z powodów bezpieczeństwa.

## Licencja

jmail jest wolnym oprogramowaniem na licencji **MIT** (plik `LICENSE`): możesz go używać, kopiować, zmieniać i rozpowszechniać, także komercyjnie.
Warunek: w każdej kopii, forku i wersji pochodnej musi zostać informacja o prawach autorskich, z oznaczeniem pierwotnego twórcy:
**Jarek Hirsch (hirsch.lt)**. Biblioteki w `app/vendor/` mają własne licencje (PHPMailer i HTML Purifier: LGPL 2.1, biblioteka QR: MIT/Apache), opisane w `THIRD-PARTY.txt`.
