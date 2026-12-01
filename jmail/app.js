/* jmail, MIT License, Copyright (c) 2026 Jarek Hirsch (hirsch.lt). Patrz plik LICENSE. */
/* jmail - interfejs. Zasada bezpieczeństwa: żadnych danych z maili przez innerHTML; wszystko przez textContent/DOM. */
'use strict';

// ------------------------------------------------------------------ ikony (Material Icons, Apache 2.0)
const ICONS = {
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  search: 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  inbox: 'M19 3H4.99c-1.11 0-1.98.89-1.98 2L3 19c0 1.1.88 2 1.99 2H19c1.1 0 2-.9 2-2V5c0-1.11-.9-2-2-2zm0 12h-4c0 1.66-1.35 3-3 3s-3-1.34-3-3H4.99V5H19v10z',
  send: 'M2.01 21L23 12 2.01 3 2 10l15 2-15 2z',
  star: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  star_border: 'M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z',
  delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  archive: 'M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM12 17.5L6.5 12H10v-2h4v2h3.5L12 17.5zM5.12 5l.81-1h12l.94 1H5.12z',
  refresh: 'M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  prev: 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  next: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
  reply_all: 'M7 8V5l-7 7 7 7v-3l-4-4 4-4zm6 1V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
  forward: 'M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z',
  unread: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
  read: 'M21.99 8c0-.72-.37-1.35-.94-1.7L12 1 2.95 6.3C2.38 6.65 2 7.28 2 8v10c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2l-.01-10zM12 13L3.74 7.84 12 3l8.26 4.84L12 13z',
  folder: 'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
  move: 'M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6 12v-3h-4v-4h4V8l5 5-5 5z',
  spam: 'M15.73 3H8.27L3 8.27v7.46L8.27 21h7.46L21 15.73V8.27L15.73 3zM12 17.3c-.72 0-1.3-.58-1.3-1.3 0-.72.58-1.3 1.3-1.3.72 0 1.3.58 1.3 1.3 0 .72-.58 1.3-1.3 1.3zm1-4.3h-2V7h2v6z',
  draft: 'M6 2c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6H6zm7 7V3.5L18.5 9H13z',
  attach: 'M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5a2.5 2.5 0 0 1 5 0v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5a2.5 2.5 0 0 0 5 0V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  minimize: 'M6 19h12v2H6z',
  maximize: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  bold: 'M15.6 10.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 6.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z',
  italic: 'M10 4v3h2.21l-3.42 8H6v3h8v-3h-2.21l3.42-8H18V4z',
  underline: 'M12 17c3.31 0 6-2.69 6-6V3h-2.5v8c0 1.93-1.57 3.5-3.5 3.5S8.5 12.93 8.5 11V3H6v8c0 3.31 2.69 6 6 6zm-7 2v2h14v-2H5z',
  bullets: 'M4 10.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm0-6c-.83 0-1.5.67-1.5 1.5S3.17 7.5 4 7.5 5.5 6.83 5.5 6 4.83 4.5 4 4.5zm0 12c-.83 0-1.5.68-1.5 1.5s.68 1.5 1.5 1.5 1.5-.68 1.5-1.5-.67-1.5-1.5-1.5zM7 19h14v-2H7v2zm0-6h14v-2H7v2zm0-8v2h14V5H7z',
  numbers: 'M2 17h2v.5H3v1h1v.5H2v1h3v-4H2v1zm1-9h1V4H2v1h1v3zm-1 3h1.8L2 13.1v.9h3v-1H3.2L5 10.9V10H2v1zm5-6v2h14V5H7zm0 14h14v-2H7v2zm0-6h14v-2H7v2z',
  link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
  quote: 'M6 17h3l2-4V7H5v6h3zm8 0h3l2-4V7h-6v6h3z',
  clear_fmt: 'M3.27 5L2 6.27l6.97 6.97L6.5 19h3l1.57-3.66L16.73 21 18 19.73 3.55 5.27 3.27 5zM6 5v.18L8.82 8h2.4l-.72 1.68 2.1 2.1L14.21 8H20V5H6z',
  image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  file: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  install: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  mail: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
};
const SVGNS = 'http://www.w3.org/2000/svg';
function icon(name) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', ICONS[name] || ICONS.folder);
  s.appendChild(p); return s;
}

// ------------------------------------------------------------------ pomocnicze
const $ = (sel, root = document) => root.querySelector(sel);
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'icon') el.appendChild(icon(v));
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const iconBtn = (name, title, onclick, extra = {}) => h('button', { class: 'icon-btn', title, 'aria-label': title, type: 'button', onclick, icon: name, ...extra });
const hydrateIcons = root => root.querySelectorAll('[data-icon]').forEach(el => { if (!el.querySelector('svg')) el.prepend(icon(el.dataset.icon)); });

function hue(str) { let x = 0; for (const c of String(str)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 360; }
function avatarFor(name, addr) {
  const label = (name || addr || '?').trim();
  const el = h('div', { class: 'avatar' }, (label.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase());
  el.style.background = `hsl(${hue(addr || name)} 45% 45%)`;
  return el;
}
const fmtSize = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
function fmtDate(iso, long = false) {
  if (!iso) return '';
  const d = new Date(iso), n = new Date();
  if (long) return d.toLocaleString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  if (d.getFullYear() === n.getFullYear()) return d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
  return d.toLocaleDateString(LOCALE);
}
const addrText = a => a.name ? `${a.name} <${a.address}>` : a.address;
const nfmt = n => n.toLocaleString(LOCALE);

let toastTimer;
function toast(msg, isErr = false, action) {
  const t = $('#toast'); t.replaceChildren(msg);
  if (action) t.append(' ', h('button', { class: 'btn', onclick: () => { t.classList.remove('show'); action.fn(); } }, action.label));
  t.classList.toggle('err', isErr); t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), isErr ? 7000 : 4000);
}

// ------------------------------------------------------------------ API
function V(normal, vulgar) { return state.vulgar && LANG === 'pl' ? vulgar : normal; }
/** Lista wyboru języka interfejsu (zmiana przeładowuje stronę) */
function langPicker() {
  return h('select', { class: 'lang-select', 'aria-label': 'Language', onchange: e => setLang(e.target.value) },
    ...LANGS.map(l => h('option', { value: l.code, selected: l.code === LANG }, l.name)));
}
const state = {
  me: null, csrf: '', accounts: [], accountId: null, folders: [], folder: 'INBOX', page: 1, q: '',
  vulgar: (() => { try { return LANG === 'pl' && localStorage.getItem('jmail.vulgar') === '1'; } catch { return false; } })(),
  list: null, selected: new Set(), messageUid: null, current: null, installPrompt: null, loadingList: 0,
};

// '/api/accounts/1/messages?folder=X' -> 'api.php?r=/accounts/1/messages&folder=X' (działa w podkatalogu, bez mod_rewrite)
function u(url) {
  if (!url.startsWith('/api/')) return url;
  const [path, query] = url.slice(4).split('?');
  return 'api.php?r=' + encodeURIComponent(path) + (query ? '&' + query : '');
}

async function api(method, url, body) {
  const opts = { method, headers: {}, credentials: 'same-origin', cache: 'no-store' };
  if (method !== 'GET') opts.headers['X-CSRF-Token'] = state.csrf;
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let r;
  try { r = await fetch(u(url), opts); } catch { throw new Error(_('Brak połączenia z serwerem')); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 409 && data.setup) { showSetup(); throw new Error(_s(data.error)); }
  if (r.status === 401 && !url.endsWith('/api/login') && !data.needTotp) { showLogin(); throw new Error(_('Sesja wygasła, zaloguj się ponownie')); }
  if (!r.ok) { const e = new Error(_s(data.error) || _("Błąd {}", r.status)); e.data = data; e.status = r.status; throw e; }
  return data;
}
const accUrl = (p = '') => `/api/accounts/${state.accountId}${p}`;
const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();

// ------------------------------------------------------------------ logowanie
// ------------------------------------------------------------------ ochrona przed botami (Cloudflare Turnstile, gdy włączona w config.php)
let botSite, botToken = '', botWidget = null;
function loadTurnstile() {
  return new Promise((ok, fail) => {
    if (window.turnstile) return ok();
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    sc.async = true; sc.onload = () => ok(); sc.onerror = () => fail(new Error(_('Nie udało się załadować weryfikacji Cloudflare')));
    document.head.append(sc);
  });
}
async function setupBot() {
  if (botSite === undefined) { try { botSite = (await api('GET', '/api/public')).turnstile || null; } catch { botSite = null; } }
  if (!botSite || botWidget !== null) return;
  botWidget = false;
  try {
    await loadTurnstile();
    botWidget = window.turnstile.render('#tsBox', { sitekey: botSite, theme: 'auto', language: LANG === 'uk' ? 'uk-ua' : LANG,
      callback: t => { botToken = t; }, 'expired-callback': () => { botToken = ''; }, 'error-callback': () => { botToken = ''; } });
  } catch (e) { botWidget = null; $('#loginError').textContent = e.message; }
}
function resetBot() {
  botToken = '';
  if (botWidget !== null && botWidget !== false && window.turnstile) { try { window.turnstile.reset(botWidget); } catch { /* */ } }
}

function showLogin() {
  state.me = null;
  $('#boot').classList.add('hidden'); $('#appView').classList.add('hidden'); $('#setupView').classList.add('hidden'); $('#loginView').classList.remove('hidden');
  $('#composeDock').replaceChildren();
  setupBot();
  setTimeout(() => { if (!document.activeElement || !document.activeElement.closest('#loginForm')) $('#loginForm [name=email]').focus(); }, 50); // nie zabieraj fokusu, gdy użytkownik już pisze
}

function showSetup() {
  state.me = null;
  $('#boot').classList.add('hidden'); $('#appView').classList.add('hidden'); $('#loginView').classList.add('hidden'); $('#setupView').classList.remove('hidden');
}

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector('button');
  $('#loginError').textContent = ''; btn.disabled = true;
  try {
    if (botSite && !botToken) throw new Error(_('Poczekaj, aż weryfikacja antybotowa się zakończy (zielony znaczek), i spróbuj ponownie.'));
    const r = await api('POST', '/api/login', { email: f.email.value.trim(), password: f.password.value, totp: f.totp.value || undefined, cf: botToken || undefined });
    state.csrf = r.csrf; f.reset(); $('#totpField').classList.add('hidden'); resetBot();
    await start();
  } catch (err) {
    $('#loginError').textContent = err.message;
    if (botSite) resetBot(); // token Turnstile jest jednorazowy
    if (err.data && err.data.needTotp) { $('#totpField').classList.remove('hidden'); f.totp.value = ''; f.totp.focus(); }
  } finally { btn.disabled = false; }
});

