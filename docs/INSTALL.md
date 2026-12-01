# jmail: installation on shared hosting (over FTP)

[English](INSTALL.md) | **[Polski](INSTALL.pl.md)**

jmail is a Gmail-style webmail for the mailboxes of your own domains. It runs on ordinary PHP hosting: you upload the files over FTP
and do everything else (installation, sign-in, two-step sign-in, signatures) in the browser. You need no SSH and no Node.js.
The guide uses Hostido with DirectAdmin as the example, but any PHP 8.1+ hosting with an IMAP/SMTP mail server works the same way.

**How you sign in:** with the email address and password of your mailbox, exactly like in an ordinary mail client. jmail has no accounts of its own,
no administrator and no application password. It is only a secure front end for your mail.

In the repository:

- `jmail/` **is what you upload to the server** (the contents of this folder),
- `docs/INSTALL.md`: this file (Polish: `docs/INSTALL.pl.md`),
- `tests/`: automated tests (do not upload them to the server).

## 1. Preparation in the hosting panel (DirectAdmin)

1. **Application address.** The simplest is a subdomain, for example `mail.yourdomain.com`, or a subfolder of your site, for example `yourdomain.com/mail/`.
2. **SSL certificate.** Enable the free Let's Encrypt certificate for that domain or subdomain. Without HTTPS jmail will not let you sign in.
3. **PHP version.** PHP 8.2 or 8.3 with the extensions `pdo_sqlite`, `mbstring`, `openssl`, `iconv`, `dom` (usually enabled by default; `gd` helps to detect QR codes in mails). The installer checks everything.
4. **Mail server name.** On the DirectAdmin dashboard find the external FTP/mail/SSH/MySQL host field (on Hostido it is labelled
   "Host FTP/Poczta/SSH/MySQL (z zewnątrz)"), for example `host123456.hostido.net.pl`. You will enter it in the installer.

You do not need to edit any files before uploading them.

## 2. Upload the files over FTP

1. In FileZilla connect with the **"Require explicit FTP over TLS"** encryption (the FTP details are in DirectAdmin). Avoid plain, unencrypted FTP.
2. Go to the target directory, for example `domains/yourdomain.com/public_html/mail/` (or the subdomain directory).
3. Upload **the whole contents** of the `jmail/` folder, including the hidden files `.htaccess` and `.user.ini`
   (FileZilla sends them normally; in the macOS Finder they are invisible but they are in the folder) and the file `install.php`.

## 3. Installation in the browser (the installer deletes itself)

1. Open `https://mail.yourdomain.com/` (or `https://yourdomain.com/mail/`). You are redirected to the installer page.
   The installer picks its language from your browser; you can switch it with the links at the bottom of the card (or `install.php?lang=en`).
2. The checklist at the top should be green (PHP, extensions, HTTPS, write access to the data folder, data not reachable from the internet).
3. **Step 1: confirm that this is your server.** The installer shows a file name, for example `jmail-3f9a...c1.txt`.
   Create an **empty file** with that name over FTP (FileZilla: right-click in the server pane, "Create new file")
   or in the DirectAdmin File Manager, in the same directory as `install.php`. Do not close the installer page.
   This way nobody but you (nobody without FTP access) can run the installation or take over the application.
4. **Step 2: mail server and domains.** Enter the server name from DirectAdmin (for example `host123456.hostido.net.pl`). Leave the domains field empty:
   the installer shows the domains it detected on your account. If it detected none, enter the domains by hand, separated by commas.
   The installer checks that the hosting can connect to that server securely (with certificate verification) and only then writes the settings to `config.php`.
5. **Step 3 (optional): bot protection.** Paste the Cloudflare Turnstile keys (how to get them: section 8 below) or leave the fields empty.
6. Click **Install**. You do not create any account or password.
7. On success you see "Done", and `install.php` and the proof file **disappear from the server on their own**.
   If the server does not allow deleting them, the installer tells you: delete `install.php` manually over FTP (it is already disabled).
8. Sign in with the address and password of your mailbox. Optionally turn on **two-step sign-in** for this mailbox: the menu with the letter in a circle
   (top right) → **"Two-step sign-in and sessions"** → scan the QR code with an app (Google Authenticator, Aegis, 1Password, Bitwarden).

