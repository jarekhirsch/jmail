# jmail

[English](README.md) | [Polski](README.pl.md) | [Deutsch](README.de.md) | [Español](README.es.md) | **Français** | [Українська](README.uk.md)

**Une interface sûre et simple, façon Gmail, pour votre propre messagerie.** Un webmail et une PWA en PHP que vous téléversez par FTP sur un hébergement mutualisé ordinaire
et auxquels vous vous connectez avec l'adresse e-mail et le mot de passe de votre boîte. Pas de comptes propres, pas d'administrateur, pas de base de mots de passe.

![Licence MIT](https://img.shields.io/badge/licence-MIT-green) ![PHP 8.1+](https://img.shields.io/badge/PHP-8.1%2B-777bb4) ![Tests](https://img.shields.io/badge/tests-127%20API%20%2B%2010%20i18n%20%2B%20UI-brightgreen) ![PWA](https://img.shields.io/badge/PWA-oui-5a0fc8) ![Langues](https://img.shields.io/badge/langues-PL%20EN%20DE%20ES%20FR%20UK-blue)

<p align="center"><img src="docs/screenshots/lista.png" alt="Liste des messages dans jmail" width="900"></p>

## Pourquoi jmail

Conçu pour la messagerie de votre propre domaine (par exemple chez Hostido avec DirectAdmin), où il n'y a ni SSH ni Docker et où le webmail fourni
est souvent lourd ou peu sûr. jmail dialogue avec votre serveur de messagerie en IMAP et SMTP et ne conserve que quelques petits réglages.

- **Connexion comme dans un client de messagerie :** adresse plus mot de passe de la boîte. Le mot de passe ne vit que dans une session chiffrée (AES-256-GCM) et la clé se trouve dans le cookie du navigateur.
  Voler la base de données ou les fichiers du FTP ne donne pas accès à votre courrier.
- **Installation dans le navigateur :** vous téléversez les fichiers, ouvrez la page et saisissez le nom du serveur de messagerie. L'installateur se supprime lui-même.
- **Une interface façon Gmail :** dossiers, étoiles, raccourcis clavier, recherche, mise en page adaptative et installation comme application (PWA).
- **Six langues d'interface :** polonais, anglais, allemand, espagnol, français et ukrainien, choisies automatiquement d'après le navigateur et modifiables à tout moment.

## Fonctionnalités

| Courrier | Confort | Sécurité |
|---|---|---|
| Plusieurs boîtes dans une même session, bascule depuis le menu de l'avatar comme dans Gmail | **Annuler l'envoi** (5 à 30 s) | Protection contre le phishing : SPF/DKIM/DMARC, usurpation de votre domaine, domaines quasi identiques, faux liens |
| **Conversations (fils)** construites à partir des en-têtes | Rappel si vous oubliez une pièce jointe | Corps du message dans un cadre isolé, sans scripts, images externes masquées jusqu'au clic |
| Alias d'expéditeur avec signature propre | Modèles (réponses rapides) | Pièces jointes dangereuses reconnues par leur contenu (SVG, HTML, doubles extensions) |
| Suggestions d'adresses depuis Envoyés et Réception, sans contacts enregistrés | Aperçu des images et du texte sans téléchargement | Connexion en deux étapes (TOTP), protection CSRF, verrouillage après échecs de connexion |
| Signature avec mise en forme et logo | Jauge d'occupation de la boîte | Cloudflare Turnstile à la connexion (facultatif) |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/watek.png" alt="Vue d'une conversation"><br><sub>Une conversation avec messages repliables</sub></td>
<td width="50%"><img src="docs/screenshots/phishing.png" alt="Avertissement de phishing"><br><sub>Avertissement sur un lien suspect</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/konta.png" alt="Changement de boîte"><br><sub>Changement de boîte dans le menu de l'avatar</sub></td>
<td><img src="docs/screenshots/ustawienia.png" alt="Alias et modèles"><br><sub>Alias d'expéditeur et modèles dans les paramètres</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/lang-de.png" alt="Interface en allemand"><br><sub>Interface en allemand</sub></td>
<td><img src="docs/screenshots/lang-uk.png" alt="Interface en ukrainien"><br><sub>Interface en ukrainien avec le sélecteur de langue</sub></td>
</tr>
</table>

## Langues

L'interface, les messages du serveur (erreurs, limites) et les avertissements anti-phishing existent en **polonais, anglais, allemand, espagnol, français et ukrainien**.
À la première visite, la langue est reprise du navigateur. Vous pouvez la changer sur la page de connexion et dans le menu de l'avatar, et le choix est mémorisé dans le navigateur.
L'installateur à usage unique (`install.php`) parle les mêmes six langues (`install.php?lang=fr`, etc.).

Ne sont volontairement pas traduits : le « mode vulgaire » facultatif (en polonais uniquement) et le texte des e-mails eux-mêmes.

**Ajouter une langue** demande une colonne dans [`jmail/i18n-data.js`](jmail/i18n-data.js) et une ligne dans la liste `LANGS` de [`jmail/i18n.js`](jmail/i18n.js).
Le test `tests/i18n.test.mjs` vérifie que rien ne manque (chaque texte du code, chaque message du serveur, chaque marqueur).

## Démarrage rapide

1. Dans le panneau de l'hébergeur, activez HTTPS (Let's Encrypt) et PHP 8.1+ (extensions `pdo_sqlite`, `mbstring`, `openssl`, `iconv`, `dom`).
2. Téléversez par FTP le contenu du dossier [`jmail/`](jmail) dans le répertoire du site (y compris les fichiers cachés `.htaccess` et `.user.ini`).
3. Ouvrez le site. L'installateur vous demande de créer un fichier vide prouvant que vous avez accès au serveur, puis le nom du serveur de messagerie
   (par exemple `host123456.hostido.net.pl`).