async function start() {
  try { state.me = await api('GET', '/api/me'); } catch { return; }
  $('#setupView').classList.add('hidden');
  state.csrf = state.me.csrf;
  $('#boot').classList.add('hidden'); $('#loginView').classList.add('hidden'); $('#appView').classList.remove('hidden');
  paintAvatar();
  const wantCompose = location.hash === '#compose'; // skrót z ikony PWA
  await loadAccounts();
  await route();
  if (wantCompose) openCompose();
}

// ------------------------------------------------------------------ routing:  #/a/<konto>/f/<folder>[/m/<uid>]?p=&q=
function parseHash() {
  const [path, query] = location.hash.slice(1).split('?');
  const m = path.match(/^\/a\/(\d+)\/f\/([^/]+)(?:\/m\/(\d+))?$/);
  const p = new URLSearchParams(query || '');
  if (!m) return null;
  return { accountId: Number(m[1]), folder: decodeURIComponent(m[2]), uid: m[3] ? Number(m[3]) : null, page: Number(p.get('p')) || 1, q: p.get('q') || '' };
}
function go({ accountId = state.accountId, folder = state.folder, uid = null, page = 1, q = '' } = {}) {
  const query = qs({ p: page > 1 ? page : '', q });
  location.hash = `#/a/${accountId}/f/${encodeURIComponent(folder)}${uid ? '/m/' + uid : ''}${query ? '?' + query : ''}`;
}
window.addEventListener('hashchange', () => { if (state.me) route(); });

async function route() {
  if (!state.accounts.length) { renderNoAccounts(); renderSidebar(); return; }
  const r = parseHash();
  if (!r || !state.accounts.some(a => a.id === r.accountId)) {
    const id = Number(localStorageGet('jmail.account')) || state.accounts[0].id;
    return go({ accountId: state.accounts.some(a => a.id === id) ? id : state.accounts[0].id, folder: 'INBOX' });
  }
  const accChanged = r.accountId !== state.accountId;
  const listChanged = accChanged || r.folder !== state.folder || r.page !== state.page || r.q !== state.q;
  Object.assign(state, { accountId: r.accountId, folder: r.folder, page: r.page, q: r.q, messageUid: r.uid });
  localStorageSet('jmail.account', r.accountId);
  $('#searchInput').value = r.q; $('#searchClear').classList.toggle('hidden', !r.q);
  $('#appView').classList.remove('drawer');
  if (listChanged) { state.selected.clear(); state.list = null; }
  if (accChanged || !state.folders.length) loadFolders(); else renderSidebar();
  if (r.uid) openMessage(r.uid); else loadList();
}
function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* tryb prywatny */ } }

// ------------------------------------------------------------------ konta i foldery
async function loadAccounts() {
  state.accounts = await api('GET', '/api/accounts');
}
const currentAccount = () => state.accounts.find(a => a.id === state.accountId);

async function loadFolders() {
  const id = state.accountId;
  try {
    const f = await api('GET', accUrl('/folders'));
    if (id !== state.accountId) return;
    state.folders = f;
  } catch (err) { state.folders = []; toast(err.message, true); }
  renderSidebar();
}

const FOLDER_PL = { '\\Inbox': _('Odebrane'), '\\Sent': _('Wysłane'), '\\Drafts': _('Wersje robocze'), '\\Trash': _('Kosz'), '\\Junk': _('Spam'), '\\Archive': _('Archiwum'), '\\Flagged': _('Oznaczone gwiazdką') };
const FOLDER_VULGAR = { '\\Inbox': 'Odebrane gówna', '\\Sent': 'Wysłane w chuj', '\\Drafts': 'Niedokończone gówna', '\\Trash': 'Śmietnik, kurwa', '\\Junk': 'Spamowe gówno', '\\Archive': 'Archiwum, chuj wie po co', '\\Flagged': 'Zajebiście ważne' };
const FOLDER_ICON = { '\\Inbox': 'inbox', '\\Sent': 'send', '\\Drafts': 'draft', '\\Trash': 'delete', '\\Junk': 'spam', '\\Archive': 'archive', '\\Flagged': 'star' };
const folderLabel = f => (state.vulgar ? FOLDER_VULGAR : FOLDER_PL)[f.specialUse] || f.name;
const folderByRole = role => state.folders.find(f => f.specialUse === role);

// zajętość skrzynki: pasek w lewym dolnym rogu; brak limitu po stronie serwera = pasek ukryty
const quotaCache = new Map();
const fmtQuota = b => b >= 1073741824 ? (b / 1073741824).toFixed(b >= 10737418240 ? 0 : 1).replace('.', ',') + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB';
async function paintQuota() {
  const box = $('#quotaBox'), id = state.accountId;
  if (!box || !id) return;
  const show = q => {
    if (!q || id !== state.accountId) { box.hidden = true; return; }
    const pct = Math.min(100, Math.round(q.used / q.limit * 100));
    box.className = 'quota' + (pct >= 100 ? ' full' : pct >= 90 ? ' warn' : '');
    const bar = h('div', { class: 'bar' }, h('i')); bar.firstChild.style.width = pct + '%';
    box.replaceChildren(h('div', null, _("Wykorzystano {} z {}", fmtQuota(q.used), fmtQuota(q.limit))), bar, h('div', null, `${pct}%`));
    box.hidden = false;
  };
  const c = quotaCache.get(id);
  if (c) show(c.q);
  if (c && Date.now() - c.t < 120000) return;
  try { const r = await api('GET', `/api/accounts/${id}/quota`); quotaCache.set(id, { q: r.quota, t: Date.now() }); show(r.quota); } catch { /* pasek jest tylko dodatkiem */ }
}

// awatar w prawym górnym rogu pokazuje skrzynkę, którą aktualnie przeglądasz (jak w Gmailu)
function paintAvatar() {
  const ub = $('#userBtn'), a = currentAccount();
  const email = a?.email || state.me?.email || '?';
  ub.textContent = email[0].toUpperCase(); ub.style.background = `hsl(${hue(email)} 45% 45%)`;
  ub.title = email + _(' (kliknij, aby przełączyć skrzynkę)');
}

function accountMenu(anchor) {
  const root = $('#menuRoot'), close = () => root.replaceChildren();
  const cur = currentAccount();
  const av = (email, big) => { const d = h('span', { class: 'acc-av' + (big ? ' big' : '') }, email[0].toUpperCase()); d.style.background = `hsl(${hue(email)} 45% 45%)`; return d; };
  const item = (label, ic, fn) => h('button', { role: 'menuitem', onclick: () => { close(); fn(); } }, ic ? icon(ic) : null, label);
  const nameOf = a => a.display_name || a.email.split('@')[0];
  const others = state.accounts.filter(a => a.id !== state.accountId);
  const menu = h('div', { class: 'menu acc-menu', role: 'menu' },
    cur ? h('div', { class: 'acc-cur' }, av(cur.email, true), h('div', { class: 'acc-txt' }, h('b', null, nameOf(cur)), h('div', { class: 'muted' }, cur.email))) : null,
    others.length ? h('div', { class: 'acc-list' }, ...others.map(a => h('button', { class: 'acc-row', role: 'menuitem', title: a.email,
      onclick: () => { close(); location.hash = `#/a/${a.id}/f/INBOX`; } }, av(a.email), h('span', { class: 'acc-txt' }, h('b', null, nameOf(a)), h('span', { class: 'muted' }, a.email))))) : null,
    item(_('Dodaj kolejną skrzynkę'), 'add', () => accountModal()),
    h('hr'),
    cur ? item(_('Ustawienia skrzynki i stopka'), 'settings', () => accountModal(cur)) : null,
    item(_('Logowanie dwuetapowe i sesje'), 'lock', () => securityModal()),
    state.installPrompt ? item(_('Zainstaluj aplikację'), 'install', async () => { state.installPrompt.prompt(); state.installPrompt = null; }) : null,
    LANG === 'pl' ? item(state.vulgar ? _('Tryb wulgarny: włączony (wyłącz)') : _('Tryb wulgarny: wyłączony (włącz)'), 'settings', () => setVulgar(!state.vulgar)) : null,
    h('div', { class: 'acc-lang' }, h('span', null, _('Język')), langPicker()),
    item(V(_('Wyloguj się'), 'Spierdalam (wyloguj)'), 'logout', async () => { try { await api('POST', '/api/logout', {}); } catch { /* */ } showLogin(); }));
  root.replaceChildren(h('div', { class: 'menu-bg', onclick: close }), menu);
  const r = anchor.getBoundingClientRect();
  menu.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 8)) + 'px';
  menu.style.left = Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8)) + 'px';
}

function renderSidebar() {
  const fl = $('#folderList');
  fl.replaceChildren(...state.folders.map(f => {
    const showCount = f.unseen > 0 && !['\\Sent', '\\Drafts', '\\Trash'].includes(f.specialUse);
    return h('a', {
      class: `${f.path === state.folder ? 'active' : ''} depth-${Math.min(f.depth, 3)}`, href: `#/a/${state.accountId}/f/${encodeURIComponent(f.path)}`,
      title: f.path, icon: FOLDER_ICON[f.specialUse] || 'folder',
    }, h('span', { class: 'name' }, folderLabel(f)), showCount ? h('span', { class: 'count' }, nfmt(f.unseen)) : null);
  }));
  paintAvatar();
  paintQuota();
  const inbox = folderByRole('\\Inbox');
  const cur = state.folders.find(f => f.path === state.folder);
  document.title = `${cur ? folderLabel(cur) : 'jmail'}${inbox && inbox.unseen ? ` (${inbox.unseen})` : ''} - ${currentAccount()?.email || ''} - jmail`;
  if (navigator.setAppBadge && inbox) (inbox.unseen ? navigator.setAppBadge(inbox.unseen) : navigator.clearAppBadge()).catch?.(() => {});
}

function renderNoAccounts() {
  $('#panel').replaceChildren(h('div', { class: 'empty' }, icon('mail'),
    h('p', null, _('Nie ma żadnej skrzynki w tej sesji.')),
    h('button', { class: 'btn primary', onclick: () => accountModal() }, _('Podłącz skrzynkę'))));
}