The installer has no password to guess. Without the ability to write files on the server it cannot be finished, and uploading `install.php` again
after the installation does nothing (it disables and deletes itself immediately).

## 4. Signing in and extra mailboxes

On the sign-in page enter the full address (for example `jan@yourdomain.com`) and the password of that mailbox. jmail checks them on the mail server.
The password is not stored in the database: it is kept only in an encrypted session, and the key exists only in your browser cookie.

To add another mailbox, click your avatar in the top right corner (like in Gmail) and choose "Add another mailbox", type the first part of the address, pick the domain and give the
password of that mailbox. You switch between mailboxes in the same menu by clicking the one you want.
Extra mailboxes live only until you sign out (or the session expires), then you add them again. The signature and sender name of each mailbox
are remembered permanently because they are tied to the address.

In the bottom left corner, under the folders, there is a "X of Y used" bar (mailbox usage, like in Gmail). It appears only if the mail server reports a quota. If you do not see it, the server simply does not provide that information.

## 5. Signature

Cog icon (mailbox settings) → **Signature**. You can make text bold, add a link and a **logo** (PNG/JPG up to 300 KB).
The logo is sent as an image embedded in the mail, so it also shows up for recipients in Gmail and Outlook. Each mailbox has its own signature, remembered permanently.

## 6. Address suggestions

While you write a message (To, CC, BCC fields) jmail suggests addresses: first those you wrote to (from the Sent folder, including CC),
then those who wrote to you (from the Inbox). It skips your own address and `no-reply` type addresses. Type a part of a name or address,
pick with the arrow keys and Enter (or a click) and carry on with the next recipient.

The list is built on the fly from the last 300 or so messages in each of these folders, straight from the mail server. jmail **does not store** it
anywhere (neither in the database nor in files), so there is no address book to steal or to synchronise.

## 6a. Everyday comfort

- **Undo send.** After you click "Send" the message waits a few seconds (8 by default) in your browser and you see an "Undo" bar.
  You can change the delay in the mailbox settings (5 to 30 seconds, or off). Do not close the tab during the countdown: the browser will ask.
- **Attachment reminder.** If the text mentions an attachment ("attached", "enclosed", "załączam" and the equivalents in the other interface languages) and you attached nothing, jmail asks before sending.
- **Conversations (threads).** The list shows one row per conversation with a message counter; when you open it the latest message is expanded and the older ones are collapsed
  (click to expand). Conversations are built from mail headers (and from the subject with "Re:" when they are missing) and computed on the fly from the last 1000 messages of the folder,
  older ones appear as a plain list. Nothing is stored. You can turn them off in the mailbox settings.
- **Sender aliases.** Mailbox settings → "Additional sender addresses". Add for example `contact@yourdomain.com` with its own name and signature.
  In the compose window you choose it in the "From" field, and a reply to a message sent to the alias goes out from that alias automatically. The alias must belong to a domain of your account
  and must exist on the mail server (an alias or a forwarder in DirectAdmin). The message always goes from your signed-in mailbox, only the "From" header changes.
- **Templates (canned replies).** Mailbox settings → "Templates". In the compose window the sheet icon inserts the chosen template (plain text).
- **Attachment preview.** Clicking an image or a text file opens a preview without downloading (arrows move between attachments, Esc closes).
  PDFs and other files are still downloaded, because showing them on the same domain would weaken isolation.
- **Mailbox usage.** The "X of Y used" bar in the bottom left corner, if the mail server reports a quota.
- **Switching mailboxes.** The avatar in the top right corner, like in Gmail.

## 6b. Interface language

You pick the language on the sign-in page (the list at the bottom of the card) or in the avatar menu → **"Language"**. Available: Polish, English, German, Spanish,
French and Ukrainian. On the first visit jmail takes the language from the browser (an unsupported language falls back to English) and remembers your choice in that browser.
Server messages and phishing warnings are translated too. The installer (`install.php`) picks the language from the browser header or from the `?lang=` parameter
(for example `install.php?lang=en`); with no header it shows Polish. The "vulgar mode" exists only in Polish.

