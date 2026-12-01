// Testy tłumaczeń (bez serwera): kompletność słownika, spójność z kodem, działanie silnika.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

// aplikacja leży albo piętro wyżej (źródło), albo w ../jmail (repozytorium); SRC wymusza katalog
const ROOT = process.env.SRC ? path.resolve(process.env.SRC)
  : fs.existsSync(path.join(import.meta.dirname, '..', 'app.js')) ? path.resolve(import.meta.dirname, '..') : path.resolve(import.meta.dirname, '..', 'jmail');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const dataSrc = read('i18n-data.js'), engineSrc = read('i18n.js'), appSrc = read('app.js');
const CODES = ['pl', 'en', 'de', 'es', 'fr', 'uk'];
const DICT = vm.runInNewContext(dataSrc + '\nJMAIL_I18N');
const KEYS = new Set(DICT.map(r => r[0]));

function engine(lang, browserLangs = ['pl-PL']) {
  const store = lang ? { 'jmail.lang': lang } : {};
  const ctx = {
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { languages: browserLangs, language: browserLangs[0] },
    document: { documentElement: {} }, location: { reload() { store.reloaded = true; } },
  };
  vm.createContext(ctx);
  vm.runInContext(dataSrc + '\n' + engineSrc + '\nthis.api = { _, _s, LANG, LOCALE, setLang };', ctx);
  return { ...ctx.api, store, ctx };
}
const unquote = lit => vm.runInNewContext(lit); // literał JS ('...', "...", `...`) -> tekst

test('słownik: każdy wiersz ma 6 niepustych kolumn, bez duplikatów i bez pauzy em', () => {
  const seen = new Set();
  for (const r of DICT) {
    assert.equal(r.length, CODES.length, `zła liczba kolumn: ${r[0]}`);
    r.forEach((c, i) => assert.ok(c && c.trim(), `pusta kolumna ${CODES[i]}: ${r[0]}`));
    assert.ok(!seen.has(r[0]), `duplikat klucza: ${r[0]}`); seen.add(r[0]);
    for (const c of r) assert.ok(!/[\u2014]/.test(c), `pauza em w: ${c}`);
  }
  assert.ok(!/\u2014/.test(dataSrc + engineSrc), 'pauza em w plikach i18n');
});

test('słownik: te same podstawienia {} w każdym języku', () => {
  const sig = s => (s.match(/\{\d*\}/g) || []).map(x => x.replace(/\d+/, '')).length;
  const nums = s => [...s.matchAll(/\{(\d+)\}/g)].map(m => m[1]).sort().join(',');
  for (const r of DICT) {
    for (let i = 1; i < r.length; i++) {
      assert.equal(sig(r[i]), sig(r[0]), `liczba {} w ${CODES[i]}: ${r[0]}`);
      if (/\{\d+\}/.test(r[i])) assert.equal(nums(r[i]), nums(r[i]).length ? nums(r[i]) : '', `numeracja ${CODES[i]}: ${r[0]}`);
    }
  }
});

test('kod: każdy tekst _("...") z app.js jest w słowniku', () => {
  const missing = new Set();
  for (const m of appSrc.matchAll(/\b_\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g)) {
    const k = unquote(m[1]);
    if (!KEYS.has(k)) missing.add(k);
  }
  // say('jedna', 'wiele') w moveUids przekazuje klucze zmienną
  for (const m of appSrc.matchAll(/\bsay\(\s*('(?:[^'\\\n]|\\.)*')\s*,\s*('(?:[^'\\\n]|\\.)*')\s*\)/g)) {
    for (const lit of [m[1], m[2]]) { const k = unquote(lit); if (!KEYS.has(k)) missing.add(k); }
  }
  assert.deepEqual([...missing], [], 'brakujące tłumaczenia');
});

