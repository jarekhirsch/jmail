// Test interfejsu w prawdziwej przeglądarce (Playwright + Chromium).
// Wymaga działającej instancji jmail (JMAIL_URL, domyślnie http://127.0.0.1:3000) z użytkownikiem i serwerem testowym poczty.
//   JMAIL_USER / JMAIL_PASS, T_A_USER / T_A_PASS, T_B_USER / T_B_PASS, T_MAIL_HOST
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL = (process.env.JMAIL_URL || 'https://jmail.test.local/poczta').replace(/\/$/, '');
const HOST = process.env.T_MAIL_HOST || 'mail.test.local';
const A = { user: process.env.T_A_USER || 'alice@test.local', pass: process.env.T_A_PASS || 'alice-pass-123' };
const B = { user: process.env.T_B_USER || 'bob@test.local', pass: process.env.T_B_PASS || 'bob-pass-456' };
const OUT = process.env.SHOTS || (import.meta.dirname + '/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pl-PL', ignoreHTTPSErrors: false });
// domyślnie wysyłanie bez opóźnienia (żeby testy były szybkie); krok „cofnij wysyłanie” włącza je jawnie
await ctx.addInitScript(() => { try { if (localStorage.getItem('jmail.undo') === null) localStorage.setItem('jmail.undo', '0'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('dialog', d => { problems.push('DIALOG (XSS?): ' + d.message()); d.dismiss(); });
page.on('pageerror', e => problems.push('JS error: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/Content Security Policy|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
const bodyFrame = async (p = page) => {
  for (let i = 0; i < 100; i++) { const f = p.frames().find(x => /(\/|%2F)body/.test(x.url())); if (f) { await f.waitForLoadState(); return f; } await p.waitForTimeout(100); }
  throw new Error('brak ramki z treścią');
};
const step = async (name, fn) => {
  process.stdout.write(`• ${name} ... `);
  try { await fn(); } catch (e) { await page.screenshot({ path: `${OUT}/BLAD.png` }).catch(() => {}); console.log('BŁĄD'); console.error(e.message); await browser.close(); process.exit(1); }
  console.log('ok');
};

// przełączanie skrzynek jak w Gmailu: menu pod awatarem w prawym górnym rogu
async function switchTo(email) {
  if ((await page.getAttribute('#userBtn', 'title')).startsWith(email)) return;   // już na tej skrzynce
  await page.click('#userBtn');
  await page.waitForSelector('.acc-menu');
  if (!switchTo.shot) { switchTo.shot = 1; await page.screenshot({ path: `${OUT}/11-menu-konta.png` }); }
  await page.click(`.acc-menu .acc-row[title="${email}"]`);
  await page.waitForFunction(u => document.querySelector('#userBtn')?.title.startsWith(u), email, { timeout: 10000 });
}

await step('instalator w przeglądarce (samousuwający się install.php)', async () => {
  const dest = process.env.JMAIL_DEST || '/var/www/html/poczta';
  await page.goto(URL + '/');
  await page.waitForURL(/install\.php$/);            // niezainstalowana aplikacja prowadzi do instalatora
  await page.waitForSelector('#installChecks li');
  const bad = await page.$$eval('#installChecks li.bad', e => e.map(x => x.textContent));
  assert.deepEqual(bad, []);
  const name = (await page.textContent('#proofName')).trim();
  assert.match(name, /^jmail-[0-9a-f]{20}\.txt$/);
  assert.match(await page.textContent('#proofStatus'), /Nie widzę/);
  await page.screenshot({ path: `${OUT}/0-instalacja.png`, fullPage: true });
  const fillForm = async () => {
    assert.equal(await page.$('[name=password], [name=username]'), null, 'instalator nie prosi o żadne konto ani hasło');
    await page.fill('[name=mail_server]', HOST);
    await page.fill('[name=domains]', 'test.local');
  };
  await fillForm();
  await page.click('button[type=submit]');            // bez pliku potwierdzającego (bez dostępu FTP)
  await page.waitForSelector('#installError:has-text("Nie widzę pliku")');
  assert.ok(fs.existsSync(dest + '/install.php'));
  fs.writeFileSync(`${dest}/${name}`, '');            // "wgranie przez FTP" pliku potwierdzającego
  await page.goto(URL + '/install.php');             // ponowne wejście (GET), nazwa pliku ta sama dla tej przeglądarki
  assert.equal((await page.textContent('#proofName')).trim(), name);
  assert.match(await page.textContent('#proofStatus'), /Plik znaleziony/);
  await fillForm();
  await page.click('button[type=submit]');
  await page.waitForSelector('h1:has-text("Gotowe")');
  assert.ok(!fs.existsSync(dest + '/install.php'), 'instalator sam się usunął');
  assert.ok(!fs.existsSync(`${dest}/${name}`), 'plik potwierdzający usunięty');
  await page.screenshot({ path: `${OUT}/0-instalacja-gotowe.png` });
  await page.click('a:has-text("Zaloguj się")');
  await page.waitForSelector('#loginView:not(.hidden)');
});

await step('logowanie', async () => {
  await page.goto(URL + '/');
  await page.fill('#loginForm [name=email]', A.user);
  await page.fill('#loginForm [name=password]', 'złe hasło');
  await page.click('#loginForm button');
  await page.waitForSelector('#loginError:has-text("Błędny")');
  await page.fill('#loginForm [name=password]', A.pass);
  await page.click('#loginForm button');
  await page.waitForSelector('#appView:not(.hidden)');
  await page.waitForFunction(u => document.querySelector('#userBtn')?.title.startsWith(u), A.user, { timeout: 10000 }); // awatar pokazuje zalogowaną skrzynkę
  assert.equal(await page.$('#accountList, #addAccountBtn'), null); // pod folderami nie ma już sekcji „Skrzynki”
});

await step('dodanie drugiej skrzynki (zły i poprawny kod hasła)', async () => {
  await page.click('#userBtn');
  await page.click('.acc-menu button:has-text("Dodaj kolejną skrzynkę")');
  assert.ok(await page.isVisible('.modal .note:has-text("Serwer poczty")'));
  assert.deepEqual(await page.$$eval('.modal [name=domain] option', o => o.map(x => x.value)), ['test.local']);
  await page.fill('.modal [name=local]', B.user.split('@')[0]);
  await page.fill('.modal [name=password]', 'zle-haslo');
  await page.click('.modal [type=submit]');
  await page.waitForSelector('.modal .error:has-text("Błędny")');   // zły kod nie wylogowuje
  assert.ok(await page.isVisible('#appView:not(.hidden)'));
  await page.screenshot({ path: `${OUT}/9-dodaj-skrzynke.png` });
  await page.fill('.modal [name=password]', B.pass);
  await page.click('.modal [type=submit]');
  await page.waitForSelector('.modal', { state: 'detached', timeout: 15000 });
  await switchTo(A.user);
  await page.waitForSelector('.row');
});

await step('lista: foldery po polsku, wiersze, XSS w temacie jako tekst', async () => {
  const folders = await page.$$eval('#folderList a .name', els => els.map(e => e.textContent));
  for (const f of ['Odebrane', 'Wysłane', 'Kosz', 'Spam', 'Archiwum']) assert.ok(folders.includes(f), f);
  const rows = await page.$$('.row'); assert.ok(rows.length > 3);
  const subjects = await page.$$eval('.row .subj', els => els.map(e => e.textContent));
  const evil = subjects.find(s => s.includes('<script>'));
  if (evil) assert.equal(await page.$$eval('.list script, .list img:not(svg)', e => e.length), 0);
  await page.screenshot({ path: `${OUT}/1-lista.png` });
});

await step('czytanie złośliwej wiadomości (sandbox, brak dialogów, obrazy ukryte)', async () => {
  const evil = await page.$('.row:has-text("Faktura pilna")');
  if (evil) {
    await evil.click();
    await page.waitForSelector('.reader iframe');
    await page.waitForTimeout(800);
    const sb = await page.getAttribute('.reader iframe', 'sandbox');
    assert.ok(!sb.includes('allow-scripts'));
    assert.ok(await page.isVisible('.img-bar'));
    const frame = await bodyFrame();
    assert.equal(await frame.$$eval('script, iframe, form, object, embed', e => e.length), 0);
    await page.click('.img-bar button');
    await page.waitForTimeout(500);
    await page.click('button[title^="Wróć"]');
    await page.waitForSelector('.list');
  }
});

await step('phishing: baner ostrzeżenia, blokada podejrzanego linku, potwierdzenie przy SVG', async () => {
  await page.click('.row:has-text("Blokada konta")');
  await page.waitForSelector('.warn-box.danger');
  const txt = await page.textContent('.warn-box');
  assert.match(txt, /evil\.example/); assert.match(txt, /SVG/);
  const frame = await bodyFrame();
  await frame.click('a');
  await page.waitForSelector('.modal:has-text("Podejrzany link")');
  assert.match(await page.textContent('.modal code.dest'), /evil\.example/);
  assert.equal(page.url().includes('evil'), false);
  await page.screenshot({ path: `${OUT}/10-phishing.png` });
  await page.click('.modal button:has-text("Nie otwieraj")');
  await page.click('.att-card.risk-danger');
  await page.waitForSelector('.modal:has-text("może być niebezpieczny")');
  await page.click('.modal button:has-text("Anuluj")');
  await page.click('button[title^="Wróć"]');
  await page.waitForSelector('.list');
});

await step('stopka z formatowaniem i logo', async () => {
  await page.click('#settingsBtn');
  await page.waitForSelector('.modal .sig-editor');
  await page.fill('.modal [name=display_name]', 'Alicja Testowa');
  await page.click('.modal .sig-editor');
  await page.keyboard.press('Control+b'); await page.keyboard.type('Alicja Testowa'); await page.keyboard.press('Control+b');
  await page.keyboard.press('Enter'); await page.keyboard.type('Dział sprzedaży');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC', 'base64');
  await page.setInputFiles('.modal .sig-toolbar input[type=file]', { name: 'logo.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('.modal .sig-editor img');
  await page.screenshot({ path: `${OUT}/11-stopka.png` });
  await page.click('.modal [type=submit]');
  await page.waitForSelector('.modal', { state: 'detached', timeout: 15000 });
  await page.click('#composeBtn');
  await page.waitForSelector('.compose .sig b:has-text("Alicja Testowa")');
  assert.ok(await page.$('.compose .sig img'));
  await page.click('.compose button[title="Odrzuć wersję roboczą"]');
});

await step('tryb wulgarny: włącz i wyłącz', async () => {
  await page.click('#userBtn');
  await page.click('.menu button:has-text("Tryb wulgarny")');
  assert.equal(await page.getAttribute('#searchInput', 'placeholder'), 'Przeszukaj tę skurwolską pocztę');
  assert.match(await page.textContent('#composeBtn'), /Utwórz jebany mail/);
  await page.click('#composeBtn');
  assert.match(await page.textContent('.compose .send-btn'), /Wyślij tę kurwę/);
  await page.screenshot({ path: `${OUT}/12-tryb-wulgarny.png` });
  await page.click('.compose button[title="Odrzuć wersję roboczą"]');
  await page.click('#userBtn');
  await page.click('.menu button:has-text("Tryb wulgarny")');
  assert.equal(await page.getAttribute('#searchInput', 'placeholder'), 'Przeszukaj pocztę');
});

await step('czytanie zwykłej wiadomości i odpowiedź', async () => {
  await page.click('.row:has-text("Spotkanie w czwartek")');
  await page.waitForSelector('.reader h2:has-text("Spotkanie")');
  const frame = await bodyFrame();
  await frame.waitForSelector('text=czwartek');
  const h = await page.$eval('.reader iframe', f => f.getBoundingClientRect().height);
  assert.ok(h > 30, 'iframe ma automatyczną wysokość');
  await page.screenshot({ path: `${OUT}/2-wiadomosc.png` });
  await page.click('.reply-row button:has-text("Odpowiedz")');
  await page.waitForSelector('.compose');
  assert.match(await page.inputValue('.compose input[aria-label=Do]'), /bob@test\.local/);
  assert.match(await page.inputValue('.compose input[aria-label=Temat]'), /^Re: Spotkanie/);
  await page.keyboard.type('Pasuje, do zobaczenia!');
  await page.screenshot({ path: `${OUT}/3-odpowiedz.png` });
  await page.click('.compose .send-btn');
  await page.waitForSelector('#toast.show:has-text("wysłana")', { timeout: 15000 });
});

await step('nowa wiadomość z formatowaniem i załącznikiem', async () => {
  await page.keyboard.press('Escape');
  await page.click('#composeBtn');
  await page.fill('.compose input[aria-label=Do]', B.user);
  await page.fill('.compose input[aria-label=Temat]', 'Test UI z załącznikiem');
  await page.click('.compose .editor');
  await page.keyboard.press('Control+b'); await page.keyboard.type('Pogrubiony'); await page.keyboard.press('Control+b');
  await page.keyboard.type(' i zwykły tekst.');
  await page.setInputFiles('.compose input[type=file]', { name: 'notatka.txt', mimeType: 'text/plain', buffer: Buffer.from('Hej!') });
  await page.waitForSelector('.compose-atts:has-text("notatka.txt")');
  // wklejenie HTML musi trafić jako czysty tekst
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.setData('text/html', '<img src=x onerror="alert(1)">'); dt.setData('text/plain', 'wklejony tekst');
    document.querySelector('.compose .editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  assert.equal(await page.$$eval('.compose .editor img', e => e.filter(i => !i.closest('.sig')).length), 0, 'wklejony HTML nie może dodać obrazka');
  assert.equal(await page.$$eval('.compose .editor [onerror]', e => e.length), 0);
  await page.click('.compose .send-btn');
  await page.waitForSelector('#toast.show:has-text("wysłana")', { timeout: 15000 });
});

await step('cofnij wysyłanie i przypomnienie o załączniku', async () => {
  await page.waitForSelector('.compose', { state: 'detached' });
  await page.evaluate(() => localStorage.setItem('jmail.undo', '5'));
  await page.click('#composeBtn');
  await page.fill('.compose input[aria-label=Do]', B.user);
  await page.fill('.compose input[aria-label=Temat]', 'Test cofniecia UI');
  await page.click('.compose .editor');
  await page.keyboard.press('Control+Home');                                     // początek treści, nad stopką
  await page.keyboard.type('W załączeniu przesyłam plik.');
  await page.click('.compose .send-btn');
  await page.waitForSelector('.modal:has-text("Brak załącznika")');            // wspomniano o załączniku, a go nie ma
  await page.click('.modal button:has-text("Wróć do wiadomości")');
  assert.equal(await page.$('.modal'), null);
  assert.equal(await page.inputValue('.compose input[aria-label=Temat]'), 'Test cofniecia UI');
  await page.click('.compose .send-btn');
  await page.click('.modal button:has-text("Wyślij mimo to")');
  await page.waitForSelector('.undo-bar:has-text("Wysyłanie za")');
  assert.equal(await page.isVisible('.compose'), false, 'okno pisania znika na czas odliczania');
  await page.screenshot({ path: `${OUT}/12-cofnij-wysylanie.png` });
  await page.click('.undo-bar button');
  await page.waitForSelector('.compose', { state: 'visible' });
  assert.equal(await page.inputValue('.compose input[aria-label=Temat]'), 'Test cofniecia UI', 'po cofnięciu wiadomość wraca do edycji');
  assert.equal(await page.$('.undo-bar'), null);
  await page.waitForTimeout(6500);                                              // dłużej niż odliczanie: nic nie mogło wyjść
  assert.equal(await page.isVisible('#toast.show:has-text("wysłana")'), false, 'cofnięta wiadomość nie została wysłana');
  await page.click('.compose .send-btn');
  await page.click('.modal button:has-text("Wyślij mimo to")');
  await page.waitForSelector('.undo-bar');
  await page.waitForSelector('#toast.show:has-text("wysłana")', { timeout: 12000 });  // bez cofnięcia wiadomość wychodzi po odliczaniu
  assert.equal(await page.$('.undo-bar'), null);
  await page.evaluate(() => localStorage.setItem('jmail.undo', '0'));
});

await step('aliasy nadawcy, szablony i podgląd załącznika', async () => {
  await page.waitForSelector('.compose', { state: 'detached' });
  await page.click('#userBtn');
  await page.click('.acc-menu button:has-text("Ustawienia skrzynki")');
  await page.click('.modal button:has-text("+ Dodaj alias")');
  await page.fill('.modal [aria-label="Adres aliasu"]', 'zespol@test.local');
  await page.fill('.modal [aria-label="Nazwa nadawcy aliasu"]', 'Zespół UI');
  await page.fill('.modal [aria-label="Podpis aliasu"]', 'Pozdrawiam, Zespół UI');
  await page.click('.modal button:has-text("+ Dodaj szablon")');
  await page.fill('.modal [aria-label="Nazwa szablonu"]', 'Cennik');
  await page.fill('.modal [aria-label="Treść szablonu"]', 'Sesja od 500 zł.');
  await page.screenshot({ path: `${OUT}/15-ustawienia-aliasy.png` });
  await page.click('.modal [type=submit]');
  await page.waitForSelector('.modal', { state: 'detached' });
  // alias spoza domeny konta: serwer odrzuca i pokazuje błąd w oknie
  await page.click('#userBtn'); await page.click('.acc-menu button:has-text("Ustawienia skrzynki")');
  await page.click('.modal button:has-text("+ Dodaj alias")');
  await page.locator('.modal [aria-label="Adres aliasu"]').last().fill('ktos@example.com');
  await page.click('.modal [type=submit]');
  await page.waitForSelector('.modal .error:has-text("domeny")');
  await page.click('.modal button:has-text("Anuluj")');
  await page.click('#composeBtn');
  await page.waitForSelector('.compose select[aria-label=Od]');
  await page.selectOption('.compose select[aria-label=Od]', { value: '1|zespol@test.local' });
  assert.match(await page.textContent('.compose .editor .sig'), /Pozdrawiam, Zespół UI/);
  await page.fill('.compose input[aria-label=Do]', B.user);
  await page.fill('.compose input[aria-label=Temat]', 'Alias UI');
  await page.click('.compose .editor'); await page.keyboard.press('Control+Home');
  await page.click('.compose button[title^="Szablony"]');
  await page.click('.menu button:has-text("Cennik")');
  assert.match(await page.textContent('.compose .editor'), /Sesja od 500 zł\./);
  await page.click('.compose .send-btn');
  await page.waitForSelector('#toast.show:has-text("wysłana")', { timeout: 15000 });
});

await step('podpowiedzi adresów z poczty (Wysłane i Odebrane)', async () => {
  await page.waitForSelector('.compose', { state: 'detached' }); // poprzednie okno pisania zdążyło się zamknąć
  await page.click('#composeBtn');
  await page.click('.compose input[aria-label=Do]');
  await page.keyboard.type('bo');
  await page.waitForSelector('.compose .suggest:not(.hidden) .opt', { timeout: 5000 }).catch(async e => {
    throw new Error(`brak listy podpowiedzi; Do="${await page.inputValue('.compose input[aria-label=Do]')}", okna=${await page.$$eval('.compose', x => x.length)}, fokus=${await page.evaluate(() => document.activeElement?.outerHTML?.slice(0, 120))}`);
  });
  const first = await page.textContent('.compose .suggest .opt');
  assert.ok(first.includes(B.user), first);
  await page.screenshot({ path: `${OUT}/12-podpowiedzi.png` });
  await page.keyboard.press('Enter');
  const v = await page.inputValue('.compose input[aria-label=Do]');
  assert.ok(v.includes(`<${B.user}>`) || v.includes(B.user), v);
  assert.match(v, /, $/, 'po wybraniu można od razu wpisać kolejnego odbiorcę');
  await page.keyboard.type('zzzz-nie-ma');
  await page.waitForTimeout(300);
  assert.ok(await page.isHidden('.compose .suggest .opt'), 'brak dopasowania = brak listy');
  await page.click('.compose button[title="Odrzuć wersję roboczą"]');
});

await step('wiadomość dotarła do drugiej skrzynki (pogrubienie + załącznik)', async () => {
  await switchTo(B.user);
  await page.waitForTimeout(1500);
  await page.click('button[title="Odśwież"]');
  await page.click('.row:has-text("Test UI z załącznikiem")');
  const frame = await bodyFrame();
  await frame.waitForSelector('b:has-text("Pogrubiony"), strong:has-text("Pogrubiony")');
  assert.ok(await frame.$('text=wklejony tekst'));
  await page.waitForSelector('.att-card:has-text("notatka.txt")');
  // podgląd bez pobierania: plik tekstowy w oknie podglądu, Esc zamyka
  const before = page.url();
  await page.click('.att-card:has-text("notatka.txt")');
  await page.waitForSelector('.lightbox .lb-txt:has-text("Hej!")');
  await page.screenshot({ path: `${OUT}/16-podglad-zalacznika.png` });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.lightbox', { state: 'detached' });
  assert.equal(page.url(), before);
  // wiadomość wysłana z aliasu ma w nagłówku Od nazwę i adres aliasu
  await page.click('button[title^="Wróć"]');
  for (let k = 0; k < 10 && (await page.$$('.row:has-text("Alias UI")')).length === 0; k++) { await page.click('button[title="Odśwież"]'); await page.waitForTimeout(1000); }
  await page.waitForSelector('.row:has-text("Alias UI")');
  assert.match(await page.textContent('.row:has-text("Alias UI") .from'), /Zespół UI/);
});

await step('wątki: jeden wiersz na konwersację, widok z rozwijaniem', async () => {
  await switchTo(A.user);
  const T = `Watek UI ${Date.now()}`, tag = T.replace(/\W/g, '');
  const mail = (id, subj, rep) => `From: Bob <${B.user}>\r\nTo: ${A.user}\r\nSubject: ${subj}\r\nMessage-ID: <${id}.${tag}@test.local>\r\n` +
    (rep ? `In-Reply-To: <${rep}.${tag}@test.local>\r\n` : '') + 'Date: ' + new Date().toUTCString() + '\r\n\r\nTresc ' + id + '\r\n';
  for (const raw of [mail('a', T), mail('b', 'Re: ' + T, 'a'), mail('c', 'Odp: ' + T, 'b')]) {
    execFileSync('sendmail', ['-f', B.user, A.user], { input: raw }); await page.waitForTimeout(1100);
  }
  for (let i = 0; i < 12 && (await page.$$(`.row:has-text("${T}")`)).length === 0; i++) { await page.click('button[title="Odśwież"]'); await page.waitForTimeout(1000); }
  await page.waitForSelector(`.row:has-text("${T}")`);
  await page.waitForFunction(t => [...document.querySelectorAll('.row')].filter(r => r.textContent.includes(t)).some(r => r.querySelector('.cnt')?.textContent === '3'), T, { timeout: 10000 });
  assert.equal((await page.$$(`.row:has-text("${T}")`)).length, 1, 'trzy wiadomości to jeden wiersz');
  await page.screenshot({ path: `${OUT}/13-watki-lista.png` });
  await page.click(`.row:has-text("${T}")`);
  await page.waitForSelector('.reader .msg-card');
  await page.waitForFunction(() => document.querySelectorAll('.reader .msg-card.collapsed').length === 2);
  assert.equal(await page.$$eval('.reader .msg-card', c => c.length), 3);
  assert.match(await page.textContent('.reader h2'), /3 w wątku/);
  await page.click('.reader .msg-card.collapsed');
  await page.waitForFunction(() => document.querySelectorAll('.reader .msg-card.collapsed').length === 1);
  await page.screenshot({ path: `${OUT}/14-watek-widok.png` });
  await page.click('button[title^="Wróć"]');
  await page.waitForSelector('.row');
});

await step('akcje: gwiazdka, archiwizacja, kosz, wyszukiwanie', async () => {
  await switchTo(A.user);
  await page.waitForSelector('.row');
  const before = await page.$$eval('.row', r => r.length);
  await page.click('.row:has-text("Zdjęcia z wyjazdu") button[title="Oznacz gwiazdką"]');
  await page.waitForSelector('.row:has-text("Zdjęcia z wyjazdu") button.on');
  await page.hover('.row:has-text("Faktura 11/2026")');
  await page.click('.row:has-text("Faktura 11/2026") .hover-actions button[title="Archiwizuj"]');
  await page.waitForSelector('#toast.show:has-text("zarchiwizowana")');
  await page.waitForFunction(n => document.querySelectorAll('.row').length === n - 1, before);
  await page.fill('#searchInput', 'Zdjęcia'); await page.press('#searchInput', 'Enter');
  await page.waitForFunction(() => location.hash.includes('q='));
  await page.waitForFunction(() => { const r = document.querySelectorAll('.row'); return r.length === 1 && r[0].textContent.includes('Zdjęcia z wyjazdu'); }, null, { timeout: 10000 });
  await page.click('#searchClear');
  await page.click('#folderList a:has-text("Archiwum")');
  await page.waitForSelector('.row:has-text("Faktura 11/2026")');
  await page.click('#folderList a:has-text("Odebrane")');
  await page.waitForSelector('.row');
});

await step('PWA: manifest, ikony, service worker (bez cache API)', async () => {
  const m = await (await page.request.get(URL + '/manifest.webmanifest')).json();
  assert.equal(m.name, 'jmail'); assert.equal(m.display, 'standalone'); assert.equal(m.scope, './');
  for (const i of m.icons) assert.equal((await page.request.get(URL + '/' + i.src)).status(), 200, i.src);
  assert.ok(m.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'));
  await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true), null, { timeout: 5000 });
  const cached = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out; });
  assert.ok(cached.some(p => p.endsWith('/poczta/app.js')), JSON.stringify(cached));
  assert.ok(!cached.some(p => p.includes('api.php')), 'API nie może być w cache');
});

await step('widok mobilny', async () => {
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState(), locale: 'pl-PL' });
  const mp = await mctx.newPage();
  mp.on('dialog', d => { problems.push('DIALOG mobile: ' + d.message()); d.dismiss(); });
  await mp.goto(URL + '/#/a/1/f/INBOX');
  await mp.waitForSelector('.row');
  assert.ok(await mp.isVisible('.fab'));
  await mp.screenshot({ path: `${OUT}/4-mobile-lista.png` });
  await mp.click('#menuBtn'); await mp.waitForTimeout(300);
  await mp.screenshot({ path: `${OUT}/5-mobile-menu.png` });
  await mp.click('#scrim', { position: { x: 360, y: 400 } });
  await mp.click('.row:has-text("Spotkanie")');
  await mp.waitForSelector('.reader');
  await mp.waitForTimeout(500);
  await mp.screenshot({ path: `${OUT}/6-mobile-wiadomosc.png` });
  await mctx.close();
});

await step('2FA z kodem QR dla skrzynki, którą się zalogowano', async () => {
  await page.click('#userBtn');
  await page.click('.menu button:has-text("Logowanie dwuetapowe")');
  await page.fill('.modal [name=password] >> nth=-1', A.pass);
  await page.click('.modal button:has-text("Włącz 2FA")');
  await page.waitForSelector('.modal img.qr');
  const secret = (await page.textContent('.modal code')).trim();
  const crypto = await import('node:crypto');
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const out = [];
  for (const ch of secret) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = crypto.createHmac('sha1', Buffer.from(out)).update(b).digest(); const o = h[19] & 15;
  const code = String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
  await page.screenshot({ path: `${OUT}/7-2fa.png` });
  await page.fill('.modal [name=code]', code);
  await page.click('.modal button:has-text("Potwierdź")');
  await page.waitForSelector('.modal .ok-text:has-text("Włączone")');
  await page.click('.modal button:has-text("Zamknij")');
});

await step('wylogowanie', async () => {
  await page.click('#userBtn');
  await page.click('.menu button:has-text("Wyloguj")');
  await page.waitForSelector('#loginView:not(.hidden)');
  await page.screenshot({ path: `${OUT}/0-logowanie.png` });
  const r = await page.request.get(URL + '/api.php?r=%2Faccounts');
  assert.equal(r.status(), 401);
  // ponowne logowanie wymaga teraz kodu 2FA
  await page.fill('#loginForm [name=email]', A.user);
  await page.fill('#loginForm [name=password]', A.pass);
  await page.click('#loginForm button');
  await page.waitForSelector('#totpField:not(.hidden)');
});

await step('Cloudflare Turnstile na logowaniu (atrapa widżetu i serwera weryfikacji)', async () => {
  const http = await import('node:http');
  const fake = http.createServer((req, res) => {
    let b = ''; req.on('data', d => b += d); req.on('end', () => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ success: new URLSearchParams(b).get('response') === 'tok-ok' })); });
  });
  await new Promise(r => fake.listen(8197, '127.0.0.1', r));
  execFileSync('bash', [import.meta.dirname + '/deploy.sh', 'jts'], { env: { ...process.env, EXTRA_CFG: "    'turnstile_site_key' => '1x00000000000000000000AA',\n    'turnstile_secret' => 'sekret-testowy-123456',\n    'turnstile_verify_url' => 'http://127.0.0.1:8197/siteverify'," } });
  const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'pl-PL' });
  const tp = await tctx.newPage();
  tp.on('pageerror', e => problems.push('JS error (turnstile): ' + e.message));
  let widgetLoads = 0;
  await tp.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', route => { widgetLoads++; route.fulfill({ contentType: 'application/javascript', body: `
    window.turnstile = { _cb: null, render(sel, o) { this._cb = o.callback; document.querySelector(sel).textContent = 'WIDGET ' + o.sitekey; setTimeout(() => o.callback('tok-ok'), 150); return 'w1'; },
      reset() { window.__resets = (window.__resets || 0) + 1; setTimeout(() => this._cb('tok-ok'), 150); } };` }); });
  try {
    await tp.goto(URL.replace(/\/poczta$/, '') + '/jts/');
    await tp.waitForSelector('#tsBox:has-text("WIDGET 1x00000000000000000000AA")');
    assert.equal(widgetLoads, 1);
    await tp.screenshot({ path: `${OUT}/13-turnstile.png` });
    await tp.fill('#loginForm [name=email]', A.user);
    await tp.fill('#loginForm [name=password]', 'złe hasło');
    await tp.waitForTimeout(400);
    await tp.click('#loginForm button');
    await tp.waitForSelector('#loginError:has-text("Błędny")');
    await tp.waitForFunction(() => window.__resets >= 1);      // po błędzie widżet dostaje nowe wyzwanie (token jest jednorazowy)
    await tp.waitForTimeout(400);
    await tp.fill('#loginForm [name=password]', A.pass);
    await tp.click('#loginForm button');
    await tp.waitForSelector('#appView:not(.hidden)');
  } finally { await tctx.close(); fake.close(); }
});

await step('wielojęzyczność: język z przeglądarki, błąd serwera, menu, przełączanie, brak polskich resztek', async () => {
  const L = {
    de: { locale: 'de-DE', login: 'Anmelden', err: 'Falsche Adresse oder falsches Passwort', inbox: 'Posteingang', compose: 'Verfassen', search: 'E-Mails durchsuchen' },
    en: { locale: 'en-GB', login: 'Sign in', err: 'Wrong address or password', inbox: 'Inbox', compose: 'Compose', search: 'Search mail' },
    fr: { locale: 'fr-FR', login: 'Se connecter', err: 'Adresse ou mot de passe incorrect', inbox: 'Boîte de réception', compose: 'Nouveau message', search: 'Rechercher dans les e-mails' },
    es: { locale: 'es-ES', login: 'Iniciar sesión', err: 'Dirección o contraseña incorrecta', inbox: 'Recibidos', compose: 'Redactar', search: 'Buscar en el correo' },
    uk: { locale: 'uk-UA', login: 'Увійти', err: 'Неправильна адреса або пароль', inbox: 'Вхідні', compose: 'Написати', search: 'Пошук у пошті' },
  };
  const POLISH = /Odebrane|Wysłane|Wersje robocze|Utwórz|Przeszukaj|Szukaj|Ustawienia|Zaloguj|Wyloguj|Kosz|Archiwum|Hasło/;
  for (const [code, t] of Object.entries(L)) {
    const lctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: t.locale });
    await lctx.addInitScript(() => { try { if (localStorage.getItem('jmail.undo') === null) localStorage.setItem('jmail.undo', '0'); } catch { /* */ } });
    const lp = await lctx.newPage();
    lp.on('pageerror', e => problems.push(`JS error (${code}): ` + e.message));
    try {
      await lp.goto(URL + '/');
      await lp.waitForSelector('#loginView:not(.hidden)');
      assert.equal(await lp.evaluate(() => document.documentElement.lang), code);
      assert.equal((await lp.textContent('#loginView h1')).trim(), t.login);
      assert.ok(!POLISH.test(await lp.innerText('#loginView')), `${code}: polskie teksty na ekranie logowania`);
      await lp.fill('#loginForm [name=email]', B.user);
      await lp.fill('#loginForm [name=password]', 'zle-haslo-xyz');
      await lp.click('#loginForm button');
      await lp.waitForSelector(`#loginError:has-text("${t.err}")`);              // komunikat serwera przetłumaczony po stronie klienta
      await lp.fill('#loginForm [name=password]', B.pass);
      await lp.click('#loginForm button');
      await lp.waitForSelector('#appView:not(.hidden)');
      await lp.waitForSelector(`.sidebar :text("${t.inbox}")`);
      assert.ok((await lp.innerText('#composeBtn')).includes(t.compose));
      assert.equal(await lp.getAttribute('#searchInput', 'placeholder'), t.search);
      const chrome = await lp.evaluate(() => document.querySelector('.topbar').innerText + ' ' + document.querySelector('.sidebar').innerText);
      assert.ok(!POLISH.test(chrome), `${code}: polskie resztki w pasku: ${chrome.slice(0, 120)}`);
      assert.ok(!/—/.test(await lp.content()), 'pauza em w stronie');
      await lp.click('#userBtn');
      await lp.waitForSelector('.acc-menu .lang-select');
      assert.equal(await lp.locator('.acc-menu button:has-text("wulgarn"), .acc-menu button:has-text("Vulgar")').count(), 0, 'tryb wulgarny tylko po polsku');
      if (code === 'uk') await lp.screenshot({ path: `${OUT}/14-ukrainski.png` });
      if (code === 'de') {
        await lp.keyboard.press('Escape');
        await lp.click('.sidebar :text("' + t.inbox + '")');
        await lp.waitForSelector('.list .row, .empty', { timeout: 15000 });
        await lp.screenshot({ path: `${OUT}/15-niemiecki.png` });
        await lp.click('#userBtn');
        await lp.waitForSelector('.acc-menu .lang-select');
        // zmiana języka z menu: przeładowanie i zapamiętanie wyboru
        await lp.selectOption('.acc-menu .lang-select', 'en');
        await lp.waitForFunction(() => document.documentElement.lang === 'en');
        assert.equal(await lp.evaluate(() => localStorage.getItem('jmail.lang')), 'en');
        await lp.waitForSelector('#appView:not(.hidden)');
        await lp.waitForSelector('.sidebar :text("Inbox")');
        await lp.reload();
        await lp.waitForSelector('.sidebar :text("Inbox")');                      // wybór przetrwał przeładowanie
        await lp.click('#userBtn');
        await lp.selectOption('.acc-menu .lang-select', 'pl');
        await lp.waitForSelector('.sidebar :text("Odebrane")');
        await lp.click('#userBtn'); await lp.click('.menu button:has-text("Wyloguj")');
        await lp.waitForSelector('#loginView:not(.hidden)');
        assert.equal((await lp.textContent('#loginView h1')).trim(), 'Zaloguj się');
        // wybór na ekranie logowania
        await lp.selectOption('#loginForm .lang-select', 'fr');
        await lp.waitForFunction(() => document.documentElement.lang === 'fr');
        assert.equal((await lp.textContent('#loginView h1')).trim(), 'Se connecter');
      }
    } finally { await lctx.close(); }
  }
});

await browser.close();
if (problems.length) { console.error('\nPROBLEMY:\n' + problems.join('\n')); process.exit(1); }
console.log('\nUI: wszystko OK');