// ------------------------------------------------------------------ lista wiadomości
// ---- wątki (konwersacje): lista pokazuje jeden wiersz na wątek (uid = najnowsza wiadomość)
const threadsOn = () => localStorageGet('jmail.threads') !== '0';
const rowUids = m => (m.thread && m.thread.length > 1 ? m.thread.map(t => t.uid) : [m.uid]);
function threadWho(m, inSent) {
  const mine = new Set(state.accounts.map(a => a.email.toLowerCase()));
  const nameOf = p => mine.has((p.address || '').toLowerCase()) ? V('ja', 'ja') : ((p.name || '').split(/\s+/)[0] || (p.address || '').split('@')[0]);
  if (!m.thread || m.thread.length < 2) {
    const people = inSent ? m.to : m.from;
    const who = people.length ? people.map(p => p.name || p.address).join(', ') : _('(brak)');
    return inSent ? _('Do: ') + who : who;
  }
  const names = [];
  for (const t of m.thread) {
    const p = (inSent ? t.to : t.from)[0]; if (!p) continue;
    const n = nameOf(p); if (!names.includes(n)) names.push(n);
  }
  return (inSent ? _('Do: ') : '') + (names.length > 3 ? [names[0], '…', ...names.slice(-2)] : names).join(', ');
}

async function loadList(silent = false) {
  const token = ++state.loadingList;
  const panel = $('#panel');
  if (!silent || !state.list) panel.replaceChildren(listToolbar(), h('div', { class: 'list' }, h('div', { class: 'spinner' })));
  try {
    const data = await api('GET', accUrl('/messages?' + qs({ folder: state.folder, page: state.page, q: state.q, threads: threadsOn() && !state.q ? '1' : '' })));
    if (token !== state.loadingList) return;
    state.list = data;
    for (const uid of [...state.selected]) if (!data.messages.some(m => rowUids(m).includes(uid))) state.selected.delete(uid);
    renderList();
  } catch (err) {
    if (token !== state.loadingList) return;
    panel.replaceChildren(listToolbar(), h('div', { class: 'empty' }, err.message, h('p', null, h('button', { class: 'btn', onclick: () => loadList() }, _('Spróbuj ponownie')))));
  }
}

function listToolbar() {
  const L = state.list, sel = state.selected;
  const all = L && L.messages.length && L.messages.every(m => sel.has(m.uid));
  const cb = h('input', { type: 'checkbox', class: 'cb', 'aria-label': _('Zaznacz wszystkie'), checked: all, onchange: e => {
    if (!L) return; sel.clear(); if (e.target.checked) L.messages.forEach(m => sel.add(m.uid)); renderList();
  } });
  if (!all && sel.size) cb.indeterminate = true;
  const tb = h('div', { class: 'toolbar' }, h('label', { class: 'cb-wrap' }, cb));
  if (sel.size) {
    const uids = [...sel];
    const anyUnread = L.messages.some(m => sel.has(m.uid) && !m.seen);
    tb.append(
      !isRole('\\Archive') ? iconBtn('archive', _('Archiwizuj (e)'), () => moveUids(uids, 'archive')) : null,
      !isRole('\\Junk') ? iconBtn('spam', _('Zgłoś spam'), () => moveUids(uids, 'junk')) : iconBtn('inbox', _('To nie spam'), () => moveUids(uids, 'inbox')),
      iconBtn('delete', isRole('\\Trash') ? _('Usuń na zawsze') : _('Usuń (#)'), () => moveUids(uids, 'trash')),
      anyUnread ? iconBtn('read', _('Oznacz jako przeczytane'), () => flagUids(uids, { add: ['\\Seen'] }))
        : iconBtn('unread', _('Oznacz jako nieprzeczytane'), () => flagUids(uids, { remove: ['\\Seen'] })),
      iconBtn('move', _('Przenieś do'), e => moveMenu(e.currentTarget, uids)),
    );
  } else {
    tb.append(iconBtn('refresh', _('Odśwież'), () => { loadFolders(); loadList(); }));
  }
  tb.append(h('div', { class: 'spacer' }));
  if (L && L.total) {
    const from = (state.page - 1) * 50 + 1, to = Math.min(L.total, state.page * 50);
    tb.append(h('span', { class: 'range' }, _("{}–{} z {}", nfmt(from), nfmt(to), nfmt(L.total))),
      iconBtn('prev', _('Nowsze'), () => go({ page: state.page - 1, q: state.q }), { disabled: state.page <= 1 }),
      iconBtn('next', _('Starsze'), () => go({ page: state.page + 1, q: state.q }), { disabled: to >= L.total }));
  }
  return tb;
}
const isRole = role => state.folders.find(f => f.path === state.folder)?.specialUse === role;

function renderList() {
  const L = state.list, panel = $('#panel');
  const inSent = isRole('\\Sent') || isRole('\\Drafts');
  const list = h('div', { class: 'list', role: 'list' });
  if (!L.messages.length) {
    list.append(h('div', { class: 'empty' }, icon(state.q ? 'search' : 'inbox'),
      state.q ? V(_("Brak wiadomości pasujących do „{}”", state.q), `Nic, kurwa, nie ma dla „${state.q}”`) : V(_('Ten folder jest pusty.'), 'Pusto jak, kurwa, w portfelu.')));
  }
  for (const m of L.messages) {
    const uids = rowUids(m);
    const isSel = uids.every(x => state.selected.has(x));
    const row = h('div', { class: `row${m.seen ? '' : ' unread'}${isSel ? ' selected' : ''}`, role: 'listitem', tabindex: '0',
      onclick: e => { if (!e.target.closest('button,label,input')) go({ uid: m.uid, page: state.page, q: state.q }); },
      onkeydown: e => { if (e.key === 'Enter') go({ uid: m.uid, page: state.page, q: state.q }); } },
      h('label', { class: 'cb-wrap' }, h('input', { type: 'checkbox', class: 'cb', 'aria-label': _('Zaznacz'), checked: isSel, onchange: e => {
        for (const x of uids) e.target.checked ? state.selected.add(x) : state.selected.delete(x); renderList();
      } })),
      iconBtn(m.flagged ? 'star' : 'star_border', m.flagged ? _('Usuń gwiazdkę') : _('Oznacz gwiazdką'), () => toggleStar(m), { class: `icon-btn sm${m.flagged ? ' on' : ''}` }),
      h('div', { class: 'from' }, threadWho(m, inSent), m.count > 1 ? h('span', { class: 'cnt', title: _("Wiadomości w wątku: {}", m.count) }, String(m.count)) : null),
      h('div', { class: 'subj' }, m.subject || _('(bez tematu)'), m.snippet ? h('span', { class: 'snip' }, ' - ' + m.snippet) : null),
      m.attachments ? h('span', { class: 'att', title: _('Załącznik') }, icon('attach')) : null,
      h('div', { class: 'date', title: fmtDate(m.date, true) }, fmtDate(m.date)),
      h('div', { class: 'hover-actions' },
        !isRole('\\Archive') ? iconBtn('archive', _('Archiwizuj'), () => moveUids(uids, 'archive')) : null,
        iconBtn('delete', _('Usuń'), () => moveUids(uids, 'trash')),
        iconBtn(m.seen ? 'unread' : 'read', m.seen ? _('Oznacz jako nieprzeczytane') : _('Oznacz jako przeczytane'),
          () => flagUids(m.seen ? [m.uid] : uids, m.seen ? { remove: ['\\Seen'] } : { add: ['\\Seen'] }))),
    );
    list.append(row);
  }
  const fab = h('button', { class: 'compose-btn fab mobile-only', onclick: () => openCompose() }, icon('edit'), V(_('Utwórz'), 'Utwórz jebany mail'));
  panel.replaceChildren(listToolbar(), list, fab);
}

async function toggleStar(m) {
  m.flagged = !m.flagged; renderList();
  try { await api('POST', accUrl('/flags'), { folder: state.folder, uids: [m.uid], [m.flagged ? 'add' : 'remove']: ['\\Flagged'] }); }
  catch (err) { m.flagged = !m.flagged; renderList(); toast(err.message, true); }
}

async function flagUids(uids, { add = [], remove = [] }) {
  try {
    await api('POST', accUrl('/flags'), { folder: state.folder, uids, add, remove });
    state.selected.clear(); loadFolders(); loadList(true);
  } catch (err) { toast(err.message, true); }
}

async function moveUids(uids, target, label) {
  const from = state.folder;
  try {
    const r = await api('POST', accUrl('/move'), { folder: from, uids, target });
    state.selected.clear();
    const one = uids.length === 1, cnt = uids.length;
    const say = (a, b) => one ? _(a) : _(b, cnt);
    const msg = state.vulgar ? (r.deleted ? 'Usunięte na zawsze, chuj z tym.' : target === 'trash' ? 'Wypierdolone do kosza.' : target === 'archive' ? 'Wyjebane do archiwum.'
      : target === 'junk' ? _('Spam poleciał tam, gdzie jego miejsce.') : 'Przeniesione, kurwa.')
      : r.deleted ? say('Wiadomość usunięta na zawsze.', 'Wiadomości usunięte na zawsze: {}.')
      : target === 'trash' ? say('Wiadomość przeniesiona do kosza.', 'Wiadomości przeniesione do kosza: {}.')
      : target === 'archive' ? say('Wiadomość zarchiwizowana.', 'Wiadomości zarchiwizowane: {}.')
      : target === 'junk' ? say('Wiadomość oznaczona jako spam.', 'Wiadomości oznaczone jako spam: {}.')
      : label ? (one ? _('Wiadomość przeniesiona do: {}.', label) : _('Wiadomości przeniesione do {1}: {2}.', label, cnt))
      : say('Wiadomość przeniesiona.', 'Wiadomości przeniesione: {}.');
    toast(msg);
    if (state.messageUid) go({ page: state.page, q: state.q }); else loadList(true);
    loadFolders();
  } catch (err) { toast(err.message, true); }
}

// ------------------------------------------------------------------ menu kontekstowe
function popupMenu(anchor, items, header) {
  const root = $('#menuRoot');
  const close = () => root.replaceChildren();
  const menu = h('div', { class: 'menu', role: 'menu' }, header ? h('div', { class: 'hdr' }, header) : null,
    ...items.map(it => h('button', { role: 'menuitem', onclick: () => { close(); it.fn(); } }, it.icon ? icon(it.icon) : null, it.label)));
  root.replaceChildren(h('div', { class: 'menu-bg', onclick: close }), menu);
  const r = anchor.getBoundingClientRect();
  const w = 240;
  menu.style.top = Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 8) + 'px';
  menu.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
}
function moveMenu(anchor, uids) {
  popupMenu(anchor, state.folders.filter(f => f.path !== state.folder).map(f => ({
    label: folderLabel(f), icon: FOLDER_ICON[f.specialUse] || 'folder', fn: () => moveUids(uids, f.path, folderLabel(f)),
  })), _('Przenieś do:'));
}