## 7. Installing as an app (PWA)

- Desktop (Chrome/Edge): the install icon in the address bar or the account menu → "Install the app".
- Android: menu ⋮ → "Install app".
- iPhone/iPad (Safari): Share → "Add to Home Screen".

## 8. Bot protection at sign-in (Cloudflare Turnstile)

Turnstile is a free alternative to captchas that is invisible to people. A small widget appears on the sign-in page, and before checking the
password the jmail server asks Cloudflare whether this is a human. Bots without a passed challenge do not use up the password attempt limit, so they cannot lock you out of your mailbox.

1. In the Cloudflare dashboard: **Turnstile** → **Add widget**. Any name, **Hostname**: the address of this site (for example `mail.yourdomain.com`), mode **Managed**.
2. Copy the **Site Key** (public) and the **Secret Key** (private).
3. Paste them in step 3 of the installer. If the application is already installed, open `config.php` over FTP and put them into the lines
   `'turnstile_site_key' => '...',` and `'turnstile_secret' => '...',` (if your config.php lacks them, add these two lines before `'session_hours'`).
   After a minute (PHP cache refresh) the widget appears at sign-in.
4. To turn it off, remove both keys from `config.php`.

When Cloudflare is temporarily unreachable from your hosting, sign-in is rejected with a clear message (this is deliberate: better to refuse than to let a bot in).
The Secret Key sits in `config.php` on the server (a PHP file, not reachable from the internet) and never reaches the browser.

## Phishing protection (also against AI-written mails)

Mails written by AI have no language mistakes, so jmail does not judge style, only technical signals. Above a suspicious message it shows
a red or yellow banner with the concrete reason:

- the server could not verify the sender (SPF/DKIM/DMARC), including **someone impersonating your domain** ("CEO fraud"),
- a domain that **looks deceptively like yours** (a typo, `0` instead of `o`, a different ending) or is written with characters of another alphabet,
- a sender name pretending to be another address, a "reply to" pointing to a foreign address,
- a **link whose text shows a different address** than the one it leads to; links to an IP address and with strange characters.
  Clicking such a link does not open the page at once, it shows where it really leads,
- **dangerous attachments** recognised by content, not only by name: SVG with code (even when named ".txt"), HTML pages,
  programs, double extensions (`invoice.pdf.exe`), hidden extensions (a text-reversing character). Downloading needs confirmation,
- **QR codes** in images (it shows where they lead),
- requests for a **transfer or a change of account number** from someone you have not written to before.

Ordinary mails (from friends, newsletters with correct verification) get no warnings. jmail has no built-in AI assistant,
so instructions hidden in mails for an AI (prompt injection) have nothing to act on here. The keyword rules (money, urgency, requests to sign in) cover Polish and English texts best.

## Vulgar mode

Account menu → **"Vulgar mode"** (Polish interface only). It changes the interface texts to a deliberately rude Polish (folder names, buttons). Security warnings stay readable.
The setting is remembered in that browser.

## Backups and updates

This is optional: the mails themselves are on the mail server, and jmail only holds signatures, sender names and 2FA settings. No mailbox passwords and no contacts.
If you want a copy, download the **`data/`** directory, the **`app/key.php`** file and **`config.php`** over FTP.
`app/key.php` is the key that encrypts the 2FA secrets. Without it you have to turn 2FA on again.

Update: upload the new files over the old ones, but **do not overwrite** `config.php` and do not delete `data/` or `app/key.php`. Do not upload `install.php` again.
If the `data/` directory ever disappears, simply sign in again: you only lose signatures and 2FA settings.

Updating from an older version (with jmail accounts and an administrator password): after uploading the new files the old jmail accounts, their passwords and 2FA cease to
exist and you sign in with a mailbox. Signatures, sender names and the save-sent setting are carried over by mailbox address.

## Security (what has been done)

- jmail connects **only to the server from `config.php`** and only for **the domains of your hosting account**;
  the mail login is always the mailbox address (you cannot send as someone else). The rules are checked on every use of a mailbox,
