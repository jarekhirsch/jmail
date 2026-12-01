# jmail

[English](README.md) | [Polski](README.pl.md) | **Deutsch** | [Español](README.es.md) | [Français](README.fr.md) | [Українська](README.uk.md)

**Eine sichere, einfache Oberfläche im Gmail-Stil für deine eigene E-Mail.** Ein Webmail und eine PWA in PHP, die du per FTP auf ganz normalen Shared Hosting lädst
und in der du dich mit E-Mail-Adresse und Passwort deines Postfachs anmeldest. Keine eigenen Konten, kein Admin, keine Passwortdatenbank.

![MIT-Lizenz](https://img.shields.io/badge/Lizenz-MIT-green) ![PHP 8.1+](https://img.shields.io/badge/PHP-8.1%2B-777bb4) ![Tests](https://img.shields.io/badge/Tests-127%20API%20%2B%2010%20i18n%20%2B%20UI-brightgreen) ![PWA](https://img.shields.io/badge/PWA-ja-5a0fc8) ![Sprachen](https://img.shields.io/badge/Sprachen-PL%20EN%20DE%20ES%20FR%20UK-blue)

<p align="center"><img src="docs/screenshots/lista.png" alt="Nachrichtenliste in jmail" width="900"></p>

## Warum jmail

Gemacht für E-Mail auf der eigenen Domain (zum Beispiel bei Hostido über DirectAdmin), wo es weder SSH noch Docker gibt und das mitgelieferte Webmail
oft umständlich oder wenig sicher ist. jmail spricht mit deinem Mailserver über IMAP und SMTP und speichert nur ein paar kleine Einstellungen.

- **Anmeldung wie im Mailprogramm:** Adresse plus Postfach-Passwort. Das Passwort lebt nur in einer verschlüsselten Sitzung (AES-256-GCM), der Schlüssel liegt im Browser-Cookie.
  Wer die Datenbank oder die Dateien vom FTP stiehlt, bekommt keinen Zugriff auf deine Mails.
- **Installation im Browser:** Dateien hochladen, Seite öffnen, den Namen des Mailservers eintragen. Der Installer löscht sich selbst.
- **Eine Oberfläche wie bei Gmail:** Ordner, Sterne, Tastenkürzel, Suche, responsives Layout und Installation als App (PWA).
- **Sechs Oberflächensprachen:** Polnisch, Englisch, Deutsch, Spanisch, Französisch und Ukrainisch, automatisch nach dem Browser gewählt und jederzeit umschaltbar.

## Funktionen

| Post | Komfort | Sicherheit |
|---|---|---|
| Mehrere Postfächer in einer Sitzung, Wechsel im Avatar-Menü wie bei Gmail | **Senden rückgängig machen** (5 bis 30 s) | Phishing-Schutz: SPF/DKIM/DMARC, Vortäuschen deiner Domain, täuschend ähnliche Domains, gefälschte Links |
| **Unterhaltungen (Threads)** aus den Mail-Headern | Erinnerung, wenn du einen Anhang vergisst | Nachrichtentext in isoliertem Frame, ohne Skripte, externe Bilder bis zum Klick ausgeblendet |
| Absender-Aliasse mit eigener Signatur | Vorlagen (Schnellantworten) | Gefährliche Anhänge werden am Inhalt erkannt (SVG, HTML, doppelte Endungen) |
| Adressvorschläge aus Gesendet und Posteingang, ohne gespeicherte Kontakte | Vorschau von Bildern und Text ohne Download | Zwei-Faktor-Anmeldung (TOTP), CSRF-Schutz, Sperren bei Fehlversuchen |
| Signatur mit Formatierung und Logo | Anzeige der Postfachbelegung | Cloudflare Turnstile bei der Anmeldung (optional) |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/watek.png" alt="Unterhaltungsansicht"><br><sub>Eine Unterhaltung mit auf- und zuklappbaren Nachrichten</sub></td>
<td width="50%"><img src="docs/screenshots/phishing.png" alt="Phishing-Warnung"><br><sub>Warnung vor einem verdächtigen Link</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/konta.png" alt="Postfachwechsel"><br><sub>Postfachwechsel im Avatar-Menü</sub></td>
<td><img src="docs/screenshots/ustawienia.png" alt="Aliasse und Vorlagen"><br><sub>Absender-Aliasse und Vorlagen in den Einstellungen</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/lang-de.png" alt="Deutsche Oberfläche"><br><sub>Deutsche Oberfläche</sub></td>
<td><img src="docs/screenshots/lang-uk.png" alt="Ukrainische Oberfläche"><br><sub>Ukrainische Oberfläche mit der Sprachauswahl</sub></td>
</tr>
</table>

## Sprachen

Oberfläche, Servermeldungen (Fehler, Limits) und Phishing-Warnungen gibt es auf **Polnisch, Englisch, Deutsch, Spanisch, Französisch und Ukrainisch**.
Beim ersten Besuch wird die Sprache aus dem Browser übernommen. Du kannst sie auf der Anmeldeseite und im Avatar-Menü ändern, die Wahl wird im Browser gespeichert.
Der einmalige Installer (`install.php`) spricht dieselben sechs Sprachen (`install.php?lang=de` und so weiter).

Bewusst nicht übersetzt: der optionale „Vulgärmodus“ (nur Polnisch) und der Text der Mails selbst.

**Eine Sprache hinzufügen** heißt: eine Spalte in [`jmail/i18n-data.js`](jmail/i18n-data.js) und eine Zeile in der Liste `LANGS` in [`jmail/i18n.js`](jmail/i18n.js).
Der Test `tests/i18n.test.mjs` prüft, dass nichts fehlt (jeder Text im Code, jede Servermeldung, jeder Platzhalter).

## Schnellstart

1. Im Hosting-Panel HTTPS (Let's Encrypt) und PHP 8.1+ aktivieren (Erweiterungen `pdo_sqlite`, `mbstring`, `openssl`, `iconv`, `dom`).
2. Den Inhalt des Ordners [`jmail/`](jmail) per FTP in das Verzeichnis der Website hochladen (auch die versteckten Dateien `.htaccess` und `.user.ini`).
3. Die Seite öffnen. Der Installer bittet dich, eine leere Datei anzulegen, die den Zugriff auf den Server belegt, und danach um den Namen des Mailservers
   (zum Beispiel `host123456.hostido.net.pl`).
4. Mit Adresse und Passwort deines Postfachs anmelden.

Ausführliche Anleitung mit Fehlerbehebung: [`docs/INSTALL.md`](docs/INSTALL.md) (auf Englisch; auf Polnisch: [`docs/INSTALL.pl.md`](docs/INSTALL.pl.md)).
Zum Aktualisieren lädst du die neuen Dateien über die alten, ohne `config.php`, `data/` und `app/key.php` zu überschreiben.

## Sicherheit

Die Anwendung ist so gebaut, dass möglichst wenig schiefgehen kann:

- Verbindungen nur zum Mailserver aus `config.php` und nur für die Domains deines Hosting-Kontos, mit Prüfung des TLS-Zertifikats,
- Passwörter nie in der Datenbank oder in Dateien, Sitzungen mit absoluter Höchstdauer (7 Tage) und Ablauf nach 12 Stunden Inaktivität,
- ein `__Host-`-Cookie (HttpOnly, Secure, SameSite=Strict), CSRF-Schutz, strenge CSP, HSTS, COOP/CORP, kein CORS,
- Nachrichtentexte werden von HTML Purifier bereinigt und in einem Frame ohne Skripte und ohne externe Ressourcen angezeigt,
- 15 Minuten Sperre nach 8 fehlgeschlagenen Anmeldungen (pro Adresse und IP) und optional Cloudflare Turnstile,
- PHP-Fehlerspuren in Logs enthalten keine Passwörter (`zend.exception_ignore_args`).

Wenn du eine Sicherheitslücke findest, melde sie bitte privat (Reiter *Security* dieses Repositorys) statt ein öffentliches Issue zu eröffnen.
Details: [`SECURITY.md`](SECURITY.md).

## Bewusste Einschränkungen

jmail versendet keine Nachrichten zu einer geplanten Uhrzeit, schickt keine Push-Benachrichtigungen und richtet keine Abwesenheitsnotizen ein, denn all das
würde verlangen, dass der Server in deiner Abwesenheit in deinem Namen handelt, also dein Postfach-Passwort speichert. Das widerspricht dem Grundprinzip des Projekts.
Eine PDF-Vorschau gibt es ebenfalls nicht (aus Isolationsgründen). Die Abwesenheitsnotiz richtest du im Mail-Panel deines Hosters ein.

## Technik

PHP 8.1+ (ohne Framework), SQLite (nur Einstellungen und Sitzungen), ein eigener IMAP-Client, PHPMailer, HTML Purifier und ein Frontend in reinem JavaScript ohne Bibliotheken
und ohne Build-Schritt. Die PHP-Abhängigkeiten liegen in `jmail/app/vendor`, weil die Zielumgebung nur FTP bietet.

## Tests

127 API-Tests (Sicherheit, Sitzungsisolation, Installer, Phishing, ein Offensivtest, Übersetzungen des Installers), 10 Übersetzungstests
und ein Test in einem echten Browser (Playwright), der auch zwischen allen sechs Sprachen umschaltet.
So führst du sie aus: [`tests/README.md`](tests/README.md).

## Lizenz

[MIT](LICENSE). Du darfst jmail nutzen, kopieren, ändern und weitergeben, auch kommerziell, sofern du den Urheberrechtshinweis beibehältst
und den ursprünglichen Autor nennst: **Jarek Hirsch ([hirsch.lt](https://hirsch.lt))**. Die Bibliotheken in `jmail/app/vendor` haben eigene Lizenzen, beschrieben in
[`jmail/THIRD-PARTY.txt`](jmail/THIRD-PARTY.txt).