// ------------------------------------------------------------------ czytanie wiadomości
async function openMessage(uid) {
  const panel = $('#panel');
  panel.replaceChildren(h('div', { class: 'toolbar' }, iconBtn('back', _('Wróć'), backToList)), h('div', { class: 'spinner' }));
  let m, parts = [];
  try {
    const tp = threadsOn() ? (state.list?.messages.find(x => x.uid === uid)?.thread
      ? Promise.resolve(state.list.messages.find(x => x.uid === uid).thread)
      : api('GET', accUrl('/thread?' + qs({ folder: state.folder, uid }))).catch(() => [])) : Promise.resolve([]);
    [m, parts] = await Promise.all([api('GET', accUrl(`/messages/${uid}?` + qs({ folder: state.folder }))), tp]);
  }
  catch (err) { panel.replaceChildren(h('div', { class: 'toolbar' }, iconBtn('back', _('Wróć'), backToList)), h('div', { class: 'empty' }, err.message)); return; }
  if (state.messageUid !== uid) return;
  state.current = m;
  const lm = state.list?.messages.find(x => x.uid === uid); if (lm) lm.seen = true;
  if (parts.length < 2) parts = [];
  const tuids = parts.length ? parts.map(p => p.uid) : [uid];
  const unseen = parts.length ? parts.filter(p => !p.seen).map(p => p.uid) : (m.seen ? [] : [uid]);
  if (unseen.length) api('POST', accUrl('/flags'), { folder: state.folder, uids: unseen, add: ['\\Seen'] }).then(() => loadFolders()).catch(() => {});

  const tb = h('div', { class: 'toolbar' },
    iconBtn('back', _('Wróć (Esc)'), backToList),
    !isRole('\\Archive') ? iconBtn('archive', _('Archiwizuj (e)'), () => moveUids(tuids, 'archive')) : null,
    !isRole('\\Junk') ? iconBtn('spam', _('Zgłoś spam'), () => moveUids(tuids, 'junk')) : iconBtn('inbox', _('To nie spam'), () => moveUids(tuids, 'inbox')),
    iconBtn('delete', isRole('\\Trash') ? _('Usuń na zawsze') : _('Usuń (#)'), () => moveUids(tuids, 'trash')),
    iconBtn('unread', _('Oznacz jako nieprzeczytane'), async () => { await flagUids([uid], { remove: ['\\Seen'] }); backToList(); }),
    iconBtn('move', _('Przenieś do'), e => moveMenu(e.currentTarget, tuids)),
    h('div', { class: 'spacer' }), ...navButtons(uid));


  const cards = [];
  if (parts.length) {
    for (const p of parts) {
      if (p.uid === uid) { cards.push(messageCard(m, uid, lm)); continue; }
      cards.push(collapsedCard(p, async card => {
        try {
          const mm = await api('GET', accUrl(`/messages/${p.uid}?` + qs({ folder: state.folder })));
          card.replaceWith(messageCard(mm, p.uid, null));
        } catch (err) { toast(err.message, true); }
      }));
    }
  } else cards.push(messageCard(m, uid, lm));
  const reader = h('div', { class: 'reader' },
    h('h2', null, m.subject || _('(bez tematu)'), h('span', { class: 'chip' }, folderLabel(state.folders.find(f => f.path === state.folder) || { name: state.folder })),
      parts.length ? h('span', { class: 'chip thread-chip' }, _("{} w wątku", parts.length)) : null),
    ...cards);
  panel.replaceChildren(tb, reader);
}

function messageCard(m, uid, lm) {
  const from = m.from[0] || { name: '', address: '' };
  const star = iconBtn(m.flagged ? 'star' : 'star_border', _('Gwiazdka'), async () => {
    m.flagged = !m.flagged; star.replaceChildren(icon(m.flagged ? 'star' : 'star_border')); star.classList.toggle('on', m.flagged);
    if (lm) lm.flagged = m.flagged;
    try { await api('POST', accUrl('/flags'), { folder: state.folder, uids: [uid], [m.flagged ? 'add' : 'remove']: ['\\Flagged'] }); } catch (err) { toast(err.message, true); }
  }, { class: `icon-btn sm${m.flagged ? ' on' : ''}` });

  const recipients = [...m.to.map(addrText), ...m.cc.map(a => addrText(a) + _(' (DW)'))].join(', ');
  const frame = h('iframe', {
    class: 'body-frame', title: _('Treść wiadomości'), referrerpolicy: 'no-referrer',
    sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox',
    src: u(accUrl(`/messages/${uid}/body?` + qs({ folder: state.folder, images: '' }))),
  });
  const fit = () => { try { const d = frame.contentDocument; if (d && d.documentElement) frame.style.height = (d.documentElement.scrollHeight + 16) + 'px'; } catch { /* */ } };
  const suspicious = new Set(m.suspiciousLinks || []);
  const dangerous = (m.warnings || []).some(w => w.level === 'danger');
  frame.addEventListener('load', () => {
    fit();
    // linki podejrzane (lub każdy link w wiadomości oznaczonej jako niebezpieczna) wymagają potwierdzenia
    try {
      frame.contentDocument.addEventListener('click', e => {
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a) return;
        const href = a.getAttribute('href');
        if (!/^https?:/i.test(href)) return;
        if (suspicious.has(href) || dangerous) { e.preventDefault(); e.stopPropagation(); confirmLink(href, a.textContent, suspicious.has(href)); }
      }, true);
    } catch { /* */ }
    try { frame.contentDocument.querySelectorAll('img').forEach(img => img.addEventListener('load', fit)); } catch { /* */ }
    setTimeout(fit, 500);
  });

  const imgBar = m.remoteImages ? h('div', { class: 'img-bar' }, icon('image'), _('Obrazy zewnętrzne są ukryte (chroni to Twoją prywatność).'),
    h('button', { onclick: e => { frame.src = u(accUrl(`/messages/${uid}/body?` + qs({ folder: state.folder, images: '1' }))); e.target.parentElement.remove(); } }, _('Pokaż obrazy'))) : null;

  const canPrev = a => !a.risk && (/^image\/(png|jpe?g|gif|webp)$/i.test(a.contentType) || (/^text\/(plain|csv)$/i.test(a.contentType) && a.size <= 200 * 1024));
  const prevItems = m.attachments.filter(canPrev).map(a => ({ a, kind: /^image\//i.test(a.contentType) ? 'image' : 'text',
    view: u(accUrl(`/messages/${uid}/attachments/${a.idx}?` + qs({ folder: state.folder, view: '1' }))),
    dl: u(accUrl(`/messages/${uid}/attachments/${a.idx}?` + qs({ folder: state.folder }))) }));
  const atts = m.attachments.length ? h('div', { class: 'attachments' }, ...m.attachments.map(a => {
    const isImg = /^image\/(png|jpe?g|gif|webp)$/i.test(a.contentType) && !a.risk;
    const href = u(accUrl(`/messages/${uid}/attachments/${a.idx}?` + qs({ folder: state.folder, view: isImg ? '1' : '' })));
    const card = h('a', { class: `att-card${a.risk ? ' risk-' + a.risk.level : ''}`, href, target: isImg ? '_blank' : null, rel: 'noopener noreferrer', download: isImg ? null : a.filename,
      title: a.risk ? `${a.filename}: ${_s(a.risk.reason)}` : a.filename },
      icon(a.risk ? 'spam' : isImg ? 'image' : 'file'),
      h('div', null, h('div', { class: 'n' }, a.filename), h('div', { class: 's' }, a.risk ? (a.risk.level === 'danger' ? _('Uwaga: ') : '') + _s(a.risk.reason) : fmtSize(a.size))));
    const pi = prevItems.findIndex(x => x.a === a);
    if (pi >= 0) card.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); previewAttachment(prevItems, pi); });
    if (a.risk && a.risk.level === 'danger') {
      card.addEventListener('click', e => {
        if (card.dataset.ok) return;
        e.preventDefault();
        modal(_('Ten załącznik może być niebezpieczny'), h('div', { class: 'stack' },
          h('p', null, h('b', null, a.filename), ': ', _s(a.risk.reason) + '.'),
          h('p', { class: 'muted' }, _('Otwieraj tylko, jeśli spodziewałeś się tego pliku i potwierdziłeś to z nadawcą inną drogą (np. telefonicznie).')),
          h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: closeModal }, _('Anuluj')),
            h('button', { class: 'btn danger', onclick: () => { closeModal(); card.dataset.ok = '1'; card.click(); delete card.dataset.ok; } }, _('Pobierz mimo to')))));
      });
    }
    return card;
  })) : null;
  const warnBox = (m.warnings || []).length ? h('div', { class: `warn-box ${m.warnings[0].level}`, role: 'alert' },
    h('div', { class: 'warn-title' }, icon('spam'), m.warnings[0].level === 'danger' ? V(_('Uważaj na tę wiadomość'), 'Uważaj, ta wiadomość śmierdzi przekrętem') : m.warnings[0].level === 'warn' ? _('Zachowaj ostrożność') : _('Informacja')),
    h('ul', null, ...m.warnings.map(w => h('li', { class: w.level }, _s(w.text))))) : null;

  const card = h('div', { class: 'msg-card' },
    h('div', { class: 'msg-head' }, avatarFor(from.name, from.address),
      h('div', { class: 'who' }, h('b', null, from.name || from.address), ' ', h('span', { class: 'addr' }, from.name ? `<${from.address}>` : ''),
        h('div', { class: 'to' }, _('do: ') + (recipients || _('(brak)')))),
      h('div', { class: 'meta' }, fmtDate(m.date, true), star,
        iconBtn('reply', _('Odpowiedz (r)'), () => openCompose({ mode: 'reply', msg: m }), { class: 'icon-btn sm' }))),
    warnBox, imgBar, frame, atts,
    h('div', { class: 'reply-row' },
      h('button', { class: 'btn', onclick: () => openCompose({ mode: 'reply', msg: m }) }, icon('reply'), V(_('Odpowiedz'), 'Odpisz mu, kurwa')),
      (m.to.length + m.cc.length > 1) ? h('button', { class: 'btn', onclick: () => openCompose({ mode: 'replyAll', msg: m }) }, icon('reply_all'), V(_('Odpowiedz wszystkim'), 'Odpisz całej bandzie')) : null,
      h('button', { class: 'btn', onclick: () => openCompose({ mode: 'forward', msg: m }) }, icon('forward'), V(_('Przekaż dalej'), 'Puść to dalej w chuj'))));
  addEventListener('resize', fit, { once: true });
  return card;
}

function collapsedCard(part, onOpen) {
  const f = part.from[0] || { name: '', address: '' };
  const open = () => onOpen(card);
  const card = h('div', { class: `msg-card collapsed${part.seen ? '' : ' unread'}`, tabindex: '0', role: 'button', 'aria-label': _('Rozwiń wiadomość'), onclick: open,
    onkeydown: e => { if (e.key === 'Enter') open(); } },
    h('div', { class: 'msg-head' }, avatarFor(f.name, f.address), h('div', { class: 'who' }, h('b', null, f.name || f.address)),
      h('div', { class: 'meta' }, fmtDate(part.date, true))));
  return card;
}