- **no jmail accounts or passwords of its own**: there is no "application" to break into. The mailbox password is checked on the mail server,
- mailbox passwords are in neither the database nor files: they exist only in an encrypted (AES-256-GCM) session, and the key is only in the cookie.
  Stealing the database or the files from FTP does not give access to your mail,
- the installer requires proof of access to the server (a file uploaded over FTP, different for every browser) and deletes itself,
- optional TOTP two-step sign-in for a mailbox (also when adding it as an extra one), protected against code reuse,
- a 15-minute lockout after 8 failed attempts (address, IP): sign-in, 2FA code and adding mailboxes (jmail cannot be used to guess passwords). The same
  limit is counted per address, so someone who knows your address can block new sign-ins for 15 minutes. Devices that are already signed in keep working,
- sessions in a `__Host-` cookie (HttpOnly, Secure, SameSite=Strict), only a token hash in the database; "Sign out everywhere" ends all sessions of the mailbox,
- CSRF protection, a strict CSP, HSTS, framing blocked, no CORS,
- message bodies cleaned (HTMLPurifier) and shown in an isolated frame without scripts; external images (tracking pixels) hidden until you click,
- an absolute session lifetime of 7 days (`session_max_days` in `config.php`) despite continuous use, and 12 hours of inactivity,
- the headers `Cross-Origin-Resource-Policy`, `Cross-Origin-Opener-Policy`, HSTS, `nosniff`; PHP error traces in server logs contain no passwords (`zend.exception_ignore_args`),
- sender aliases limited to the domains of your account, and message headers are cleaned of injections,
- the `app/` and `data/` directories blocked for the browser, a database with a random name, and the installer checks itself that the data is not public.

## When something does not work

- **A folder (for example Sent) does not load**: the panel now shows the message "Cannot open folder: ... (mail server: ...)" with the exact server reply. Open an issue with that text so the app can be adapted to your folder names.
- **"Cannot read properties of undefined" on the sign-in page after an update**: the browser or Cloudflare served an old `app.js`.
  The new version adds a version number to the file addresses, so it will not happen again. Once: hard-refresh the page (Ctrl+Shift+R),
  and in Cloudflare: Caching → Configuration → **Purge Everything**.
- **"An HTTPS connection is required"**: enable SSL for the domain in DirectAdmin. Behind Cloudflare in "Flexible" mode switch to "Full" or set `trust_proxy_https => true`.
- **The installer did not detect the domains**: enter them by hand in step 2 (comma-separated).
- **"Could not write config.php automatically"**: open `config.php`, put the server name in the line `'mail_server' => '',`, upload the file and run the installer again.
- **"Cannot securely connect to the server"**: enter the name `hostXXXXXX.hostido.net.pl`, not `mail.yourdomain.com` (the certificate is issued for the server name).
- **A certificate error at sign-in**: in `config.php` set `mail_server` to `hostXXXXXX.hostido.net.pl`, not `mail.yourdomain.com`.
- **The red item "Data folder not reachable from the internet" in the installer**: move the `data` directory outside `public_html` (for example `domains/yourdomain.com/jmail-data`) and put the full path in `data_dir`.
- **"Cannot write the key file"**: give the `app` and `data` directories write permission (FileZilla: right-click → File permissions → 755).
- **Attachment too large**: the limit is 25 MB (the `.user.ini` file); the hosting may have a lower limit, which you change in the PHP settings in DirectAdmin.

## What is not there (yet)

Drafts saved on the server, sending at a scheduled time, push notifications and vacation auto-replies (all would require the server to act on your behalf
without you, which means holding your mailbox password, and we deliberately do not do that; set the auto-reply in DirectAdmin), and your own editable address book
(address suggestions are computed from the mail, see section 6). PDF preview is also left out for security reasons.

## Licence

jmail is free software under the **MIT** licence (the `LICENSE` file): you may use, copy, modify and distribute it, commercially too.
The condition: every copy, fork and derivative must keep the copyright notice crediting the original author:
**Jarek Hirsch (hirsch.lt)**. The libraries in `app/vendor/` have their own licences (PHPMailer and HTML Purifier: LGPL 2.1, the QR library: MIT/Apache), described in `THIRD-PARTY.txt`.
