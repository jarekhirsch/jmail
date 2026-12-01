# jmail

[English](README.md) | [Polski](README.pl.md) | [Deutsch](README.de.md) | **Español** | [Français](README.fr.md) | [Українська](README.uk.md)

**Una interfaz segura y sencilla al estilo Gmail para tu propio correo.** Un webmail y PWA en PHP que subes por FTP a un alojamiento compartido normal
y en el que inicias sesión con la dirección de correo y la contraseña de tu buzón. Sin cuentas propias, sin administrador, sin base de datos de contraseñas.

![Licencia MIT](https://img.shields.io/badge/licencia-MIT-green) ![PHP 8.1+](https://img.shields.io/badge/PHP-8.1%2B-777bb4) ![Pruebas](https://img.shields.io/badge/pruebas-127%20API%20%2B%2010%20i18n%20%2B%20UI-brightgreen) ![PWA](https://img.shields.io/badge/PWA-s%C3%AD-5a0fc8) ![Idiomas](https://img.shields.io/badge/idiomas-PL%20EN%20DE%20ES%20FR%20UK-blue)

<p align="center"><img src="docs/screenshots/lista.png" alt="Lista de mensajes en jmail" width="900"></p>

## Por qué jmail

Pensado para el correo de tu propio dominio (por ejemplo en Hostido con DirectAdmin), donde no hay SSH ni Docker y el webmail estándar
suele ser torpe o poco seguro. jmail habla con tu servidor de correo por IMAP y SMTP y no guarda nada salvo unos pocos ajustes.

- **Inicio de sesión como en un cliente de correo:** dirección más contraseña del buzón. La contraseña vive solo en una sesión cifrada (AES-256-GCM) y la clave está en la cookie del navegador.
  Robar la base de datos o los archivos del FTP no da acceso a tu correo.
- **Instalación desde el navegador:** subes los archivos, abres la página e introduces el nombre del servidor de correo. El instalador se borra solo.
- **Una interfaz al estilo Gmail:** carpetas, estrellas, atajos de teclado, búsqueda, diseño adaptable e instalación como aplicación (PWA).
- **Seis idiomas de interfaz:** polaco, inglés, alemán, español, francés y ucraniano, elegidos automáticamente según el navegador y cambiables en cualquier momento.

## Funciones

| Correo | Comodidad | Seguridad |
|---|---|---|
| Varios buzones en una sesión, cambio desde el menú del avatar como en Gmail | **Deshacer el envío** (5 a 30 s) | Protección contra phishing: SPF/DKIM/DMARC, suplantación de tu dominio, dominios casi idénticos, enlaces falsos |
| **Conversaciones (hilos)** construidas a partir de las cabeceras | Aviso si olvidas un adjunto | Cuerpo del mensaje en un marco aislado, sin scripts, imágenes externas ocultas hasta que hagas clic |
| Alias de remitente con firma propia | Plantillas (respuestas rápidas) | Adjuntos peligrosos reconocidos por su contenido (SVG, HTML, dobles extensiones) |
| Sugerencias de direcciones desde Enviados y Recibidos, sin guardar contactos | Vista previa de imágenes y texto sin descargar | Verificación en dos pasos (TOTP), protección CSRF, bloqueos por intentos fallidos |
| Firma con formato y logotipo | Barra de ocupación del buzón | Cloudflare Turnstile al iniciar sesión (opcional) |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/watek.png" alt="Vista de conversación"><br><sub>Una conversación con mensajes plegables</sub></td>
<td width="50%"><img src="docs/screenshots/phishing.png" alt="Aviso de phishing"><br><sub>Aviso sobre un enlace sospechoso</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/konta.png" alt="Cambio de buzón"><br><sub>Cambio de buzón en el menú del avatar</sub></td>
<td><img src="docs/screenshots/ustawienia.png" alt="Alias y plantillas"><br><sub>Alias de remitente y plantillas en los ajustes</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/lang-de.png" alt="Interfaz en alemán"><br><sub>Interfaz en alemán</sub></td>
<td><img src="docs/screenshots/lang-uk.png" alt="Interfaz en ucraniano"><br><sub>Interfaz en ucraniano con el selector de idioma</sub></td>
</tr>
</table>

## Idiomas

La interfaz, los mensajes del servidor (errores, límites) y los avisos antiphishing están disponibles en **polaco, inglés, alemán, español, francés y ucraniano**.
En la primera visita el idioma se toma del navegador. Puedes cambiarlo en la página de inicio de sesión y en el menú del avatar, y la elección se recuerda en el navegador.
El instalador de un solo uso (`install.php`) habla los mismos seis idiomas (`install.php?lang=es` y así sucesivamente).

No se traducen a propósito el "modo vulgar" opcional (solo en polaco) ni el texto de los propios correos.

**Añadir un idioma** supone una columna en [`jmail/i18n-data.js`](jmail/i18n-data.js) y una línea en la lista `LANGS` de [`jmail/i18n.js`](jmail/i18n.js).
La prueba `tests/i18n.test.mjs` comprueba que no falte nada (cada texto del código, cada mensaje del servidor, cada marcador).

## Inicio rápido

1. En el panel del alojamiento activa HTTPS (Let's Encrypt) y PHP 8.1+ (extensiones `pdo_sqlite`, `mbstring`, `openssl`, `iconv`, `dom`).
2. Sube por FTP el contenido de la carpeta [`jmail/`](jmail) al directorio del sitio (incluidos los archivos ocultos `.htaccess` y `.user.ini`).
3. Abre el sitio. El instalador te pedirá crear un archivo vacío que demuestra que tienes acceso al servidor y luego el nombre del servidor de correo
   (por ejemplo `host123456.hostido.net.pl`).
4. Inicia sesión con la dirección y la contraseña de tu buzón.

Guía completa con solución de problemas: [`docs/INSTALL.md`](docs/INSTALL.md) (en inglés; en polaco: [`docs/INSTALL.pl.md`](docs/INSTALL.pl.md)).
Para actualizar una instalación existente, sube los archivos nuevos sobre los antiguos sin sobrescribir `config.php`, `data/` ni `app/key.php`.

## Seguridad

La aplicación está diseñada para reducir al mínimo lo que puede salir mal:

- solo se conecta al servidor de correo de `config.php` y solo para los dominios de tu cuenta de alojamiento, verificando el certificado TLS,
- las contraseñas nunca van a la base de datos ni a archivos, las sesiones tienen una duración máxima absoluta (7 días) y caducan tras 12 horas de inactividad,
- una cookie `__Host-` (HttpOnly, Secure, SameSite=Strict), protección CSRF, CSP estricta, HSTS, COOP/CORP, sin CORS,
- el cuerpo de los mensajes lo limpia HTML Purifier y se muestra en un marco sin scripts y sin recursos externos,
- bloqueo de 15 minutos tras 8 intentos fallidos de inicio de sesión (por dirección y por IP) y Cloudflare Turnstile opcional,
- las trazas de errores de PHP en los registros no contienen contraseñas (`zend.exception_ignore_args`).

Si encuentras una vulnerabilidad, comunícala en privado (pestaña *Security* de este repositorio) en lugar de abrir una incidencia pública.
Detalles: [`SECURITY.md`](SECURITY.md).

## Limitaciones deliberadas

jmail no envía mensajes a una hora programada, no envía notificaciones push y no configura respuestas automáticas de vacaciones, porque todo eso
exigiría que el servidor actuara en tu nombre mientras estás ausente, es decir, que guardara la contraseña de tu buzón. Eso contradice el principio central del proyecto.
Tampoco hay vista previa de PDF (por razones de aislamiento). La respuesta automática se configura en el panel de correo de tu alojamiento.

## Tecnología

PHP 8.1+ (sin framework), SQLite (solo ajustes y sesiones), un cliente IMAP propio, PHPMailer, HTML Purifier y un frontend en JavaScript puro sin bibliotecas
y sin paso de compilación. Las dependencias de PHP van incluidas en `jmail/app/vendor` porque el entorno de destino solo tiene FTP.

## Pruebas

127 pruebas de API (seguridad, aislamiento de sesiones, instalador, phishing, una prueba ofensiva, traducciones del instalador), 10 pruebas de traducciones
y una prueba en un navegador real (Playwright) que también cambia entre los seis idiomas.
Cómo ejecutarlas: [`tests/README.md`](tests/README.md).

## Licencia

[MIT](LICENSE). Puedes usar, copiar, modificar y distribuir jmail, también con fines comerciales, siempre que conserves el aviso de derechos de autor
y reconozcas al autor original: **Jarek Hirsch ([hirsch.lt](https://hirsch.lt))**. Las bibliotecas de `jmail/app/vendor` tienen sus propias licencias, descritas en
[`jmail/THIRD-PARTY.txt`](jmail/THIRD-PARTY.txt).