// podgląd załączników bez pobierania: obrazy i pliki tekstowe (tekst wstawiany jako tekst, nigdy jako HTML)
function previewAttachment(items, start) {
  const root = $('#modalRoot');
  let i = start;
  const close = () => { root.replaceChildren(); document.removeEventListener('keydown', key, true); };
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1); }
  };
  const body = h('div', { class: 'lb-body' }), title = h('span', { class: 'lb-title' });
  const dl = h('a', { class: 'btn', rel: 'noopener noreferrer' }, _('Pobierz'));
  const prev = iconBtn('back', _('Poprzedni (←)'), () => show(i - 1));
  const next = iconBtn('forward', _('Następny (→)'), () => show(i + 1));
  async function show(n) {
    if (n < 0 || n >= items.length) return;
    i = n; const it = items[n];
    title.textContent = `${it.a.filename} (${n + 1}/${items.length})`;
    dl.href = it.dl; dl.download = it.a.filename;
    prev.disabled = n === 0; next.disabled = n === items.length - 1;
    if (it.kind === 'image') { body.replaceChildren(h('img', { src: it.view, alt: it.a.filename })); return; }
    body.replaceChildren(h('div', { class: 'spinner' }));
    try {
      const r = await fetch(it.dl, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('x');
      const t = (await r.text()).slice(0, 200000);
      if (i === n) body.replaceChildren(h('pre', { class: 'lb-txt' }, t));
    } catch { if (i === n) body.replaceChildren(h('p', { class: 'muted' }, _('Nie można wyświetlić podglądu. Pobierz plik.'))); }
  }
  document.addEventListener('keydown', key, true);
  root.replaceChildren(h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': _('Podgląd załącznika'), onmousedown: e => { if (e.target.classList.contains('lightbox') || e.target.classList.contains('lb-body')) close(); } },
    h('div', { class: 'lb-bar' }, title, prev, next, dl, iconBtn('close', _('Zamknij (Esc)'), close)), body));
  show(i);
}

function confirmLink(href, text, suspicious) {
  let host = href;
  try { host = new URL(href).hostname; } catch { /* */ }
  modal(suspicious ? _('Podejrzany link') : _('Otworzyć link?'), h('div', { class: 'stack' },
    h('p', null, _('Link '), text ? h('b', null, '„' + text.trim().slice(0, 80) + '”') : null, _(' prowadzi do:')),
    h('p', null, h('code', { class: 'dest' }, host)),
    h('p', { class: 'muted' }, h('span', null, href.length > 120 ? href.slice(0, 120) + '…' : href)),
    h('p', { class: 'muted' }, _('Nie podawaj na tej stronie haseł ani danych płatniczych. Jeśli to bank lub inna usługa, wejdź na jej stronę samodzielnie.')),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: closeModal }, _('Nie otwieraj')),
      h('button', { class: 'btn danger', onclick: () => { closeModal(); window.open(href, '_blank', 'noopener,noreferrer'); } }, _('Otwórz mimo to')))));
}

function navButtons(uid) {
  const L = state.list; if (!L) return [];
  const i = L.messages.findIndex(x => x.uid === uid); if (i < 0) return [];
  const newer = L.messages[i - 1], older = L.messages[i + 1];
  return [h('span', { class: 'range' }, `${nfmt((state.page - 1) * 50 + i + 1)} z ${nfmt(L.total)}`),
    iconBtn('prev', _('Nowsza'), () => go({ uid: newer.uid, page: state.page, q: state.q }), { disabled: !newer }),
    iconBtn('next', _('Starsza'), () => go({ uid: older.uid, page: state.page, q: state.q }), { disabled: !older })];
}
function backToList() { go({ page: state.page, q: state.q }); }

// ------------------------------------------------------------------ pisanie
let composeSeq = 0;
// podpis przychodzi oczyszczony z serwera (HTMLPurifier); dodatkowo usuwamy niebezpieczne elementy, a CSP blokuje skrypty inline
function safeFragment(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,form,style,link,meta,base').forEach(n => n.remove());
  doc.querySelectorAll('*').forEach(n => { for (const at of [...n.attributes]) if (/^on/i.test(at.name) || /^\s*javascript:/i.test(at.value)) n.removeAttribute(at.name); });
  return [...doc.body.firstChild.childNodes].map(n => document.importNode(n, true));
}
function sigNode(acc, alias = null) {
  if (alias && alias.sig) {                                  // podpis aliasu: czysty tekst, wstawiany jako tekst (bez HTML)
    const d = h('div', { class: 'sig' }, '-- ', h('br'));
    alias.sig.split('\n').forEach((line, i) => { if (i) d.append(h('br')); d.append(line); });
    return d;
  }
  if (!acc || !acc.signature) return null;
  const d = h('div', { class: 'sig' }, '-- ', h('br'));
  d.append(...safeFragment(acc.signature));
  return d;
}
function quoteBlock(m, mode) {
  const wrap = h('div');
  const from = m.from[0] ? addrText(m.from[0]) : '';
  if (mode === 'forward') {
    wrap.append(_('---------- Wiadomość przekazana ----------'), h('br'), _("Od: {}", from), h('br'), _("Data: {}", fmtDate(m.date, true)), h('br'),
      _("Temat: {}", m.subject), h('br'), _("Do: {}", m.to.map(addrText).join(', ')), h('br'), h('br'));
    for (const line of m.text.split('\n')) wrap.append(line, h('br'));
    return wrap;
  }
  wrap.append(_("W dniu {} {} napisał(a):", fmtDate(m.date, true), from));
  const bq = h('blockquote');
  for (const line of m.text.split('\n')) bq.append(line, h('br'));
  wrap.append(bq);
  return wrap;
}

