# Testy jmail

Nie wgrywaj tego katalogu na serwer. Testy wymagają maszyny testowej (Ubuntu 24.04) z:

- testowym serwerem poczty: `sudo ./setup-mailserver.sh` (Dovecot + Postfix, skrzynki `alice@test.local` i `bob@test.local`),
- Apache + PHP 8.1+ z HTTPS dla `jmail.test.local` (certyfikat z testowego CA w `/etc/testca`),
- Node.js 22+: `npm install`.

Z katalogu `tests/` (aplikacja leży w `../jmail`):

```sh
SRC=../jmail NODE_EXTRA_CA_CERTS=/etc/testca/ca.crt npm test        # 127 testów API: bezpieczeństwo, phishing, funkcje, instalator
NO_MAILCFG=1 ./deploy.sh poczta && python3 seed-skrzynek.py && npm run test:ui   # test w prawdziwej przeglądarce (Playwright)
SRC=../jmail npm run test:i18n                                      # 10 testów tłumaczeń (bez serwera)
```

Co jest sprawdzane: logowanie i sesje, CSRF i nagłówki, wiele skrzynek w sesji, izolacja sesji, 2FA, instalator, Turnstile, blokady
prób logowania, wątki, aliasy i szablony, filtrowanie złośliwego HTML, phishing, test ofensywny (około 500 wrogich zapytań na wszystkie endpointy)
tłumaczenia (kompletność słownika dla 6 języków, zgodność z kodem, komunikaty serwera, silnik, instalator w kilku językach)
oraz pełny przepływ w interfejsie (wysyłanie z cofnięciem, wątki, podgląd załączników, PWA, widok mobilny, przełączanie języków).
