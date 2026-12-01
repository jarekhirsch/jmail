# jmail

**English** | [Polski](README.pl.md) | [Deutsch](README.de.md) | [Español](README.es.md) | [Français](README.fr.md) | [Українська](README.uk.md)

**A secure, simple Gmail-style front end for your own mail.** A PHP webmail and PWA that you upload over FTP to ordinary shared hosting
and sign in to with the email address and password of your mailbox. No accounts of its own, no admin, no database of passwords.

![MIT licence](https://img.shields.io/badge/licence-MIT-green) ![PHP 8.1+](https://img.shields.io/badge/PHP-8.1%2B-777bb4) ![Tests](https://img.shields.io/badge/tests-127%20API%20%2B%2010%20i18n%20%2B%20UI-brightgreen) ![PWA](https://img.shields.io/badge/PWA-yes-5a0fc8) ![Languages](https://img.shields.io/badge/languages-PL%20EN%20DE%20ES%20FR%20UK-blue)

<p align="center"><img src="docs/screenshots/lista.png" alt="Message list in jmail" width="900"></p>

## Why jmail

Built for mail on your own domain (for example on Hostido through DirectAdmin), where there is no SSH or Docker and the stock webmail
is often clumsy or not very secure. jmail talks to your mail server over IMAP and SMTP and stores nothing but a few small settings.

- **Sign-in like in a mail client:** address plus mailbox password. The password lives only in an encrypted session (AES-256-GCM) and the key is in the browser cookie.
  Stealing the database or the files from FTP does not give access to your mail.
- **Browser-based installation:** you upload the files, open the page and enter the mail server name. The installer deletes itself.
- **A Gmail-like interface:** folders, stars, keyboard shortcuts, search, a responsive layout and installation as an app (PWA).
- **Six interface languages:** Polish, English, German, Spanish, French and Ukrainian, picked automatically from the browser and switchable at any time.

## Features

| Mail | Convenience | Security |
|---|---|---|
| Several mailboxes in one session, switched from the avatar menu like in Gmail | **Undo send** (5 to 30 s) | Phishing protection: SPF/DKIM/DMARC, impersonation of your domain, look-alike domains, fake links |
| **Conversations (threads)** built from mail headers | Reminder when you forget an attachment | Message bodies in an isolated frame, no scripts, remote images hidden until you click |
| Sender aliases with their own signature | Templates (canned replies) | Dangerous attachments recognised by content (SVG, HTML, double extensions) |
| Address suggestions from Sent and Inbox, no contacts stored | Preview of images and text without downloading | Two-step sign-in (TOTP), CSRF protection, sign-in lockouts |
| Signature with formatting and a logo | Mailbox usage bar | Cloudflare Turnstile at sign-in (optional) |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/watek.png" alt="Conversation view"><br><sub>A conversation with collapsible messages</sub></td>
<td width="50%"><img src="docs/screenshots/phishing.png" alt="Phishing warning"><br><sub>A warning about a suspicious link</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/konta.png" alt="Mailbox switcher"><br><sub>Switching mailboxes in the avatar menu</sub></td>
<td><img src="docs/screenshots/ustawienia.png" alt="Aliases and templates"><br><sub>Sender aliases and templates in the settings</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/lang-de.png" alt="German interface"><br><sub>German interface</sub></td>
<td><img src="docs/screenshots/lang-uk.png" alt="Ukrainian interface"><br><sub>Ukrainian interface with the language picker</sub></td>
</tr>
</table>

## Languages

The interface, the server messages (errors, limits) and the phishing warnings are available in **Polish, English, German, Spanish, French and Ukrainian**.
The language is taken from the browser on the first visit. You can change it on the sign-in page and in the avatar menu, and the choice is remembered in the browser.
The one-time installer (`install.php`) speaks the same six languages (`install.php?lang=de` and so on).

Not translated on purpose: the optional "vulgar mode" (Polish only), and the text of the mails themselves.

**Adding a language** takes one column in [`jmail/i18n-data.js`](jmail/i18n-data.js) and one line in the `LANGS` list in [`jmail/i18n.js`](jmail/i18n.js).
The test `tests/i18n.test.mjs` checks that nothing is missing (every text used in the code, every server message, every placeholder).

## Quick start

1. In the hosting panel enable HTTPS (Let's Encrypt) and PHP 8.1+ (extensions `pdo_sqlite`, `mbstring`, `openssl`, `iconv`, `dom`).
2. Upload the contents of the [`jmail/`](jmail) folder over FTP to the site directory (including the hidden files `.htaccess` and `.user.ini`).
3. Open the site. The installer asks you to create an empty file that proves you have access to the server, and then for the mail server name
   (for example `host123456.hostido.net.pl`).
4. Sign in with the address and password of your mailbox.

Full guide with troubleshooting: [`docs/INSTALL.md`](docs/INSTALL.md) (Polish: [`docs/INSTALL.pl.md`](docs/INSTALL.pl.md)).
To update an existing installation, upload the new files over the old ones without overwriting `config.php`, `data/` and `app/key.php`.

## Security

The application is designed to minimise what can go wrong:

- it only connects to the mail server from `config.php` and only for the domains of your hosting account, with TLS certificate verification,
- passwords are never stored in the database or in files, sessions have an absolute lifetime (7 days) and expire after 12 hours of inactivity,
- a `__Host-` cookie (HttpOnly, Secure, SameSite=Strict), CSRF protection, a strict CSP, HSTS, COOP/CORP, no CORS,
- message bodies are cleaned by HTML Purifier and shown in a frame without scripts and without external resources,
- a 15-minute lockout after 8 failed sign-in attempts (per address and per IP) and optional Cloudflare Turnstile,
- PHP error traces in logs contain no passwords (`zend.exception_ignore_args`).

If you find a vulnerability, report it privately (the *Security* tab of this repository) instead of opening a public issue.
Details: [`SECURITY.md`](SECURITY.md).

## Deliberate limitations

jmail does not send messages at a scheduled time, does not send push notifications and does not set vacation auto-replies, because all of these
would require the server to act on your behalf while you are away, which means holding your mailbox password. That contradicts the main principle of the project.
There is no PDF preview either (for isolation reasons). Set the auto-reply in your hosting mail panel.

## Technology

PHP 8.1+ (no framework), SQLite (only settings and sessions), a custom IMAP client, PHPMailer, HTML Purifier, and a frontend in plain JavaScript with no libraries
and no build step. The PHP dependencies are bundled in `jmail/app/vendor` because the target environment has FTP only.

## Tests

127 API tests (security, session isolation, the installer, phishing, an offensive test, translations of the installer), 10 translation tests
and a test in a real browser (Playwright) that also switches between all six languages.
How to run them: [`tests/README.md`](tests/README.md).

## Licence

[MIT](LICENSE). You may use, copy, modify and distribute jmail, commercially too, provided that you keep the copyright notice
and credit the original author: **Jarek Hirsch ([hirsch.lt](https://hirsch.lt))**. The libraries in `jmail/app/vendor` have their own licences, described in
[`jmail/THIRD-PARTY.txt`](jmail/THIRD-PARTY.txt).