// ------------------------------------------------------------------ podpowiedzi adresów (z poczty: Wysłane i Odebrane, bez zapisu w jmail)
const contactCache = new Map(); // id skrzynki -> Promise<lista> (tylko w pamięci tej karty)
function loadContacts(accId) {
  if (!contactCache.has(accId)) {
    contactCache.set(accId, api('GET', `/api/accounts/${accId}/contacts`).catch(() => { contactCache.delete(accId); return []; }));
  }
  return contactCache.get(accId);
}
const fold = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
function contactText(c) { const n = (c.name || '').replace(/["<>,;]/g, '').trim(); return n ? `${n} <${c.email}>` : c.email; }

function attachSuggest(input, getAccId) {
  const box = h('div', { class: 'suggest hidden', role: 'listbox' });
  input.parentElement.style.position = 'relative';
  input.parentElement.append(box);
  let items = [], sel = -1, list = [];
  loadContacts(getAccId()).then(l => { list = l; });
  const token = () => { const i = Math.max(input.value.lastIndexOf(','), input.value.lastIndexOf(';')); return { head: input.value.slice(0, i + 1), tail: input.value.slice(i + 1).trim() }; };
  const hide = () => { box.classList.add('hidden'); sel = -1; };
  const pick = c => {
    const { head } = token();
    input.value = (head ? head.replace(/\s*$/, ' ') : '') + contactText(c) + ', ';
    hide(); input.focus();
  };
  const paint = () => box.replaceChildren(...items.map((c, i) => h('div', { class: 'opt' + (i === sel ? ' on' : ''), role: 'option',
    onmousedown: e => { e.preventDefault(); pick(c); } },
    h('b', null, c.name || c.email), c.name ? h('span', { class: 'muted' }, ' ' + c.email) : null)));
  const refresh = async () => {
    const { tail } = token();
    if (tail.length < 1) { hide(); return; }
    list = await loadContacts(getAccId());
    const q = fold(tail);
    const used = new Set(input.value.toLowerCase().match(/[^\s<>,;"]+@[^\s<>,;"]+/g) || []);
    items = list.filter(c => !used.has(c.email) && (fold(c.email).includes(q) || fold(c.name || '').includes(q))).slice(0, 6);
    if (!items.length) { hide(); return; }
    sel = 0; paint(); box.classList.remove('hidden');
  };
  input.addEventListener('input', refresh);
  input.addEventListener('blur', () => setTimeout(hide, 120));
  input.addEventListener('keydown', e => {
    if (box.classList.contains('hidden')) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; paint(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { if (sel >= 0 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); pick(items[sel]); } }
    else if (e.key === 'Escape') { e.stopPropagation(); hide(); }
  });
}

// ---- cofnięcie wysyłania (jak w Gmailu): wiadomość czeka chwilę w przeglądarce, dopiero potem idzie na serwer
const UNDO_CHOICES = [0, 5, 8, 10, 20, 30];
const undoSeconds = () => { const n = Number(localStorageGet('jmail.undo')); return UNDO_CHOICES.includes(n) ? n : 8; };
let pendingSends = 0;
addEventListener('beforeunload', e => { if (pendingSends > 0) { e.preventDefault(); e.returnValue = ''; } });
function undoBar(seconds, onUndo, onGo) {
  let root = $('#undoRoot');
  if (!root) { root = h('div', { id: 'undoRoot', class: 'undo-root' }); document.body.append(root); }
  let left = seconds, done = false;
  const txt = h('span');
  const paint = () => { txt.textContent = V(_("Wysyłanie za {} s…", left), `Pierdolnę to za ${left} s…`); };
  const finish = go => { if (done) return; done = true; clearInterval(iv); bar.remove(); go ? onGo() : onUndo(); };
  const bar = h('div', { class: 'undo-bar', role: 'status' }, txt, h('button', { class: 'btn', type: 'button', onclick: () => finish(false) }, V(_('Cofnij'), 'Cofnij, kurwa')));
  paint(); root.append(bar);
  const iv = setInterval(() => { left--; if (left <= 0) finish(true); else paint(); }, 1000);
}
// czy w treści (poza cytowaną wiadomością) jest mowa o załączniku
// słowa zapowiadające załącznik we wszystkich obsługiwanych językach (pl, en, de, es, fr, uk)
const ATT_WORDS = /załącz|dołączam|dołączon|dołączył|w zał\.|attach|enclosed|anhang|angehängt|adjunt|adjoint|pièce jointe|piece jointe|ci-joint|вкладен|додаю|прикріп|долуча/i;
function mentionsAttachment(editor) {
  const c = editor.cloneNode(true);
  c.querySelectorAll('blockquote, .sig, [data-sig]').forEach(e => e.remove());
  return ATT_WORDS.test(c.textContent || '');
}

function openCompose({ mode = 'new', msg = null, to = '' } = {}) {
  if (!state.accounts.length) return accountModal();
  const dock = $('#composeDock');
  const open = [...dock.children].filter(c => !c.classList.contains('sending'));
  if (open.length >= 3) open[0].remove();
  const id = ++composeSeq;
  let acc = currentAccount() || state.accounts[0];
  const files = [];
  let alias = null;
  const me = new Set(state.accounts.flatMap(a => [a.email, ...(a.aliases || []).map(x => x.email)]).map(x => x.toLowerCase()));

  let subject = '', toVal = to, ccVal = '';
  if (msg) {
    const base = (msg.subject || '').replace(/^((re|odp|fwd?|pd|przekaż)\s*:\s*)+/i, '');
    if (mode === 'forward') subject = 'Fwd: ' + base;
    else {
      subject = 'Re: ' + base;
      const replyTo = (msg.replyTo.length ? msg.replyTo : msg.from);
      toVal = replyTo.map(addrText).join(', ');
      if (mode === 'replyAll') {
        const others = [...msg.to, ...msg.cc].filter(a => !me.has(a.address.toLowerCase()) && !replyTo.some(r => r.address === a.address));
        ccVal = others.map(addrText).join(', ');
      }
      // odpowiadaj z tej skrzynki, na którą przyszła wiadomość
      const hit = state.accounts.find(a => [...msg.to, ...msg.cc].some(x => x.address.toLowerCase() === a.email.toLowerCase()));
      if (hit) acc = hit;
      else {                                                  // wiadomość przyszła na alias: odpowiedz z tego aliasu
        for (const a of state.accounts) for (const al of a.aliases || []) {
          if ([...msg.to, ...msg.cc].some(x => x.address.toLowerCase() === al.email.toLowerCase())) { acc = a; alias = al; }
        }
      }
    }
  }

  const fromOpts = [];
  for (const a of state.accounts) {
    fromOpts.push(h('option', { value: String(a.id) }, a.display_name ? `${a.display_name} <${a.email}>` : a.email));
    for (const al of a.aliases || []) fromOpts.push(h('option', { value: `${a.id}|${al.email}` }, `${al.name || a.display_name || ''} <${al.email}>`.trim()));
  }
  const fromSel = h('select', { 'aria-label': _('Od'), onchange: () => {
    const [id, email] = fromSel.value.split('|');
    acc = state.accounts.find(a => a.id === Number(id));
    alias = email ? (acc.aliases || []).find(x => x.email === email) || null : null;
    const old = editor.querySelector('.sig'); const s = sigNode(acc, alias);
    if (old && s) old.replaceWith(s); else if (old) old.remove(); else if (s) editor.append(s);
  } }, ...fromOpts);
  fromSel.value = alias ? `${acc.id}|${alias.email}` : String(acc.id);

  const toIn = h('input', { type: 'text', 'aria-label': _('Do'), value: toVal, autocomplete: 'off', spellcheck: 'false', maxlength: '5000' });
  const ccIn = h('input', { type: 'text', 'aria-label': _('DW'), value: ccVal, autocomplete: 'off', spellcheck: 'false', maxlength: '5000' });
  const bccIn = h('input', { type: 'text', 'aria-label': _('UDW'), autocomplete: 'off', spellcheck: 'false', maxlength: '5000' });
  const subjIn = h('input', { type: 'text', placeholder: _('Temat'), 'aria-label': _('Temat'), value: subject, maxlength: '900' });
  const ccRow = h('div', { class: `cf${ccVal ? '' : ' hidden'}` }, h('label', null, _('DW')), ccIn);
  const bccRow = h('div', { class: 'cf hidden' }, h('label', null, _('UDW')), bccIn);
  const editor = h('div', { class: 'editor', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': _('Treść wiadomości') });
  editor.append(h('div', null, h('br')));
  if (mode === 'new') { const s = sigNode(acc, alias); if (s) editor.append(h('br'), s); }
  else { const s = sigNode(acc, alias); if (s) editor.append(h('br'), s); editor.append(h('br'), quoteBlock(msg, mode)); }

  // Wklejanie tylko jako zwykły tekst (bez obcego HTML)
  editor.addEventListener('paste', e => {
    const files2 = [...(e.clipboardData?.files || [])];
    e.preventDefault();
    if (files2.length) { files2.forEach(addFile); return; }
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });
  editor.addEventListener('drop', e => { if (e.dataTransfer?.files?.length) { e.preventDefault(); [...e.dataTransfer.files].forEach(addFile); } });

  const attList = h('div', { class: 'compose-atts' });
  function addFile(f) { files.push(f); renderAtts(); }
  function renderAtts() {
    attList.replaceChildren(...files.map((f, i) => h('div', { class: 'a' }, h('span', null, `${f.name} (${fmtSize(f.size)})`),
      iconBtn('close', _('Usuń załącznik'), () => { files.splice(i, 1); renderAtts(); }, { class: 'icon-btn sm' }))));
    if (mode === 'forward' && msg.attachments.length) attList.prepend(h('div', { class: 'a' }, h('span', null, _("+ załączniki oryginału ({})", msg.attachments.length))));
  }
  renderAtts();
  const fileIn = h('input', { type: 'file', multiple: true, class: 'hidden', onchange: e => { [...e.target.files].forEach(addFile); e.target.value = ''; } });

  const fmt = (cmd, val) => () => { editor.focus(); document.execCommand(cmd, false, val); };
  const sendBtn = h('button', { class: 'send-btn', type: 'button', onclick: () => send() }, V(_('Wyślij'), 'Wyślij tę kurwę'));
  const newTitle = V(_('Nowa wiadomość'), 'Nowy pierdolony mail');
  const title = h('span', { class: 't' }, msg ? subject : newTitle);
  subjIn.addEventListener('input', () => { title.textContent = subjIn.value || newTitle; });

  const win = h('div', { class: 'compose', 'data-id': id, role: 'dialog', 'aria-label': _('Nowa wiadomość') },
    h('div', { class: 'compose-head', onclick: e => { if (!e.target.closest('button')) win.classList.toggle('min'); } }, title,
      iconBtn('minimize', _('Minimalizuj'), () => win.classList.toggle('min')),
      iconBtn('maximize', _('Pełny ekran'), () => { win.classList.remove('min'); win.classList.toggle('max'); }),
      iconBtn('close', _('Zapisz i zamknij'), () => win.remove())),
    h('div', { class: 'compose-fields' },
      fromOpts.length > 1 ? h('div', { class: 'cf' }, h('label', null, _('Od')), fromSel) : null,
      h('div', { class: 'cf' }, h('label', null, _('Do')), toIn,
        h('button', { class: 'link', type: 'button', onclick: () => { ccRow.classList.remove('hidden'); ccIn.focus(); } }, _('DW')),
        h('button', { class: 'link', type: 'button', onclick: () => { bccRow.classList.remove('hidden'); bccIn.focus(); } }, _('UDW'))),
      ccRow, bccRow, h('div', { class: 'cf' }, subjIn)),
    editor, attList,
    h('div', { class: 'compose-foot' }, sendBtn,
      h('div', { class: 'fmt' },
        iconBtn('bold', _('Pogrubienie (Ctrl+B)'), fmt('bold')), iconBtn('italic', _('Kursywa (Ctrl+I)'), fmt('italic')),
        iconBtn('underline', _('Podkreślenie (Ctrl+U)'), fmt('underline')),
        iconBtn('bullets', _('Lista punktowana'), fmt('insertUnorderedList')), iconBtn('numbers', _('Lista numerowana'), fmt('insertOrderedList')),
        iconBtn('quote', _('Cytat'), fmt('formatBlock', 'blockquote')),
        iconBtn('link', _('Wstaw link'), () => linkModal(editor)),
        iconBtn('clear_fmt', _('Usuń formatowanie'), fmt('removeFormat'))),
      iconBtn('attach', _('Załącz pliki'), () => fileIn.click()), fileIn,
      iconBtn('file', _('Szablony (szybkie odpowiedzi)'), e => templateMenu(e.currentTarget, acc, text => { editor.focus(); document.execCommand('insertText', false, text); })),
      h('div', { class: 'grow' }),
      iconBtn('delete', _('Odrzuć wersję roboczą'), () => win.remove())));

  win.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); }
    if (e.key === 'Escape') { e.stopPropagation(); win.classList.add('min'); }
  });
  dock.append(win);
  for (const inp of [toIn, ccIn, bccIn]) attachSuggest(inp, () => acc.id);
  (toIn.value ? editor : toIn).focus();
  if (toIn.value) { const r = document.createRange(); r.setStart(editor.firstChild, 0); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); }

  async function send(skipAttCheck = false) {
    if (sendBtn.disabled) return;
    if (!toIn.value.trim() && !ccIn.value.trim() && !bccIn.value.trim()) { toast(_('Podaj co najmniej jednego odbiorcę'), true); toIn.focus(); return; }
    if (!subjIn.value.trim() && !editor.innerText.trim()) { toast(_('Wiadomość jest pusta'), true); return; }
    const hasAtt = files.length > 0 || (mode === 'forward' && msg && msg.attachments.length > 0);
    if (!skipAttCheck && !hasAtt && mentionsAttachment(editor)) {
      modal(_('Brak załącznika'), h('div', null,
        h('p', null, _('W treści jest mowa o załączniku, ale żadnego nie dołączono. Wysłać mimo to?')),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => { closeModal(); fileIn.click(); } }, _('Dołącz plik')),
          h('button', { class: 'btn', type: 'button', onclick: closeModal }, _('Wróć do wiadomości')),
          h('button', { class: 'btn primary', type: 'button', onclick: () => { closeModal(); send(true); } }, _('Wyślij mimo to')))));
      return;
    }
    const fd = new FormData();
    if (alias) fd.append('from', alias.email);
    fd.append('to', toIn.value); fd.append('cc', ccIn.value); fd.append('bcc', bccIn.value);
    fd.append('subject', subjIn.value); fd.append('html', editor.innerHTML); fd.append('text', editor.innerText);
    if (msg && mode !== 'forward') {
      if (msg.messageId) { fd.append('inReplyTo', msg.messageId); fd.append('references', [...msg.references, msg.messageId].join(' ')); }
      if (acc.id === state.accountId) { fd.append('replyFolder', state.folder); fd.append('replyUid', msg.uid); }
    }
    if (msg && mode === 'forward' && msg.attachments.length && acc.id === state.accountId) { fd.append('fwdFolder', state.folder); fd.append('fwdUid', msg.uid); }
    for (const f of files) fd.append('attachments[]', f, f.name);
    sendBtn.disabled = true; sendBtn.textContent = V(_('Wysyłanie…'), 'Leci, kurwa…');
    win.classList.add('sending');                      // okno znika, ale zostaje w pamięci do chwili wysłania lub cofnięcia
    const secs = undoSeconds();
    const reopen = () => { win.classList.remove('sending', 'min'); sendBtn.disabled = false; sendBtn.textContent = V(_('Wyślij'), 'Wyślij tę kurwę'); };
    const go = async () => {
      try {
        await api('POST', `/api/accounts/${acc.id}/send`, fd);
        win.remove(); toast(V(_('Wiadomość wysłana.'), 'Poszło w pizdu. Wysłane.'));
        if (isRole('\\Sent') && !state.messageUid) loadList(true);
      } catch (err) {
        reopen(); toast(err.message, true);
      } finally { pendingSends--; }
    };
    pendingSends++;
    if (secs === 0) { go(); return; }
    undoBar(secs, () => { pendingSends--; reopen(); editor.focus(); }, go);
  }
}