4. Connectez-vous avec l'adresse et le mot de passe de votre boîte.

Guide complet avec dépannage : [`docs/INSTALL.md`](docs/INSTALL.md) (en anglais ; en polonais : [`docs/INSTALL.pl.md`](docs/INSTALL.pl.md)).
Pour mettre à jour une installation existante, téléversez les nouveaux fichiers par-dessus les anciens sans écraser `config.php`, `data/` ni `app/key.php`.

## Sécurité

L'application est conçue pour réduire au minimum ce qui peut mal tourner :

- elle ne se connecte qu'au serveur de messagerie de `config.php` et uniquement pour les domaines de votre compte d'hébergement, avec vérification du certificat TLS,
- les mots de passe ne sont jamais stockés dans la base ni dans des fichiers, les sessions ont une durée de vie absolue (7 jours) et expirent après 12 heures d'inactivité,
- un cookie `__Host-` (HttpOnly, Secure, SameSite=Strict), une protection CSRF, une CSP stricte, HSTS, COOP/CORP, pas de CORS,
- le corps des messages est nettoyé par HTML Purifier et affiché dans un cadre sans scripts ni ressources externes,
- un verrouillage de 15 minutes après 8 échecs de connexion (par adresse et par IP) et Cloudflare Turnstile en option,
- les traces d'erreurs PHP dans les journaux ne contiennent pas de mots de passe (`zend.exception_ignore_args`).

Si vous trouvez une faille, signalez-la en privé (onglet *Security* de ce dépôt) plutôt que d'ouvrir un ticket public.
Détails : [`SECURITY.md`](SECURITY.md).

## Limites volontaires

jmail n'envoie pas de messages à une heure programmée, n'envoie pas de notifications push et ne configure pas de réponses automatiques d'absence, car tout cela
exigerait que le serveur agisse en votre nom pendant votre absence, donc qu'il conserve le mot de passe de votre boîte. Cela contredit le principe central du projet.
Il n'y a pas non plus d'aperçu PDF (pour des raisons d'isolation). Configurez la réponse automatique dans le panneau de messagerie de votre hébergeur.

## Technologie

PHP 8.1+ (sans framework), SQLite (réglages et sessions uniquement), un client IMAP maison, PHPMailer, HTML Purifier et un frontend en JavaScript pur sans bibliothèques
et sans étape de compilation. Les dépendances PHP sont fournies dans `jmail/app/vendor`, car l'environnement cible n'offre que le FTP.

## Tests

127 tests d'API (sécurité, isolation des sessions, installateur, phishing, un test offensif, traductions de l'installateur), 10 tests de traduction
et un test dans un vrai navigateur (Playwright) qui bascule aussi entre les six langues.
Comment les lancer : [`tests/README.md`](tests/README.md).

## Licence

[MIT](LICENSE). Vous pouvez utiliser, copier, modifier et distribuer jmail, y compris à des fins commerciales, à condition de conserver la mention de droits d'auteur
et de citer l'auteur d'origine : **Jarek Hirsch ([hirsch.lt](https://hirsch.lt))**. Les bibliothèques de `jmail/app/vendor` ont leurs propres licences, décrites dans
[`jmail/THIRD-PARTY.txt`](jmail/THIRD-PARTY.txt).