test('kod: w app.js nie zostały nieowinięte polskie teksty interfejsu', () => {
  // szukamy literałów z polskimi znakami, które nie są argumentem _( ), nie są wulgarne i nie są komentarzem
  const vulgar = /kurw|chuj|gówn|jeb|pierdol|pizd|skurw|spierdal|śmietnik|zajebi|wyjeb|Wulgarny|wulgarny/i;
  const left = [];
  const lines = appSrc.split('\n');
  lines.forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    for (const m of code.matchAll(/(?<!_\(\s*)(?<!say\(\s*)(?<!, )('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\\n]|\\.)*`)/g)) {
      const s = m[1].slice(1, -1);
      if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(s) && !vulgar.test(s) && !/^\\\\[A-Z]/.test(s) && !/^[^a-z]*$/.test(s)) left.push(`${i + 1}: ${s.slice(0, 70)}`);
    }
  });
  const allowed = left.filter(l => !/\\\\|\/\^|ATT_WORDS|\[ąćę|\.replace\(\//.test(l));
  assert.deepEqual(allowed, [], 'nieowinięte teksty: ' + allowed.join(' | '));
});

test('serwer: każdy komunikat HttpError/MailException ma tłumaczenie', () => {
  const missing = new Set();
  const files = ['Api.php', 'Auth.php', 'Imap.php', 'MailService.php', 'MailException.php', 'Security.php', 'Sanitizer.php'].map(f => 'app/src/' + f);
  for (const f of files) {
    for (const m of read(f).matchAll(/(?:HttpError|MailException)\(\s*'((?:[^'\\]|\\.)*)'/g)) {
      const msg = m[1].replace(/\\'/g, "'");
      if (!/[A-Za-zĄ-ż]{3}/.test(msg)) continue;
      // wiadomości sklejane z danymi: wystarczy, że istnieje klucz zaczynający się od tego początku
      const ok = KEYS.has(msg) || [...KEYS].some(k => k.startsWith(msg.trimEnd()) || k.startsWith(msg));
      if (!ok) missing.add(`${f}: ${msg}`);
    }
  }
  // komunikaty zdefiniowane jako wartości tablic (MailException::explain itd.)
  const mex = read('app/src/MailException.php');
  for (const m of mex.matchAll(/'((?:Certyfikat|Nie znaleziono serwera|Serwer odrzucił|Przekroczono czas)[^']*)'/g)) if (!KEYS.has(m[1])) missing.add('MailException: ' + m[1]);
  // wyjątki w innych miejscach (Auth: kod 2FA, boty itd.)
  for (const f of ['Auth.php', 'Api.php']) {
    for (const m of read('app/src/' + f).matchAll(/'((?:Nieprawidłow|Podaj|Błęd|Zbyt wiele|Potwierdź|Weryfikacja|Nie mogę połączyć się z Cloudflare|Ta skrzynka|Skrzynki, którą)[^'\\]*)'/g)) {
      if (!KEYS.has(m[1]) && ![...KEYS].some(k => k.startsWith(m[1]))) missing.add(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual([...missing], [], 'brakujące tłumaczenia komunikatów serwera');
});

test('serwer: ostrzeżenia antyphishingowe i oceny załączników mają tłumaczenia', () => {
  const missing = new Set();
  const src = read('app/src/Phishing.php');
  for (const m of src.matchAll(/(?:\$add\([^,]+,[^,]+,\s*|return \['(?:danger|warn)', )'((?:[^'\\]|\\.)*)'/g)) {
    const first = m[1];
    if (!/[a-ząćęłńóśźż]{3}/i.test(first)) continue;
    if (![...KEYS].some(k => k.startsWith(first.slice(0, 18)) || k.includes(first.trim().slice(0, 18)))) missing.add(first);
  }
  assert.deepEqual([...missing], [], 'brakujące tłumaczenia ostrzeżeń');
});

test('silnik: tłumaczy, podstawia argumenty i przestawia szyk ({1}, {2})', () => {
  const en = engine('en');
  assert.equal(en.LANG, 'en');
  assert.equal(en._('Kosz'), 'Trash');
  assert.equal(en._('Wykorzystano {} z {}', '1 GB', '15 GB'), '1 GB of 15 GB used');
  assert.equal(en._('W dniu {} {} napisał(a):', '1 Jan', 'Ann'), 'On 1 Jan, Ann wrote:');
  assert.equal(engine('de')._('W dniu {} {} napisał(a):', '1.1.', 'Anna'), 'Am 1.1. schrieb Anna:');
  assert.equal(en._('Tekst, którego nie ma w słowniku'), 'Tekst, którego nie ma w słowniku', 'nieznany klucz zostaje po polsku');
  assert.equal(en._('Błąd {}', 500), 'Error 500');
  const pl = engine('pl');
  assert.equal(pl._('Kosz'), 'Kosz');
  assert.equal(pl._('Wykorzystano {} z {}', 1, 2), 'Wykorzystano 1 z 2');
});

test('silnik: komunikaty serwera także z dopiskami i zagnieżdżone', () => {
  const uk = engine('uk');
  assert.equal(uk._s('Błędny adres lub hasło'), 'Неправильна адреса або пароль');
  assert.equal(uk._s('Nieprawidłowy adres: a@b'), 'Недійсна адреса: a@b');
  assert.equal(uk._s('Maksymalnie 10 skrzynek w jednej sesji'), 'Не більше 10 скриньок в одному сеансі');
  const fr = engine('fr');
  assert.match(fr._s('Nie można otworzyć folderu: INBOX (serwer poczty: NO [AUTHENTICATIONFAILED] x)'), /^Impossible d'ouvrir le dossier : INBOX \(serveur de messagerie : NO \[AUTHENTICATIONFAILED\] x\)$/);
  assert.match(fr._s('Wysyłka nie powiodła się: logowanie nie powiodło się (zły login lub hasło)'), /^Échec de l'envoi : échec de la connexion/);
  assert.equal(fr._s('Coś, czego nie ma'), 'Coś, czego nie ma');
  assert.equal(fr._s(undefined), undefined);
  const es = engine('es');
  assert.equal(es._s('Link „x.pl” w rzeczywistości prowadzi do evil.com.'), 'El enlace «x.pl» en realidad lleva a evil.com.');
  assert.equal(es._s('podwójne rozszerzenie (.pdf.exe) udaje dokument'), 'doble extensión (.pdf.exe) que aparenta ser un documento');
});

test('silnik: wybór języka (zapisany, przeglądarka, domyślnie angielski) i zmiana', () => {
  assert.equal(engine('de').LANG, 'de');
  assert.equal(engine(null, ['fr-CA', 'en']).LANG, 'fr');
  assert.equal(engine(null, ['uk']).LOCALE, 'uk-UA');
  assert.equal(engine(null, ['ja-JP']).LANG, 'en', 'nieobsługiwany język przeglądarki: angielski');
  assert.equal(engine('xx', ['pl']).LANG, 'pl', 'niepoprawny zapis w pamięci jest ignorowany');
  const e = engine('pl');
  e.setLang('klingon'); assert.equal(e.store.reloaded, undefined, 'nieznany język nie przeładowuje');
  e.setLang('es'); assert.equal(e.store['jmail.lang'], 'es'); assert.equal(e.store.reloaded, true);
});

test('wszystkie teksty ze statycznego HTML mają tłumaczenie', () => {
  const html = read('app/views/index.html').replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  const texts = new Set();
  for (const m of html.matchAll(/>([^<>]+)</g)) { const t = m[1].trim(); if (/\p{L}{2}/u.test(t) && t !== 'jmail' && !/^[\w.-]+\.php$/.test(t)) texts.add(t); }
  for (const m of html.matchAll(/\s(?:title|aria-label)="([^"]+)"/g)) texts.add(m[1]);
  for (const m of html.matchAll(/\splaceholder="([^"]+)"/g)) if (!/@/.test(m[1])) texts.add(m[1]);
  const missing = [...texts].filter(t => !KEYS.has(t));
  assert.deepEqual(missing, [], 'teksty z index.html bez tłumaczenia');
});