function templateMenu(anchor, acc, insert) {
  const list = (acc.templates || []);
  popupMenu(anchor, list.length
    ? list.map(t => ({ label: t.name, icon: 'file', fn: () => insert(t.text) }))
    : [{ label: _('Brak szablonów. Dodaj je w ustawieniach skrzynki.'), icon: 'settings', fn: () => accountModal(acc) }], _('Szybkie odpowiedzi'));
}

function linkModal(editor) {
  const sel = getSelection(); const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  const url = h('input', { type: 'url', placeholder: 'https://', required: true, maxlength: '2000' });
  modal(_('Wstaw link'), h('form', { onsubmit: e => {
    e.preventDefault();
    let u = url.value.trim();
    if (!/^(https?:|mailto:)/i.test(u)) u = 'https://' + u;
    closeModal(); editor.focus();
    if (range) { sel.removeAllRanges(); sel.addRange(range); }
    if (range && !range.collapsed) document.execCommand('createLink', false, u);
    else document.execCommand('insertHTML', false, `<a href="${u.replace(/[&"<>]/g, c => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' }[c]))}">${u.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</a>`);
  } }, h('label', { class: 'field' }, h('span', null, _('Adres')), url),
  h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeModal }, _('Anuluj')), h('button', { class: 'btn primary' }, 'OK'))));
  url.focus();
}

// ------------------------------------------------------------------ modale
function modal(title, content) {
  const bg = h('div', { class: 'modal-bg', onmousedown: e => { if (e.target === bg) closeModal(); } },
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h3', null, title), content));
  $('#modalRoot').replaceChildren(bg);
}
function closeModal() { $('#modalRoot').replaceChildren(); }

function accountModal(acc = null) {
  const v = acc || { email: '', display_name: '', save_sent: 1, signature: '' };
  const err = h('p', { class: 'error', role: 'alert' });
  const domains = (state.me && state.me.mailDomains) || [];
  const server = (state.me && state.me.mailServer) || '';
  let emailField = null;
  if (!acc) {
    if (domains.length) {
      const local = h('input', { name: 'local', required: true, maxlength: '64', placeholder: _('np. jan'), autocomplete: 'off' });
      const dom = h('select', { name: 'domain', 'aria-label': _('Domena') }, ...domains.map(d => h('option', { value: d }, '@' + d)));
      emailField = h('div', { class: 'field' }, h('span', null, _('Adres e-mail (tylko domeny z Twojego serwera)')), h('div', { class: 'email-split' }, local, dom));
    } else {
      emailField = h('label', { class: 'field' }, h('span', null, _('Adres e-mail')), h('input', { name: 'email', type: 'email', required: true, maxlength: '254', placeholder: 'ja@mojadomena.pl' }));
    }
  }
  const sigEditor = h('div', { class: 'sig-editor', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': _('Podpis') });
  if (acc && acc.signature) sigEditor.append(...safeFragment(acc.signature));
  sigEditor.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  const sfmt = (cmd, val) => () => { sigEditor.focus(); document.execCommand(cmd, false, val); };
  const logoIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif', class: 'hidden', onchange: e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 300 * 1024) { err.textContent = _('Logo może mieć maksymalnie 300 KB.'); return; }
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 200 / img.width, 80 / img.height);
        sigEditor.focus();
        const el = h('img', { src: r.result, alt: 'logo', width: String(Math.round(img.width * scale)), height: String(Math.round(img.height * scale)) });
        sigEditor.append(h('br'), el);
      };
      img.src = r.result;
    };
    r.readAsDataURL(f);
  } });
  const sigLink = () => {
    const sel = getSelection(); const range = sel.rangeCount && sigEditor.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    const urlIn = h('input', { type: 'url', placeholder: 'https://', maxlength: '2000', 'aria-label': _('Adres linku') });
    const row = h('div', { class: 'sig-link' }, urlIn, h('button', { class: 'btn', type: 'button', onclick: () => {
      let href = urlIn.value.trim(); if (!href) { row.remove(); return; }
      if (!/^(https?:|mailto:)/i.test(href)) href = 'https://' + href;
      if (range && !range.collapsed) { sigEditor.focus(); getSelection().removeAllRanges(); getSelection().addRange(range); document.execCommand('createLink', false, href); }
      else sigEditor.append(' ', h('a', { href }, href));
      row.remove();
    } }, _('Wstaw')));
    sigEditor.before(row); urlIn.focus();
  };
  const sigBlock = acc ? h('div', { class: 'field' }, h('span', null, _('Podpis (stopka) dodawany do nowych wiadomości i odpowiedzi')),
    h('div', { class: 'sig-toolbar' },
      iconBtn('bold', _('Pogrubienie'), sfmt('bold'), { class: 'icon-btn sm' }), iconBtn('italic', _('Kursywa'), sfmt('italic'), { class: 'icon-btn sm' }),
      iconBtn('underline', _('Podkreślenie'), sfmt('underline'), { class: 'icon-btn sm' }),
      iconBtn('link', _('Wstaw link'), sigLink, { class: 'icon-btn sm' }),
      iconBtn('image', _('Dodaj logo (PNG/JPG, maks. 300 KB)'), () => logoIn.click(), { class: 'icon-btn sm' }), logoIn,
      iconBtn('clear_fmt', _('Usuń formatowanie'), sfmt('removeFormat'), { class: 'icon-btn sm' })),
    sigEditor) : null;
  // aliasy nadawcy i szablony: edytowane na liście, zapisywane razem z resztą ustawień
  const aliasState = acc ? (acc.aliases || []).map(a => ({ email: a.email, name: a.name || '', sig: a.sig || '' })) : [];
  const tplState = acc ? (acc.templates || []).map(t => ({ name: t.name, text: t.text })) : [];
  const aliasRows = h('div', { class: 'rows' }), tplRows = h('div', { class: 'rows' });
  const renderAliases = () => aliasRows.replaceChildren(...aliasState.map((a, i) => h('div', { class: 'row-edit' },
    h('input', { value: a.email, placeholder: _('np. kontakt@twojadomena.pl'), 'aria-label': _('Adres aliasu'), maxlength: '254', oninput: e => { a.email = e.target.value; } }),
    h('input', { value: a.name, placeholder: _('Nazwa nadawcy (opcjonalnie)'), 'aria-label': _('Nazwa nadawcy aliasu'), maxlength: '120', oninput: e => { a.name = e.target.value; } }),
    h('textarea', { rows: '2', placeholder: _('Podpis dla tego adresu (opcjonalnie, czysty tekst)'), 'aria-label': _('Podpis aliasu'), maxlength: '1000', oninput: e => { a.sig = e.target.value; } }, a.sig),
    iconBtn('close', _('Usuń alias'), () => { aliasState.splice(i, 1); renderAliases(); }, { class: 'icon-btn sm' }))));
  const renderTpls = () => tplRows.replaceChildren(...tplState.map((t, i) => h('div', { class: 'row-edit' },
    h('input', { value: t.name, placeholder: _('Nazwa szablonu, np. Cennik sesji'), 'aria-label': _('Nazwa szablonu'), maxlength: '60', oninput: e => { t.name = e.target.value; } }),
    h('textarea', { rows: '3', placeholder: _('Treść wstawiana do wiadomości (czysty tekst)'), 'aria-label': _('Treść szablonu'), maxlength: '5000', oninput: e => { t.text = e.target.value; } }, t.text),
    iconBtn('close', _('Usuń szablon'), () => { tplState.splice(i, 1); renderTpls(); }, { class: 'icon-btn sm' }))));
  renderAliases(); renderTpls();
  const aliasBlock = acc ? h('div', { class: 'field' }, h('span', null, _('Dodatkowe adresy nadawcy (aliasy z Twojej domeny, np. kontakt@)')), aliasRows,
    h('button', { class: 'btn', type: 'button', onclick: () => { if (aliasState.length < 10) { aliasState.push({ email: '', name: '', sig: '' }); renderAliases(); } } }, _('+ Dodaj alias')),
    h('p', { class: 'muted small' }, _('Alias musi istnieć na serwerze poczty (jako alias lub przekierowanie w DirectAdmin). Wiadomość wychodzi z Twojej skrzynki, z nagłówkiem „Od” ustawionym na alias.'))) : null;
  const tplBlock = acc ? h('div', { class: 'field' }, h('span', null, _('Szablony (szybkie odpowiedzi) wstawiane w oknie pisania')), tplRows,
    h('button', { class: 'btn', type: 'button', onclick: () => { if (tplState.length < 30) { tplState.push({ name: '', text: '' }); renderTpls(); } } }, _('+ Dodaj szablon'))) : null;
  const totpField = h('label', { class: 'field hidden', id: 'accTotp' }, h('span', null, _('Kod 2FA tej skrzynki')), h('input', { name: 'totp', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7' }));
  const form = h('form', { autocomplete: 'off' },
    acc ? h('p', { class: 'muted' }, acc.email) : emailField,
    acc ? null : h('label', { class: 'field' }, h('span', null, _('Hasło do skrzynki')), h('input', { name: 'password', type: 'password', autocomplete: 'new-password', required: true, maxlength: '1000' })),
    acc ? null : totpField,
    acc ? null : h('p', { class: 'note' }, icon('lock'), _(" Serwer poczty: {}. Hasło jest przechowywane tylko na czas tej sesji (zaszyfrowane, w ciasteczku jest klucz). Po wylogowaniu trzeba dodać skrzynkę ponownie.", server || 'nieustawiony')),
    acc ? h('label', { class: 'field' }, h('span', null, _('Twoje imię i nazwisko (widoczne dla odbiorców)')), h('input', { name: 'display_name', maxlength: '120', value: v.display_name || '' })) : null,
    acc ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'save_sent', checked: !!v.save_sent }), _('Zapisuj kopie wysłanych w folderze „Wysłane”')) : null,
    acc ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: threadsOn(), onchange: e => {
      localStorageSet('jmail.threads', e.target.checked ? '1' : '0'); if (state.messageUid == null) loadList(true);
    } }), _('Grupuj wiadomości w wątki (w tej przeglądarce)')) : null,
    acc ? h('label', { class: 'field' }, h('span', null, _('Cofnij wysyłanie (w tej przeglądarce)')),
      h('select', { name: 'undo', onchange: e => localStorageSet('jmail.undo', e.target.value) },
        ...UNDO_CHOICES.map(n => h('option', { value: String(n), selected: n === undoSeconds() }, n === 0 ? _('Wyłączone, wysyłaj od razu') : _("{} sekund", n))))) : null,
    sigBlock, aliasBlock, tplBlock,
    err,
    h('div', { class: 'actions' },
      acc && !acc.primary ? h('button', { class: 'btn danger left', type: 'button', onclick: () => removeAccount(acc) }, _('Odłącz skrzynkę')) : null,
      h('button', { class: 'btn', type: 'button', onclick: closeModal }, _('Anuluj')),
      h('button', { class: 'btn primary', type: 'submit' }, acc ? _('Zapisz') : _('Dodaj'))));
  form.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = _('Sprawdzam połączenie…');
    try {
      let saved;
      if (acc) {
        saved = await api('PUT', `/api/accounts/${acc.id}`, { display_name: form.display_name.value, save_sent: form.save_sent.checked, signature: sigEditor.innerHTML,
          aliases: aliasState.filter(a => a.email.trim()).map(a => ({ email: a.email.trim(), name: a.name.trim(), sig: a.sig })),
          templates: tplState.filter(t => t.name.trim() || t.text.trim()).map(t => ({ name: t.name.trim(), text: t.text })) });
      } else {
        const email = form.local ? `${form.local.value.trim()}@${form.domain.value}` : form.email.value.trim();
        saved = await api('POST', '/api/accounts', { email, password: form.password.value, totp: form.totp.value || undefined });
      }
      closeModal(); await loadAccounts();
      toast(acc ? _('Zapisano ustawienia.') : _('Skrzynka dodana na czas tej sesji.'));
      if (!acc) go({ accountId: saved.id, folder: 'INBOX' }); else { renderSidebar(); }
    } catch (ex) {
      err.textContent = ex.message;
      if (ex.data && ex.data.needTotp) { totpField.classList.remove('hidden'); form.totp.focus(); }
    }
    finally { btn.disabled = false; btn.textContent = acc ? _('Zapisz') : _('Dodaj'); }
  });
  modal(acc ? _("Ustawienia: {}", acc.email) : _('Dodaj skrzynkę'), form);
  if (!acc) (form.local || form.email).focus();
}

