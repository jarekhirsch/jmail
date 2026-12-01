'use strict';
/* jmail, MIT License, Copyright (c) 2026 Jarek Hirsch (hirsch.lt).
 * Silnik tłumaczeń interfejsu. Kluczem jest tekst polski (język źródłowy), wartości są w i18n-data.js.
 *   _('Tekst {}', arg)   - tłumaczy i podstawia {} (kolejno) albo {1}, {2} (numerowane)
 *   _s('komunikat')      - tłumaczy komunikat z serwera (także z dopiskami, np. "Nieprawidłowy adres: x")
 * Wybór języka: localStorage "jmail.lang", w drugiej kolejności język przeglądarki, na końcu angielski.
 * Zmiana języka przeładowuje stronę (najprostsze i najbardziej niezawodne). */
const LANGS = [
  { code: 'pl', name: 'Polski', locale: 'pl-PL' },
  { code: 'en', name: 'English', locale: 'en-GB' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE' },
  { code: 'es', name: 'Español', locale: 'es-ES' },
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'uk', name: 'Українська', locale: 'uk-UA' },
];
const LANG = (() => {
  const codes = LANGS.map(l => l.code);
  let saved = null;
  try { saved = localStorage.getItem('jmail.lang'); } catch { /* brak dostępu do pamięci */ }
  if (codes.includes(saved)) return saved;
  for (const l of (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'])) {
    const c = String(l).toLowerCase().split('-')[0];
    if (codes.includes(c)) return c;
  }
  return 'en';
})();
const LOCALE = LANGS.find(l => l.code === LANG).locale;
document.documentElement.lang = LANG;

const I18N = (() => {
  const idx = LANGS.findIndex(l => l.code === LANG);
  const exact = new Map(), patterns = [];
  const rx = s => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d*\}/g, '(.+?)');
  for (const row of (typeof JMAIL_I18N === 'undefined' ? [] : JMAIL_I18N)) {
    const t = row[idx] || row[1] || row[0];
    exact.set(row[0], t);
    if (/\{\d*\}/.test(row[0])) patterns.push({ re: new RegExp('^' + rx(row[0]) + '$', 's'), t, n: row[0].length });
  }
  patterns.sort((a, b) => b.n - a.n); // dłuższe wzorce najpierw
  return { exact, patterns };
})();

function fill(tpl, args) {
  if (!args.length) return tpl;
  let i = 0;
  return tpl.replace(/\{(\d*)\}/g, (m, n) => { const v = args[n ? Number(n) - 1 : i++]; return v == null ? '' : String(v); });
}
/** Tłumaczy tekst interfejsu (klucz polski) i wstawia argumenty. Nieznany tekst zostaje po polsku. */
function _(key, ...args) {
  return fill(LANG === 'pl' ? key : (I18N.exact.get(key) ?? key), args);
}
/** Tłumaczy komunikat z serwera (zawsze po polsku, bywa z dopiskiem po dwukropku). Nieznany zostaje bez zmian. */
function _s(msg, depth = 0) {
  if (LANG === 'pl' || typeof msg !== 'string' || !msg || depth > 3) return msg;
  const hit = I18N.exact.get(msg);
  if (hit !== undefined) return hit;
  for (const p of I18N.patterns) {
    const m = p.re.exec(msg);
    if (m) return fill(p.t, m.slice(1).map(x => _s(x, depth + 1)));
  }
  return msg;
}
function setLang(code) {
  if (!LANGS.some(l => l.code === code) || code === LANG) return;
  try { localStorage.setItem('jmail.lang', code); } catch { /* ignoruj */ }
  location.reload();
}
/** Tłumaczy statyczny HTML (teksty węzłów i atrybuty title/aria-label/placeholder) w podanym korzeniu. */
function translateStatic(root) {
  if (LANG === 'pl') return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const raw = n.nodeValue, t = raw.trim();
    if (!t) continue;
    const tr = I18N.exact.get(raw) ?? I18N.exact.get(t);
    if (tr !== undefined) n.nodeValue = I18N.exact.has(raw) ? tr : raw.replace(t, tr);
  }
  for (const el of root.querySelectorAll('[title],[aria-label],[placeholder]')) {
    for (const a of ['title', 'aria-label', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v && I18N.exact.has(v)) el.setAttribute(a, I18N.exact.get(v));
    }
  }
}