function removeAccount(acc) {
  modal(_('Odłączyć skrzynkę?'), h('div', null,
    h('p', null, _("Skrzynka {} zostanie odłączona od tej sesji. Wiadomości na serwerze pocztowym NIE zostaną usunięte.", acc.email)),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: closeModal }, _('Anuluj')),
      h('button', { class: 'btn danger', onclick: async () => {
        try {
          await api('DELETE', `/api/accounts/${acc.id}`); closeModal(); await loadAccounts();
          state.accountId = null; state.folders = []; toast(_('Skrzynka odłączona.')); location.hash = '#/'; route();
        } catch (e) { toast(e.message, true); }
      } }, _('Odłącz')))));
}

// ------------------------------------------------------------------ konto: 2FA i sesje
function pwField(name, label, auto = 'current-password') {
  return h('label', { class: 'field' }, h('span', null, label), h('input', { name, type: 'password', required: true, maxlength: '1000', autocomplete: auto }));
}

function securityModal() {
  const err = h('p', { class: 'error', role: 'alert' });
  const twofaBox = h('div');
  const render2fa = () => {
    if (state.me.twofa) {
      twofaBox.replaceChildren(h('h4', null, _('Logowanie dwuetapowe')), h('p', { class: 'ok-text' }, _('✓ Włączone')),
        h('form', { onsubmit: async e => {
          e.preventDefault(); err.textContent = '';
          try { await api('POST', '/api/me/2fa/disable', { password: e.target.password.value }); state.me.twofa = false; render2fa(); toast(_('2FA wyłączone.')); }
          catch (ex) { err.textContent = ex.message; }
        } }, pwField('password', _('Hasło skrzynki (aby wyłączyć)')), h('div', { class: 'actions' }, h('button', { class: 'btn danger' }, _('Wyłącz 2FA')))));
    } else {
      twofaBox.replaceChildren(h('h4', null, _('Logowanie dwuetapowe')),
        h('p', { class: 'muted' }, _('Dotyczy skrzynki, którą się zalogowałeś. Po włączeniu przy logowaniu (i przy dodawaniu tej skrzynki jako dodatkowej) podasz też 6-cyfrowy kod z aplikacji (Google Authenticator, Aegis, 1Password, Bitwarden…).')),
        h('form', { onsubmit: async e => {
          e.preventDefault(); err.textContent = '';
          try {
            const r = await api('POST', '/api/me/2fa/start', { password: e.target.password.value });
            const code = h('input', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', required: true, maxlength: '7', placeholder: '123456' });
            twofaBox.replaceChildren(h('h4', null, _('Zeskanuj kod w aplikacji')),
              h('img', { src: r.qr, alt: _('Kod QR'), width: '200', height: '200', class: 'qr' }),
              h('p', { class: 'muted' }, _('Albo wpisz ręcznie: '), h('code', null, r.secret)),
              h('form', { onsubmit: async ev => {
                ev.preventDefault(); err.textContent = '';
                try { await api('POST', '/api/me/2fa/confirm', { code: code.value }); state.me.twofa = true; render2fa(); toast(_('2FA włączone.')); }
                catch (ex) { err.textContent = ex.message; }
              } }, h('label', { class: 'field' }, h('span', null, _('Kod z aplikacji')), code), h('div', { class: 'actions' }, h('button', { class: 'btn primary' }, _('Potwierdź')))));
            code.focus();
          } catch (ex) { err.textContent = ex.message; }
        } }, pwField('password', _('Hasło skrzynki (aby włączyć)')), h('div', { class: 'actions' }, h('button', { class: 'btn primary' }, _('Włącz 2FA')))));
    }
  };
  render2fa();
  const everywhere = h('div', null, h('h4', null, _('Sesje')),
    h('p', { class: 'muted' }, _('Wylogowuje tę skrzynkę na wszystkich urządzeniach (także tutaj).')),
    h('div', { class: 'actions' }, h('button', { class: 'btn danger', onclick: async () => {
      try { await api('POST', '/api/logout', { everywhere: true }); } catch { /* */ }
      closeModal(); showLogin();
    } }, _('Wyloguj ze wszystkich urządzeń'))));
  modal(_('Logowanie dwuetapowe i sesje'), h('div', { class: 'stack' }, err, twofaBox, h('hr'), everywhere,
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: closeModal }, _('Zamknij')))));
}

// ------------------------------------------------------------------ tryb wulgarny (tylko napisy interfejsu; ostrzeżenia bezpieczeństwa zostają czytelne)
function applyStaticLabels() {
  $('#searchInput').placeholder = V(_('Przeszukaj pocztę'), 'Przeszukaj tę skurwolską pocztę');
  const cb = $('#composeBtn'); cb.lastChild.textContent = V(_('Utwórz'), 'Utwórz jebany mail');
  $('#loginView h1').textContent = V(_('Zaloguj się'), 'Zaloguj się, kurwa');
  document.body.classList.toggle('vulgar', state.vulgar);
}
function setVulgar(on) {
  state.vulgar = on;
  try { localStorage.setItem('jmail.vulgar', on ? '1' : '0'); } catch { /* */ }
  applyStaticLabels();
  renderSidebar();
  if (state.messageUid && state.current) openMessage(state.messageUid); else if (state.list) renderList();
  toast(on ? 'Tryb wulgarny włączony. Kurwa, nareszcie.' : _('Tryb wulgarny wyłączony.'));
}

// ------------------------------------------------------------------ górny pasek
$('#searchForm').addEventListener('submit', e => { e.preventDefault(); go({ q: $('#searchInput').value.trim(), page: 1 }); });
$('#searchClear').addEventListener('click', () => { $('#searchInput').value = ''; go({ q: '', page: 1 }); });
$('#searchInput').addEventListener('input', e => $('#searchClear').classList.toggle('hidden', !e.target.value));
$('#composeBtn').addEventListener('click', () => openCompose());
$('#settingsBtn').addEventListener('click', () => { const a = currentAccount(); a ? accountModal(a) : accountModal(); });
$('#scrim').addEventListener('click', () => $('#appView').classList.remove('drawer'));
$('#menuBtn').addEventListener('click', () => {
  const app = $('#appView');
  if (matchMedia('(max-width: 860px)').matches) app.classList.toggle('drawer'); else app.classList.toggle('collapsed');
});
$('#userBtn').addEventListener('click', e => accountMenu(e.currentTarget));

// skróty klawiszowe w stylu Gmaila
document.addEventListener('keydown', e => {
  if (!state.me || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest('input, textarea, select, [contenteditable]') || $('#modalRoot').children.length) {
    if (e.key === 'Escape') { closeModal(); $('#menuRoot').replaceChildren(); }
    return;
  }
  const m = state.current && state.messageUid ? state.current : null;
  switch (e.key) {
    case 'c': e.preventDefault(); openCompose(); break;
    case '/': e.preventDefault(); $('#searchInput').focus(); break;
    case 'Escape': if (state.messageUid) backToList(); $('#menuRoot').replaceChildren(); break;
    case 'r': if (m) { e.preventDefault(); openCompose({ mode: 'reply', msg: m }); } break;
    case 'a': if (m) { e.preventDefault(); openCompose({ mode: 'replyAll', msg: m }); } break;
    case 'f': if (m) { e.preventDefault(); openCompose({ mode: 'forward', msg: m }); } break;
    case 'e': if (m) moveUids([m.uid], 'archive'); else if (state.selected.size) moveUids([...state.selected], 'archive'); break;
    case '#': if (m) moveUids([m.uid], 'trash'); else if (state.selected.size) moveUids([...state.selected], 'trash'); break;
  }
});

// automatyczne odświeżanie
setInterval(() => {
  if (!state.me || document.hidden || !state.accountId) return;
  loadFolders();
  if (!state.messageUid && !state.selected.size && state.page === 1 && !$('#menuRoot').children.length) loadList(true);
}, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.me && state.accountId) { loadFolders(); if (!state.messageUid) loadList(true); } });

// ------------------------------------------------------------------ PWA
addEventListener('beforeinstallprompt', e => { e.preventDefault(); state.installPrompt = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

translateStatic(document.body);
for (const card of document.querySelectorAll('#loginForm, .setup-card')) card.append(h('div', { class: 'lang-row' }, langPicker()));
hydrateIcons(document);
applyStaticLabels();
start().then(() => { if (!state.me && $('#setupView').classList.contains('hidden')) showLogin(); });
