'use strict';

/* ---------- Daten ---------- */

const STORAGE_KEY = 'makros-v1';
const MEALS = [
  { id: 'breakfast', name: 'Frühstück', icon: '☕️' },
  { id: 'lunch', name: 'Mittagessen', icon: '🥗' },
  { id: 'dinner', name: 'Abendessen', icon: '🍝' },
  { id: 'snacks', name: 'Snacks', icon: '🍎' },
];
const DEFAULT_GOALS = { kcal: 2200, p: 150, c: 230, f: 75 };

function normalizeState(s = {}) {
  return {
    goals: { ...DEFAULT_GOALS, ...s.goals },
    weekGoalsOn: !!s.weekGoalsOn,
    weekGoals: s.weekGoals || {},          // Wochentag (0 = Sonntag) -> Ziele
    days: s.days || {},
    foods: s.foods || {},
    water: s.water || {},                  // Datum -> ml
    waterGoal: s.waterGoal || 2500,
    glass: s.glass || 250,
    mealNames: s.mealNames || {},
    templates: s.templates || [],          // gespeicherte Mahlzeit-Vorlagen
    weights: s.weights || {},              // Datum -> kg
    haptics: s.haptics !== false,
    scanMode: s.scanMode === 'photo' ? 'photo' : 'live',
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch (e) { console.error(e); }
  return normalizeState();
}
function goalsFor(date) {
  if (state.weekGoalsOn) {
    const g = state.weekGoals[date.getDay()];
    if (g) return { ...state.goals, ...g };
  }
  return state.goals;
}
function mealName(id) {
  return (state.mealNames[id] || '').trim() || MEALS.find(m => m.id === id).name;
}
let state = loadState();
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    toast('Speichern fehlgeschlagen. Ist der Speicher voll?');
  }
}

/* ---------- Hilfsfunktionen ---------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function parseNum(v) {
  if (v === null || v === undefined) return NaN;
  return parseFloat(String(v).replace(',', '.'));
}
function round(n, d = 0) {
  const f = 10 ** d;
  return Math.round((n + Number.EPSILON) * f) / f;
}
function fmt(n, d = 0) {
  return round(n, d).toLocaleString('de-DE', { maximumFractionDigits: d });
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function calc(per100, grams) {
  const k = grams / 100;
  return { kcal: per100.kcal * k, p: per100.p * k, c: per100.c * k, f: per100.f * k };
}
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c !== null && c !== undefined) node.append(c);
  return node;
}
let toastTimer;
function toast(msg, actionLabel, action) {
  const t = $('#toast');
  t.replaceChildren(el('span', {}, msg));
  if (actionLabel) {
    t.append(el('button', { class: 'toast-action', onclick: () => { t.hidden = true; action(); } }, actionLabel));
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, actionLabel ? 5000 : 2600);
}
function defaultMeal() {
  const h = new Date().getHours();
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h >= 17 && h < 22) return 'dinner';
  return 'snacks';
}

/* ---------- Tagesansicht ---------- */

let currentDate = new Date();
currentDate.setHours(12, 0, 0, 0);

function dayEntries(key = dateKey(currentDate)) {
  return state.days[key] || [];
}

function dayLabel(d) {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const diff = Math.round((d - today) / 86400000);
  if (diff === 0) return 'Heute';
  if (diff === -1) return 'Gestern';
  if (diff === 1) return 'Morgen';
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
}

function render() {
  $('#dayLabel').textContent = dayLabel(currentDate);
  const entries = dayEntries();
  const total = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const e of entries) {
    const v = calc(e.per100, e.grams);
    total.kcal += v.kcal; total.p += v.p; total.c += v.c; total.f += v.f;
  }
  const g = goalsFor(currentDate);

  // Ring
  const ring = $('#kcalRing');
  const circ = 2 * Math.PI * 52;
  const ratio = g.kcal > 0 ? Math.min(total.kcal / g.kcal, 1) : 0;
  ring.style.strokeDasharray = circ;
  ring.style.strokeDashoffset = circ * (1 - ratio);
  const left = g.kcal - total.kcal;
  ring.classList.toggle('over', left < 0);
  $('#kcalLeft').textContent = fmt(Math.abs(left));
  $('#kcalLeftLabel').textContent = left < 0 ? 'kcal zu viel' : 'kcal übrig';
  $('#kcalLine').textContent = `${fmt(total.kcal)} / ${fmt(g.kcal)} kcal gegessen`;

  for (const m of ['p', 'c', 'f']) {
    $(`#${m}Val`).textContent = `${fmt(total[m])} / ${fmt(g[m])} g`;
    const bar = $(`#${m}Bar`);
    bar.style.width = (g[m] > 0 ? Math.min(total[m] / g[m], 1) * 100 : 0) + '%';
    bar.classList.toggle('over', g[m] > 0 && total[m] > g[m] * 1.05);
  }

  renderWater();
  if (window.Scene) Scene.setProgress(g.kcal > 0 ? total.kcal / g.kcal : null);
  if (typeof renderExtras === 'function') renderExtras(total, g);

  // Mahlzeiten
  const wrap = $('#meals');
  wrap.replaceChildren();
  for (const meal of MEALS) {
    const items = entries.filter(e => e.meal === meal.id);
    const kcal = items.reduce((s, e) => s + calc(e.per100, e.grams).kcal, 0);
    const list = el('ul', { class: 'entries' });
    for (const e of items) {
      const v = calc(e.per100, e.grams);
      const inner = el('div', { class: 'entry-inner' },
        el('div', { style: 'min-width:0' },
          el('div', { class: 'entry-name' }, e.name),
          el('div', { class: 'entry-sub' },
            `${fmt(e.grams)} g · E ${fmt(v.p, 1)} · K ${fmt(v.c, 1)} · F ${fmt(v.f, 1)}`)),
        el('div', { class: 'entry-kcal' }, `${fmt(v.kcal)} kcal`));
      const li = el('li', { class: 'entry' },
        el('button', { class: 'entry-delete', 'aria-label': `${e.name} löschen`, onclick: () => deleteEntry(e.id) }, 'Löschen'),
        inner);
      enableSwipe(li, inner, () => openEdit(e), () => deleteEntry(e.id));
      list.append(li);
    }
    wrap.append(el('section', { class: 'card meal' },
      el('div', { class: 'meal-head' },
        el('span', { class: 'meal-icon', 'aria-hidden': 'true' }, meal.icon),
        el('span', { class: 'meal-title' }, mealName(meal.id)),
        el('span', { class: 'meal-kcal' }, items.length ? `${fmt(kcal)} kcal` : ''),
        el('button', { class: 'more-btn', 'aria-label': `Optionen für ${mealName(meal.id)}`, onclick: () => mealMenu(meal.id) }, '⋯'),
        el('button', { class: 'add-btn', 'aria-label': `${mealName(meal.id)} hinzufügen`, onclick: () => openAdd(meal.id) }, '+')),
      items.length ? list : el('div', { class: 'empty' }, 'Noch nichts eingetragen')));
  }
}

$('#prevDay').addEventListener('click', () => { currentDate.setDate(currentDate.getDate() - 1); render(); });
$('#nextDay').addEventListener('click', () => { currentDate.setDate(currentDate.getDate() + 1); render(); });
$('#dayLabel').addEventListener('click', () => { currentDate = new Date(); currentDate.setHours(12, 0, 0, 0); render(); });

/* ---------- Sheets ---------- */

function openSheet(id) { $(id).hidden = false; document.body.style.overflow = 'hidden'; }
function closeSheet(id) {
  $(id).hidden = true;
  if ($$('.sheet-backdrop').every(s => s.hidden)) document.body.style.overflow = '';
  if (id === '#addSheet') { stopScanner(); if (typeof onAddSheetClosed === 'function') onAddSheetClosed(); }
}
for (const sheet of $$('.sheet-backdrop')) {
  sheet.addEventListener('click', (ev) => {
    if (ev.target === sheet || ev.target.closest('[data-close]')) closeSheet('#' + sheet.id);
  });
}

/* ---------- Hinzufügen ---------- */

let targetMeal = 'breakfast';
let activeTab = 'scan';

function openAdd(mealId) {
  targetMeal = mealId || defaultMeal();
  $('#addTitle').textContent = addMode === 'recipe' ? 'Zutat fürs Rezept' : `${mealName(targetMeal)}: hinzufügen`;
  openSheet('#addSheet');
  switchTab(activeTab);
}

function switchTab(tab) {
  activeTab = tab;
  for (const t of $$('[role=tablist] .tab')) t.classList.toggle('active', t.dataset.tab === tab);
  for (const p of $$('.tab-panel')) p.hidden = p.dataset.panel !== tab;
  if (tab === 'scan') startScanner(); else stopScanner();
  if (tab === 'search') { renderSearch(); }
  if (tab === 'photo') updatePhotoUI();
  if (tab === 'favs') renderFavs();
}
for (const t of $$('[role=tablist] .tab')) t.addEventListener('click', () => switchTab(t.dataset.tab));

/* Scanner */
let scanner = null;
let scanning = false;
let lookupBusy = false;

// Kamera wird beim Schließen nur pausiert und erst nach 2 Minuten wirklich beendet.
// So fragt iOS innerhalb einer Sitzung nicht bei jedem Scan erneut nach der Erlaubnis.
let scanIdleTimer = null;
const SCAN_PAUSED = 3;
function applyScanMode() {
  const photo = state.scanMode === 'photo';
  $('.scanner-wrap').hidden = photo;
  const btn = $('.photo-barcode');
  btn.classList.toggle('primary', photo);
  btn.childNodes[0].textContent = photo ? '📷 Barcode fotografieren' : '📷 Barcode stattdessen fotografieren';
}
async function startScanner() {
  applyScanMode();
  clearTimeout(scanIdleTimer);
  if (state.scanMode === 'photo') {
    $('#scanHint').textContent = 'Die iPhone-Kamera öffnet sich, ohne dass nach einer Erlaubnis gefragt wird. Das Handy darfst du dabei beliebig halten.';
    return;
  }
  if (scanning) return;
  if (scanner && scanner.getState && scanner.getState() === SCAN_PAUSED) {
    try { scanner.resume(); scanning = true; $('#scanHint').textContent = 'Halte das iPhone etwa 20 bis 30 cm vom Barcode weg. Der Zoom gleicht das aus.'; return; } catch (e) { /* neu starten */ }
  }
  if (typeof Html5Qrcode === 'undefined') {
    $('#scanHint').textContent = 'Scanner konnte nicht geladen werden. Tippe den Barcode unten ein.';
    return;
  }
  const F = Html5QrcodeSupportedFormats;
  if (!scanner) {
    scanner = new Html5Qrcode('scanner', {
      formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E],
      useBarCodeDetectorIfSupported: true,
      verbose: false,
    });
  }
  scanning = true;
  $('#scanHint').textContent = 'Halte das iPhone etwa 20 bis 30 cm vom Barcode weg. Der Zoom gleicht das aus.';
  try {
    await scanner.start(
      { facingMode: 'environment' },
      {
        fps: 15,
        qrbox: (w, h) => ({ width: Math.min(w * 0.85, 320), height: Math.min(h * 0.45, 160) }),
        videoConstraints: {
          facingMode: 'environment',
          width: { ideal: 1920 }, height: { ideal: 1080 },
          advanced: [{ focusMode: 'continuous' }],
        },
      },
      onScan,
      () => {}
    );
    await applyZoom(currentZoom);
  } catch (e) {
    scanning = false;
    console.error(e);
    $('#scanHint').textContent = 'Kein Kamerazugriff. Erlaube die Kamera in Safari oder tippe den Barcode ein.';
  }
}
// Viele iPhones stellen auf kurze Distanz nicht scharf. Mit Zoom kann man weiter weg bleiben.
let currentZoom = 2;
async function applyZoom(z) {
  const btn = $('#zoomBtn');
  try {
    const caps = scanner.getRunningTrackCapabilities ? scanner.getRunningTrackCapabilities() : {};
    if (!caps.zoom) { btn.hidden = true; return; }
    const zoom = Math.min(Math.max(z, caps.zoom.min || 1), caps.zoom.max || z);
    await scanner.applyVideoConstraints({ advanced: [{ zoom }] });
    currentZoom = zoom;
    btn.hidden = false;
    btn.textContent = `Zoom ${fmt(zoom, 1)}×`;
  } catch (e) {
    console.warn('Zoom nicht möglich', e);
    btn.hidden = true;
  }
}
$('#zoomBtn').addEventListener('click', () => applyZoom(currentZoom >= 3 ? 1 : currentZoom + 1));

async function stopScanner(hard) {
  clearTimeout(scanIdleTimer);
  if (!scanner) return;
  const st = scanner.getState ? scanner.getState() : 0;
  if (!hard && scanning) {
    scanning = false;
    try { scanner.pause(true); } catch (e) { /* egal */ }
    scanIdleTimer = setTimeout(() => stopScanner(true), 120000);
    return;
  }
  if (hard && (scanning || st === SCAN_PAUSED)) {
    scanning = false;
    try { await scanner.stop(); } catch (e) { /* schon gestoppt */ }
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopScanner(true); });
async function onScan(code) {
  if (lookupBusy) return;
  lookupBusy = true;
  if (navigator.vibrate) navigator.vibrate(40);
  await stopScanner();
  lookupBarcode(code);
}

// Barcode als Foto: die normale Kamera-App fokussiert besser als der Live-Scanner.
let fileScanner = null;
$('#barcodePhotoInput').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  await stopScanner();
  lookupBusy = true;
  $('#scanHint').textContent = 'Lese Barcode aus dem Foto …';
  try {
    let code = null;
    try {
      if (!fileScanner) fileScanner = new Html5Qrcode('fileScanTmp', { verbose: false });
      code = await fileScanner.scanFile(file, false);
    } catch (e) { /* Strichcode nicht lesbar, dann Ziffern lesen */ }
    if (!code && getApiKey()) {
      $('#scanHint').textContent = 'Strichcode unscharf. Lese die Ziffern darunter …';
      const jpeg = (await loadImageAsJpeg(file, 1600)).split(',')[1];
      const r = await callClaude([
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg } },
        { type: 'text', text: 'Auf dem Foto ist ein Produkt-Barcode (EAN). Lies die Ziffernfolge, die unter dem Strichcode gedruckt ist, vollständig ab. Gib nur Ziffern zurück. Wenn du sie nicht sicher lesen kannst, gib einen leeren Text zurück.' },
      ], { type: 'object', properties: { digits: { type: 'string' } }, required: ['digits'], additionalProperties: false });
      code = String(r.digits || '').replace(/\D/g, '');
    }
    lookupBusy = false;
    if (code && code.length >= 8) {
      $('#barcodeInput').value = code;
      lookupBarcode(code);
    } else {
      $('#scanHint').textContent = getApiKey()
        ? 'Barcode nicht lesbar. Tippe die Ziffern unten ein.'
        : 'Strichcode nicht lesbar. Tippe die Ziffern unten ein, oder hinterlege einen API-Schlüssel, dann liest die App die Ziffern vom Foto.';
    }
  } catch (e) {
    lookupBusy = false;
    console.error(e);
    $('#scanHint').textContent = e.message || 'Fehler beim Lesen des Fotos.';
  }
});

$('#barcodeForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const code = $('#barcodeInput').value.replace(/\D/g, '');
  if (code.length < 8) { toast('Bitte einen gültigen Barcode eingeben.'); return; }
  stopScanner();
  lookupBarcode(code);
});

async function lookupBarcode(code) {
  lookupBusy = true;
  $('#scanHint').textContent = `Suche ${code} …`;
  try {
    // Schon mal gegessen? Dann direkt aus dem lokalen Speicher.
    const known = state.foods['bc:' + code];
    if (known) { openAmount(known); return; }

    const fields = 'product_name,product_name_de,brands,nutriments,serving_quantity,image_front_small_url,categories_tags';
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`);
    if (res.status === 404) throw new Error('notfound');
    if (!res.ok) throw new Error('http ' + res.status);
    const data = await res.json();
    if (data.status !== 1 || !data.product) throw new Error('notfound');
    const food = foodFromOFF(code, data.product);
    if (!food) throw new Error('nonutrients');
    openAmount(food);
  } catch (e) {
    console.error(e);
    const msg = e.message === 'notfound'
      ? 'Produkt nicht gefunden. Trag es unter „Manuell“ ein.'
      : e.message === 'nonutrients'
        ? 'Zu diesem Produkt fehlen Nährwerte. Trag es unter „Manuell“ ein.'
        : 'Keine Verbindung zu Open Food Facts. Bist du online?';
    toast(msg);
    $('#scanHint').textContent = msg;
    if (e.message === 'notfound' || e.message === 'nonutrients') {
      switchTab('manual');
      $('#manualForm').dataset.barcode = code;
    } else if (!$('#addSheet').hidden && activeTab === 'scan') {
      setTimeout(startScanner, 1500);
    }
  } finally {
    lookupBusy = false;
  }
}

function foodFromOFF(code, p) {
  const n = p.nutriments || {};
  let kcal = parseNum(n['energy-kcal_100g']);
  if (isNaN(kcal)) {
    const kj = parseNum(n['energy-kj_100g'] ?? n['energy_100g']);
    if (!isNaN(kj)) kcal = kj / 4.184;
  }
  const pr = parseNum(n['proteins_100g']);
  const c = parseNum(n['carbohydrates_100g']);
  const f = parseNum(n['fat_100g']);
  if ([kcal, pr, c, f].every(isNaN)) return null;
  const serving = parseNum(p.serving_quantity);
  return {
    key: 'bc:' + code,
    barcode: code,
    name: (p.product_name_de || p.product_name || 'Unbekanntes Produkt').trim(),
    brand: prettyBrand(p.brands).split(',')[0],
    img: p.image_front_small_url || '',
    serving: serving > 0 ? serving : null,
    cats: (p.categories_tags || []).filter(t => /^(en|de):/.test(t)).slice(-8),
    per100: {
      kcal: isNaN(kcal) ? 0 : kcal,
      p: isNaN(pr) ? 0 : pr,
      c: isNaN(c) ? 0 : c,
      f: isNaN(f) ? 0 : f,
    },
  };
}

/* Manuell */
let manualBasis = '100g';
for (const b of $$('#manualBasis .tab')) {
  b.addEventListener('click', () => {
    manualBasis = b.dataset.basis;
    for (const x of $$('#manualBasis .tab')) x.classList.toggle('active', x === b);
    $('#pieceWeightLabel').hidden = manualBasis !== 'piece';
  });
}
$('#manualForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  const vals = {};
  for (const k of ['kcal', 'p', 'c', 'f']) {
    const v = parseNum(fd.get(k));
    if (isNaN(v) || v < 0) { toast('Bitte alle Nährwerte als Zahl eingeben.'); return; }
    vals[k] = v;
  }
  let per100 = vals, serving = null, servingName = '';
  if (manualBasis === 'piece') {
    // Ohne bekanntes Gewicht zählen wir 1 Stück als 100 „g“, die Werte stimmen trotzdem.
    const w = parseNum(fd.get('pieceWeight'));
    serving = w > 0 ? w : 100;
    servingName = 'Stück';
    const k = 100 / serving;
    per100 = { kcal: vals.kcal * k, p: vals.p * k, c: vals.c * k, f: vals.f * k };
  }
  const name = String(fd.get('name')).trim();
  const barcode = ev.target.dataset.barcode || '';
  const food = {
    key: barcode ? 'bc:' + barcode : 'm:' + name.toLowerCase(),
    barcode, name, brand: '', img: '', serving, servingName, per100,
  };
  ev.target.reset();
  delete ev.target.dataset.barcode;
  openAmount(food);
  if (serving) { $('#grams').value = round(serving, 1); updatePreview(); }
});

/* Suchen: Zuletzt gegessen + Grundnahrungsmittel + Open Food Facts */
const GENERIC = (window.GENERIC_FOODS || []).map(([name, kcal, p, c, f, piece, pieceName, alias]) => ({
  key: 'g:' + name.toLowerCase(), name, brand: '', img: '', alias: alias || '',
  serving: piece || null, servingName: pieceName || '',
  per100: { kcal, p, c, f }, generic: true,
}));
const STORES = ['lidl', 'aldi', 'rewe', 'edeka', 'kaufland', 'penny', 'netto', 'norma', 'dm', 'rossmann', 'globus', 'real'];

function normalize(t) {
  return t.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').replace(/[^a-z0-9 ]/g, ' ');
}
function matches(food, words) {
  const hay = normalize(`${food.name} ${food.brand || ''} ${food.alias || ''}`).replace(/ /g, '');
  return words.every(w => hay.includes(w));
}
// Je kleiner, desto besser: genauer Name > Wort genau > Wortanfang > irgendwo enthalten
function rankLocal(food, words) {
  const name = normalize(food.name).replace(/\s+/g, ' ').trim();
  const toks = normalize(`${food.name} ${food.alias || ''}`).split(/\s+/).filter(Boolean);
  const q = words.join(' ');
  let r = 4;
  if (name === q) r = 0;
  else if (words.every(w => toks.includes(w))) r = 1;
  else if (name.startsWith(q)) r = 2;
  else if (words.every(w => toks.some(t => t.startsWith(w)))) r = 3;
  return r + name.length / 1000;
}
function prettyBrand(list) {
  if (!list) return '';
  const arr = Array.isArray(list) ? list : String(list).split(',');
  return arr.map(b => String(b).replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim())
    .filter(Boolean).slice(0, 2)
    .map(b => b.charAt(0).toUpperCase() + b.slice(1)).join(', ');
}

function searchRow(food, sub) {
  return el('li', { onclick: () => openAmount(food) },
    el('div', { class: 'row-main' },
      el('span', { class: 'name' }, food.name),
      el('span', { class: 'kcal' }, `${fmt(food.per100.kcal)} kcal`)),
    el('div', { class: 'sub' }, sub));
}
function subLine(food) {
  const parts = [];
  if (food.brand) parts.push(food.brand);
  if (food.store) parts.push(food.store);
  parts.push('pro 100 g');
  if (food.serving) parts.push(`1 ${food.servingName || 'Portion'} ≈ ${fmt(food.serving)} g`);
  if (food.lastGrams) parts.push(`zuletzt ${fmt(food.lastGrams)} g`);
  return parts.join(' · ');
}

let searchTimer = null;
let searchSeq = 0;

function renderSearch() {
  const raw = $('#searchInput').value.trim();
  const list = $('#searchList');
  const status = $('#searchStatus');
  list.replaceChildren();
  status.textContent = '';
  clearTimeout(searchTimer);
  const seq = ++searchSeq;

  const recent = Object.values(state.foods).sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0));
  if (!raw) {
    if (recent.length) {
      list.append(el('li', { class: 'group' }, 'Zuletzt gegessen'));
      for (const f of recent.slice(0, 30)) list.append(searchRow(f, subLine(f)));
    } else {
      status.textContent = 'Tippe ein Lebensmittel ein, z. B. „Banane“ oder „Skyr Lidl“.';
    }
    return;
  }

  const words = normalize(raw).split(/\s+/).filter(Boolean);
  const storeWords = words.filter(w => STORES.includes(w));
  const textWords = words.filter(w => !STORES.includes(w));

  const byRank = (a, b) => rankLocal(a, textWords) - rankLocal(b, textWords);
  const localRecent = textWords.length ? recent.filter(f => matches(f, textWords)).sort(byRank).slice(0, 8) : [];
  const localGeneric = textWords.length ? GENERIC.filter(f => matches(f, textWords)).sort(byRank).slice(0, 10) : [];
  if (localRecent.length) {
    list.append(el('li', { class: 'group' }, 'Zuletzt gegessen'));
    for (const f of localRecent) list.append(searchRow(f, subLine(f)));
  }
  if (localGeneric.length) {
    list.append(el('li', { class: 'group' }, 'Grundnahrungsmittel (Richtwerte)'));
    for (const f of localGeneric) list.append(searchRow(f, subLine(f)));
  }

  if (raw.length < 3) return;
  status.textContent = 'Suche in Open Food Facts …';
  searchTimer = setTimeout(() => searchOFF(textWords, storeWords, seq), 350);
}

async function searchOFF(textWords, storeWords, seq) {
  const status = $('#searchStatus');
  let q = textWords.join(' ');
  if (storeWords.length) q += ' ' + storeWords.map(s => `stores:${s}`).join(' ');
  q += ' nutriments.energy-kcal_100g:>0';
  const fields = 'code,product_name,product_name_de,brands,stores,nutriments,serving_quantity,image_front_small_url,categories_tags';
  try {
    const res = await fetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&langs=de&page_size=25&fields=${fields}`);
    if (!res.ok) throw new Error('http ' + res.status);
    const data = await res.json();
    if (seq !== searchSeq) return; // veraltete Antwort
    const foods = [];
    const seen = new Set();
    for (const h of data.hits || []) {
      const food = foodFromOFF(h.code, h);
      if (!food || !food.per100.kcal) continue;
      food.brand = prettyBrand(h.brands);
      food.store = prettyBrand(h.stores);
      const cats = (h.categories_tags || []).join(' ');
      const sweetQuery = /(sus|bonbon|gummi|frucht ?gummi|haribo|schoko|candy|lakritz)/.test(textWords.join(' '));
      food._rank = (!sweetQuery && /confectioner|candies|sweets|gummies|chewing|lollipop/.test(cats) ? 10 : 0)
        + rankLocal(food, textWords) + (food.per100.kcal > 0 ? 0 : 5);
      const dedupe = normalize(food.name + food.brand + Math.round(food.per100.kcal));
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      foods.push(food);
    }
    foods.sort((a, b) => a._rank - b._rank);
    const list = $('#searchList');
    if (foods.length) {
      list.append(el('li', { class: 'group' }, 'Produkte (Open Food Facts)'));
      for (const f of foods) list.append(searchRow(f, subLine(f)));
      status.textContent = 'Nichts Passendes dabei? Trag es unter „Manuell“ ein.';
    } else {
      status.textContent = 'Keine Produkte gefunden. Versuch ein anderes Wort oder trag es unter „Manuell“ ein.';
    }
  } catch (e) {
    if (seq !== searchSeq) return;
    console.error(e);
    status.textContent = 'Produktsuche gerade nicht erreichbar. Bist du online?';
  }
}
$('#searchInput').addEventListener('input', renderSearch);
$('#searchInput').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.target.blur(); });

/* ---------- Menge / Bearbeiten ---------- */

let currentFood = null;
let editingEntry = null;

function fillMealSelect(selected) {
  const sel = $('#mealSelect');
  sel.replaceChildren(...MEALS.map(m => {
    const o = el('option', { value: m.id }, mealName(m.id));
    if (m.id === selected) o.selected = true;
    return o;
  }));
}

function showFoodHead(food) {
  $('#foodName').textContent = food.name;
  $('#foodBrand').textContent = food.brand || '';
  const p = food.per100;
  $('#foodPer100').textContent =
    `pro 100 g: ${fmt(p.kcal)} kcal · E ${fmt(p.p, 1)} · K ${fmt(p.c, 1)} · F ${fmt(p.f, 1)}`;
  const img = $('#foodImg');
  if (food.img) { img.src = food.img; img.hidden = false; } else { img.hidden = true; img.removeAttribute('src'); }
  if (typeof updateFavStar === 'function') updateFavStar();

  const chips = $('#portionChips');
  chips.replaceChildren();
  const opts = [];
  const sp = spoonInfo(food);
  const spoonUnit = food.servingName === 'EL' || food.servingName === 'TL';
  if (sp && !spoonUnit) {
    opts.push([`1 TL (${fmt(sp.tl)} g)`, sp.tl], [`1 EL (${fmt(sp.el)} g)`, sp.el], [`2 EL (${fmt(sp.el * 2)} g)`, sp.el * 2]);
    if (sp.scoop) opts.unshift([`1 Messlöffel (${fmt(sp.scoop)} g)`, sp.scoop]);
  }
  if (food.serving && !(sp && food.serving > 80)) opts.push([`1 ${food.servingName || 'Portion'} (${fmt(food.serving)} g)`, food.serving]);
  if (food.serving && food.servingName) opts.push([`2 ${spoonUnit ? food.servingName : 'Stück'} (${fmt(food.serving * 2)} g)`, food.serving * 2]);
  if (food.lastGrams && food.lastGrams !== food.serving) opts.push([`Wie zuletzt (${fmt(food.lastGrams)} g)`, food.lastGrams]);
  for (const g of sp ? [5, 10, 20, 50] : [50, 100, 150, 200]) opts.push([`${g} g`, g]);
  $('#spoonHint').textContent = sp ? `1 EL ≈ ${fmt(sp.el)} g · 1 TL ≈ ${fmt(sp.tl)} g (${sp.label})` : '';
  $('#spoonHint').hidden = !sp;
  for (const [label, g] of opts) {
    chips.append(el('button', { type: 'button', class: 'chip', onclick: () => { $('#grams').value = g; updatePreview(); } }, label));
  }
}

function openAmount(food) {
  currentFood = food;
  editingEntry = null;
  stopScanner();
  $('#amountTitle').textContent = 'Menge';
  $('#amountSubmit').textContent = 'Eintragen';
  $('#deleteEntry').hidden = true;
  $('#mealLabel').hidden = addMode === 'recipe';
  if (addMode === 'recipe') $('#amountSubmit').textContent = 'Als Zutat hinzufügen';
  showFoodHead(food);
  $('#grams').value = defaultGrams(food);
  fillMealSelect(targetMeal);
  updatePreview();
  openSheet('#amountSheet');
}

function openEdit(entry) {
  editingEntry = entry;
  currentFood = state.foods[entry.foodKey] ||
    { key: entry.foodKey, name: entry.name, brand: entry.brand, img: '', serving: null, per100: entry.per100 };
  $('#amountTitle').textContent = 'Bearbeiten';
  $('#amountSubmit').textContent = 'Speichern';
  $('#deleteEntry').hidden = false;
  $('#mealLabel').hidden = false;
  showFoodHead({ ...currentFood, per100: entry.per100 });
  $('#grams').value = entry.grams;
  fillMealSelect(entry.meal);
  updatePreview();
  openSheet('#amountSheet');
}

function updatePreview() {
  const grams = parseNum($('#grams').value);
  const per100 = editingEntry ? editingEntry.per100 : currentFood.per100;
  const v = calc(per100, isNaN(grams) ? 0 : grams);
  $('#amountPreview').replaceChildren(
    el('div', {}, el('b', {}, fmt(v.kcal)), el('span', {}, 'kcal')),
    el('div', {}, el('b', {}, fmt(v.p, 1)), el('span', {}, 'Eiweiß')),
    el('div', {}, el('b', {}, fmt(v.c, 1)), el('span', {}, 'KH')),
    el('div', {}, el('b', {}, fmt(v.f, 1)), el('span', {}, 'Fett')),
  );
}
$('#grams').addEventListener('input', updatePreview);

$('#amountForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const grams = parseNum($('#grams').value);
  if (isNaN(grams) || grams <= 0) { toast('Bitte eine Menge in Gramm eingeben.'); return; }
  if (addMode === 'recipe' && !editingEntry) { addRecipeItem(currentFood, grams); return; }
  const meal = $('#mealSelect').value;
  const key = dateKey(currentDate);

  if (editingEntry) {
    editingEntry.grams = grams;
    editingEntry.meal = meal;
  } else {
    const f = currentFood;
    state.foods[f.key] = { ...f, lastUsed: Date.now(), lastGrams: grams };
    (state.days[key] ||= []).push({
      id: uid(), meal, foodKey: f.key, name: f.name, brand: f.brand || '',
      grams, per100: { ...f.per100 }, at: Date.now(),
    });
  }
  save();
  render();
  haptic();
  closeSheet('#amountSheet');
  if (!editingEntry) {
    closeSheet('#addSheet');
    toast(`${currentFood.name} eingetragen`);
  }
  editingEntry = null;
});

function deleteEntry(id) {
  const key = dateKey(currentDate);
  const entries = dayEntries(key);
  const idx = entries.findIndex(e => e.id === id);
  if (idx < 0) return;
  const [removed] = entries.splice(idx, 1);
  state.days[key] = entries;
  if (!entries.length) delete state.days[key];
  save();
  render();
  haptic('strong');
  toast(`${removed.name} gelöscht`, 'Rückgängig', () => {
    (state.days[key] ||= []).splice(idx, 0, removed);
    save();
    render();
  });
}

// Nach links wischen zeigt „Löschen“. Ganz durchwischen löscht direkt. Tippen öffnet zum Bearbeiten.
let openSwipe = null;
function enableSwipe(li, inner, onTap, onDelete) {
  const REVEAL = 96;
  let startX = 0, startY = 0, dx = 0, base = 0, tracking = false, horizontal = null;
  const setX = (x, animate) => {
    inner.style.transition = animate ? 'transform .2s ease' : 'none';
    inner.style.transform = `translateX(${x}px)`;
  };
  const close = () => { setX(0, true); li.classList.remove('open'); if (openSwipe === close) openSwipe = null; };
  li.addEventListener('touchstart', (ev) => {
    if (openSwipe && openSwipe !== close) openSwipe();
    const t = ev.touches[0];
    startX = t.clientX; startY = t.clientY; dx = 0; tracking = true; horizontal = null;
    base = li.classList.contains('open') ? -REVEAL : 0;
  }, { passive: true });
  li.addEventListener('touchmove', (ev) => {
    if (!tracking) return;
    const t = ev.touches[0];
    const mx = t.clientX - startX, my = t.clientY - startY;
    if (horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) horizontal = Math.abs(mx) > Math.abs(my);
    if (!horizontal) return;
    ev.preventDefault();
    li.classList.add('swiping');
    dx = Math.min(0, base + mx);
    setX(dx, false);
    li.classList.toggle('armed', dx < -li.offsetWidth * 0.55);
  }, { passive: false });
  li.addEventListener('touchend', () => {
    if (!tracking) return;
    tracking = false;
    if (!horizontal) return;
    li.classList.remove('armed');
    setTimeout(() => li.classList.remove('swiping'), 220);
    if (dx < -li.offsetWidth * 0.55) { setX(-li.offsetWidth, true); setTimeout(onDelete, 180); }
    else if (dx < -REVEAL / 2) { setX(-REVEAL, true); li.classList.add('open'); openSwipe = close; }
    else close();
  });
  inner.addEventListener('click', () => {
    if (li.classList.contains('open')) { close(); return; }
    if (horizontal) { horizontal = null; return; }
    onTap();
  });
}

$('#deleteEntry').addEventListener('click', () => {
  if (!editingEntry) return;
  const id = editingEntry.id;
  editingEntry = null;
  closeSheet('#amountSheet');
  deleteEntry(id);
});

/* ---------- Wasser ---------- */
function fmtL(ml) { return fmt(ml / 1000, 2); }
function renderWater() {
  const key = dateKey(currentDate);
  const ml = state.water[key] || 0;
  const goal = state.waterGoal, glass = state.glass;
  $('#waterVal').textContent = `${fmtL(ml)} / ${fmtL(goal)} l`;
  $('#waterCard').classList.toggle('water-done', ml >= goal);
  $('#waterPlus').textContent = `+ ${fmt(glass)} ml`;
  const n = Math.max(1, Math.min(20, Math.ceil(goal / glass)));
  const wrap = $('#glasses');
  wrap.replaceChildren();
  for (let i = 0; i < n; i++) {
    const fill = Math.max(0, Math.min(1, (ml - i * glass) / glass));
    const g = el('button', {
      class: 'glass' + (fill >= 1 ? ' full' : fill > 0 ? ' half' : ''),
      'aria-label': `${i + 1} ${i ? 'Gläser' : 'Glas'}`,
      onclick: () => setWater(fill >= 1 && ml < (i + 2) * glass ? i * glass : (i + 1) * glass),
    });
    wrap.append(g);
  }
}
function setWater(ml) {
  const key = dateKey(currentDate);
  ml = Math.max(0, Math.round(ml));
  if (ml) state.water[key] = ml; else delete state.water[key];
  save();
  renderWater();
}
$('#waterPlus').addEventListener('click', () => {
  haptic();
  setWater((state.water[dateKey(currentDate)] || 0) + state.glass);
});
$('#waterMinus').addEventListener('click', () => setWater((state.water[dateKey(currentDate)] || 0) - state.glass));

/* ---------- Einstellungen ---------- */

const WEEKDAYS = [[1, 'Mo'], [2, 'Di'], [3, 'Mi'], [4, 'Do'], [5, 'Fr'], [6, 'Sa'], [0, 'So']];
let goalDraft = null;   // Arbeitskopie beim Bearbeiten
let goalDay = 1;

function readGoalInputs() {
  const form = $('#goalsForm');
  const g = {};
  for (const k of ['kcal', 'p', 'c', 'f']) {
    const v = parseNum(form.elements[k].value);
    if (isNaN(v) || v < 0) return null;
    g[k] = v;
  }
  return g;
}
function writeGoalInputs(g) {
  const form = $('#goalsForm');
  for (const k of ['kcal', 'p', 'c', 'f']) form.elements[k].value = round(g[k]);
  updateGoalsHint();
}
function stashCurrentGoals() {
  const g = readGoalInputs();
  if (!g) return;
  if (goalDraft.on) goalDraft.week[goalDay] = g; else goalDraft.goals = g;
}
function renderGoalUI() {
  for (const b of $$('#goalMode .tab')) b.classList.toggle('active', (b.dataset.gm === 'week') === goalDraft.on);
  $('#weekdayChips').hidden = !goalDraft.on;
  $('#copyGoals').hidden = !goalDraft.on;
  if (goalDraft.on) {
    $('#weekdayChips').replaceChildren(...WEEKDAYS.map(([d, label]) => el('button', {
      type: 'button',
      class: 'chip' + (d === goalDay ? ' active' : '') + (goalDraft.week[d] ? ' custom' : ''),
      onclick: () => { stashCurrentGoals(); goalDay = d; renderGoalUI(); },
    }, label)));
    writeGoalInputs(goalDraft.week[goalDay] || goalDraft.goals);
  } else {
    writeGoalInputs(goalDraft.goals);
  }
}
for (const b of $$('#goalMode .tab')) {
  b.addEventListener('click', () => {
    stashCurrentGoals();
    goalDraft.on = b.dataset.gm === 'week';
    goalDay = new Date().getDay();
    renderGoalUI();
  });
}
$('#copyGoals').addEventListener('click', () => {
  const g = readGoalInputs();
  if (!g) { toast('Bitte alle Ziele als Zahl eingeben.'); return; }
  for (const [d] of WEEKDAYS) goalDraft.week[d] = { ...g };
  goalDraft.goals = { ...g };
  renderGoalUI();
  toast('Für alle Wochentage übernommen');
});

$('#openSettings').addEventListener('click', () => {
  goalDraft = { on: state.weekGoalsOn, goals: { ...state.goals }, week: JSON.parse(JSON.stringify(state.weekGoals)) };
  goalDay = new Date().getDay();
  renderGoalUI();
  $('#apiKey').value = getApiKey();
  $('#waterForm').elements.goal.value = state.waterGoal;
  $('#waterForm').elements.glass.value = state.glass;
  $('#mealNameInputs').replaceChildren(...MEALS.map(m => el('label', {}, `${m.icon} ${m.name}`,
    el('input', { name: m.id, value: state.mealNames[m.id] || '', placeholder: m.name, maxlength: '24' }))));
  updateSkySettings();
  openSheet('#settingsSheet');
});
function updateGoalsHint() {
  const form = $('#goalsForm');
  const p = parseNum(form.elements.p.value) || 0;
  const c = parseNum(form.elements.c.value) || 0;
  const f = parseNum(form.elements.f.value) || 0;
  $('#goalsHint').textContent = `Deine Makros ergeben zusammen ${fmt(p * 4 + c * 4 + f * 9)} kcal (Eiweiß und KH 4 kcal/g, Fett 9 kcal/g).`;
}
$('#goalsForm').addEventListener('input', updateGoalsHint);
$('#goalsForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!readGoalInputs()) { toast('Bitte alle Ziele als Zahl eingeben.'); return; }
  stashCurrentGoals();
  state.weekGoalsOn = goalDraft.on;
  state.goals = goalDraft.goals;
  state.weekGoals = goalDraft.week;
  save();
  render();
  toast(goalDraft.on ? 'Ziele je Wochentag gespeichert' : 'Ziele gespeichert');
});

$('#waterForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const goal = parseNum(ev.target.elements.goal.value), glass = parseNum(ev.target.elements.glass.value);
  if (!(goal > 0) || !(glass > 0)) { toast('Bitte Ziel und Glasgröße in ml eingeben.'); return; }
  state.waterGoal = goal; state.glass = glass;
  save(); render();
  toast('Wasser-Einstellungen gespeichert');
});

$('#mealNamesForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const names = {};
  for (const m of MEALS) {
    const v = ev.target.elements[m.id].value.trim();
    if (v) names[m.id] = v;
  }
  state.mealNames = names;
  save(); render();
  toast('Namen gespeichert');
});

$('#exportBtn').addEventListener('click', async () => {
  const json = JSON.stringify({ app: 'makros', version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2);
  const name = `makros-backup-${dateKey(new Date())}.json`;
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Makros Backup' });
      return;
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  const a = el('a', { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
});

$('#importFile').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data.days !== 'object') throw new Error('format');
    if (!confirm('Backup importieren? Deine aktuellen Daten werden dabei ersetzt.')) return;
    state = normalizeState(data);
    save();
    render();
    closeSheet('#settingsSheet');
    toast('Backup importiert');
  } catch (e) {
    toast('Diese Datei ist kein gültiges Backup.');
  }
});

/* ---------- Foto-Schätzung (Claude) ---------- */

const KEY_STORAGE = 'makros-apikey';
const AI_MODEL = 'claude-opus-5-5';
let photoData = null; // base64 JPEG ohne Präfix

function getApiKey() { return localStorage.getItem(KEY_STORAGE) || ''; }

function updatePhotoUI() {
  const hasKey = !!getApiKey();
  $('#photoEstimate').disabled = !photoData || !hasKey;
  if (!hasKey) $('#photoHint').textContent = 'Für die Foto-Schätzung brauchst du einen API-Schlüssel. Trag ihn unter Einstellungen (⚙︎) ein.';
}

// Foto verkleinern, damit es schnell hochlädt und günstig bleibt
function loadImageAsJpeg(file, maxSide = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild konnte nicht geladen werden')); };
    img.src = url;
  });
}

$('#photoInput').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const dataUrl = await loadImageAsJpeg(file);
    photoData = dataUrl.split(',')[1];
    const prev = $('#photoPreview');
    prev.src = dataUrl; prev.hidden = false;
    $('#photoPickText').hidden = true;
    $('#photoHint').textContent = 'Tippe auf „Kalorien schätzen“.';
  } catch (e) {
    toast(e.message);
  }
  updatePhotoUI();
});

const ESTIMATE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Kurzer deutscher Name des Gerichts' },
    grams: { type: 'number', description: 'Geschätztes Gesamtgewicht der sichtbaren Portion in Gramm' },
    kcal: { type: 'number', description: 'Kilokalorien der ganzen Portion' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
    note: { type: 'string', description: 'Ein kurzer Satz auf Deutsch: was erkannt wurde und größte Unsicherheit' },
  },
  required: ['name', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'note'],
  additionalProperties: false,
};

// Ein Aufruf an Claude mit festem Antwort-Schema. Gibt das geparste JSON zurück.
async function callClaude(content, schema) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('Kein API-Schlüssel hinterlegt (Einstellungen ⚙︎).');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      // Erlaubt den Aufruf direkt aus dem Browser. Der Schlüssel bleibt auf diesem Gerät.
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: AI_MODEL,
      max_tokens: 8000,
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || '';
    if (res.status === 401) throw new Error('API-Schlüssel ungültig. Prüfe ihn in den Einstellungen.');
    if (/credit balance/i.test(msg)) throw new Error('Kein Guthaben mehr auf deinem Anthropic-Konto.');
    if (res.status === 429) throw new Error('Zu viele Anfragen. Versuch es gleich nochmal.');
    if (res.status === 529 || res.status >= 500) throw new Error('Der KI-Dienst ist gerade überlastet. Versuch es gleich nochmal.');
    throw new Error(`Fehler ${res.status}: ${msg || 'unbekannt'}`);
  }
  if (data.stop_reason === 'refusal') throw new Error('Die KI hat dieses Foto nicht bewertet. Versuch ein anderes Foto.');
  const textBlock = (data.content || []).find(b => b.type === 'text');
  if (!textBlock) throw new Error('Keine Antwort erhalten. Versuch es nochmal.');
  return JSON.parse(textBlock.text);
}

async function estimatePhoto() {
  if (!getApiKey() || !photoData) return;
  const btn = $('#photoEstimate');
  btn.disabled = true;
  btn.textContent = 'Schätze …';
  $('#photoHint').textContent = 'Das dauert meist 5 bis 20 Sekunden.';
  const userNote = $('#photoNote').value.trim();
  const prompt =
    'Schätze für das Essen auf diesem Foto die Nährwerte der gesamten sichtbaren Portion. ' +
    'Schätze das Gewicht anhand von Teller, Besteck und typischen Portionsgrößen. ' +
    'Rechne versteckte Fette wie Öl, Butter und Soßen realistisch mit ein. ' +
    'Wenn mehrere Komponenten zu sehen sind, fasse sie zu einem Gericht zusammen.' +
    (userNote ? `\nHinweis des Nutzers: ${userNote}` : '');
  try {
    const est = await callClaude([
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photoData } },
      { type: 'text', text: prompt },
    ], ESTIMATE_SCHEMA);
    const grams = Math.max(1, Number(est.grams) || 1);
    const per = (v) => Math.max(0, Number(v) || 0) / grams * 100;
    const food = {
      key: 'ai:' + est.name.trim().toLowerCase(),
      name: est.name.trim(),
      brand: 'KI-Schätzung',
      img: '', serving: grams,
      per100: { kcal: per(est.kcal), p: per(est.protein_g), c: per(est.carbs_g), f: per(est.fat_g) },
    };
    resetPhoto();
    openAmount(food);
    $('#grams').value = round(grams);
    updatePreview();
    if (est.note) $('#foodBrand').textContent = `KI-Schätzung: ${est.note}`;
  } catch (e) {
    console.error(e);
    const msg = e instanceof TypeError ? 'Keine Verbindung. Bist du online?' : e.message;
    $('#photoHint').textContent = msg;
    toast(msg);
  } finally {
    btn.textContent = 'Kalorien schätzen';
    updatePhotoUI();
  }
}
$('#photoEstimate').addEventListener('click', estimatePhoto);

function resetPhoto() {
  photoData = null;
  $('#photoPreview').hidden = true;
  $('#photoPreview').removeAttribute('src');
  $('#photoPickText').hidden = false;
  $('#photoNote').value = '';
  $('#photoHint').textContent = 'Die KI schätzt kcal und Makros. Du kannst die Werte danach anpassen.';
}

$('#aiForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const key = $('#apiKey').value.trim();
  if (key) localStorage.setItem(KEY_STORAGE, key); else localStorage.removeItem(KEY_STORAGE);
  toast(key ? 'Schlüssel gespeichert' : 'Schlüssel entfernt');
  updatePhotoUI();
});

/* ---------- Verlauf: Woche / Monat ---------- */

let histMode = 'week';
let histAnchor = new Date();
const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}
function dayTotals(key) {
  const entries = state.days[key];
  if (!entries || !entries.length) return null;
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const e of entries) {
    const v = calc(e.per100, e.grams);
    t.kcal += v.kcal; t.p += v.p; t.c += v.c; t.f += v.f;
  }
  return t;
}
function histRange() {
  const a = new Date(histAnchor); a.setHours(12, 0, 0, 0);
  let start, end;
  if (histMode === 'week') {
    start = new Date(a); start.setDate(a.getDate() - ((a.getDay() + 6) % 7)); // Montag
    end = new Date(start); end.setDate(start.getDate() + 6);
  } else {
    start = new Date(a.getFullYear(), a.getMonth(), 1, 12);
    end = new Date(a.getFullYear(), a.getMonth() + 1, 0, 12);
  }
  const days = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(new Date(d));
  return { start, end, days };
}
function renderHistory() {
  const { start, end, days } = histRange();
  const today = new Date(); today.setHours(12, 0, 0, 0);
  $('#histLabel').textContent = histMode === 'week'
    ? `${start.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`
    : start.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  $('#histNext').disabled = end >= today;
  $('#histNext').style.visibility = end >= today ? 'hidden' : 'visible';

  const rows = days.map(d => ({ d, key: dateKey(d), t: dayTotals(dateKey(d)), g: goalsFor(d), future: d > today }));
  const tracked = rows.filter(r => r.t);
  // Durchschnittliches Ziel der getrackten Tage (bei Zielen je Wochentag unterschiedlich)
  const avgGoal = k => (tracked.length ? tracked : rows).reduce((s, r) => s + r.g[k], 0) / (tracked.length || rows.length);
  const g = { kcal: avgGoal('kcal'), p: avgGoal('p'), c: avgGoal('c'), f: avgGoal('f') };
  const varying = state.weekGoalsOn && new Set(rows.map(r => r.g.kcal)).size > 1;

  // Balkendiagramm
  const W = 340, H = 170, padL = 30, padB = 20, padT = 8;
  const plotW = W - padL, plotH = H - padB - padT;
  const maxV = Math.max(...rows.map(r => r.g.kcal * 1.25), ...tracked.map(r => r.t.kcal), 100);
  const y = v => padT + plotH - (v / maxV) * plotH;
  const slot = plotW / rows.length;
  const bw = Math.max(3, Math.min(26, slot - (histMode === 'week' ? 10 : 2)));
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Kalorien pro Tag' });
  const step = maxV > 3000 ? 1000 : 500;
  for (let v = 0; v <= maxV; v += step) {
    chart.append(svg('line', { class: 'grid', x1: padL, x2: W, y1: y(v), y2: y(v) }));
    chart.append(svg('text', { class: 'axis', x: padL - 6, y: y(v) + 3, 'text-anchor': 'end' }, v >= 1000 ? `${v / 1000}k` : v));
  }
  const tip = $('#histTip');
  rows.forEach((r, i) => {
    const cx = padL + slot * i + slot / 2;
    if (r.t) {
      const h = Math.max(2, plotH - (y(r.t.kcal) - padT));
      const x = cx - bw / 2, top = padT + plotH - h, rr = Math.min(4, bw / 2);
      // oben abgerundet, unten gerade auf der Grundlinie
      const d = `M${x},${padT + plotH} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${padT + plotH} Z`;
      chart.append(svg('path', { class: 'bar-mark' + (r.t.kcal > r.g.kcal * 1.1 ? ' over' : ''), d }));
    }
    const showLabel = histMode === 'week' || (i % 5 === 0) || i === rows.length - 1;
    if (showLabel) {
      const lbl = histMode === 'week' ? r.d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '') : String(r.d.getDate());
      chart.append(svg('text', { class: 'axis', x: cx, y: H - 4, 'text-anchor': 'middle' }, lbl));
    }
    const hit = svg('rect', { class: 'hit', x: padL + slot * i, y: 0, width: slot, height: H - padB });
    hit.addEventListener('click', () => {
      const ds = r.d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
      tip.innerHTML = '';
      const w = state.water[r.key];
      if (r.t) tip.append(el('b', {}, `${ds}: ${fmt(r.t.kcal)} / ${fmt(r.g.kcal)} kcal`), ` · E ${fmt(r.t.p)} g · K ${fmt(r.t.c)} g · F ${fmt(r.t.f)} g${w ? ` · 💧 ${fmtL(w)} l` : ''}`);
      else tip.append(el('b', {}, ds), r.future ? ' · liegt in der Zukunft' : ' · nichts eingetragen');
    });
    chart.append(hit);
  });
  if (varying) {
    rows.forEach((r, i) => {
      const x0 = padL + slot * i + 1, x1 = padL + slot * (i + 1) - 1;
      chart.append(svg('line', { class: 'goal-tick', x1: x0, x2: x1, y1: y(r.g.kcal), y2: y(r.g.kcal) }));
    });
    chart.append(svg('text', { class: 'goal-label', x: W, y: padT + 2, 'text-anchor': 'end' }, 'Striche = Tagesziel'));
  } else {
    chart.append(svg('line', { class: 'goal', x1: padL, x2: W, y1: y(g.kcal), y2: y(g.kcal) }));
    chart.append(svg('text', { class: 'goal-label', x: W, y: y(g.kcal) - 5, 'text-anchor': 'end' }, `Ziel ${fmt(g.kcal)}`));
  }
  $('#histChart').replaceChildren(chart);
  tip.textContent = tracked.length ? 'Tippe auf einen Balken für Details.' : 'In diesem Zeitraum ist noch nichts eingetragen.';

  // Kennzahlen
  const avg = k => tracked.length ? tracked.reduce((s, r) => s + r.t[k], 0) / tracked.length : 0;
  const pastDays = rows.filter(r => !r.future).length;
  const inGoal = tracked.filter(r => Math.abs(r.t.kcal - r.g.kcal) <= r.g.kcal * 0.1).length;
  const waterDays = rows.filter(r => state.water[r.key]);
  const avgWater = waterDays.length ? waterDays.reduce((s, r) => s + state.water[r.key], 0) / waterDays.length : 0;
  const stat = (cls, label, value, unit, goal) => {
    const node = el('div', { class: 'stat ' + cls },
      el('div', { class: 'k' }, el('i'), label),
      el('div', { class: 'v' }, value, el('small', {}, unit)));
    if (goal) {
      const fill = el('div', { class: 'bar-fill' });
      fill.style.width = Math.min(100, goal.v / goal.g * 100) + '%';
      fill.style.background = 'var(--c, var(--accent))';
      node.append(el('div', { class: 'bar' }, fill));
    }
    return node;
  };
  $('#histStats').replaceChildren(
    stat('', 'Ø kcal / Tag', fmt(avg('kcal')), ` / ${fmt(g.kcal)}`, { v: avg('kcal'), g: g.kcal }),
    stat('', 'Getrackte Tage', String(tracked.length), ` / ${pastDays}`),
    stat('protein', 'Ø Eiweiß', fmt(avg('p')), ` / ${fmt(g.p)} g`, { v: avg('p'), g: g.p }),
    stat('carbs', 'Ø Kohlenh.', fmt(avg('c')), ` / ${fmt(g.c)} g`, { v: avg('c'), g: g.c }),
    stat('fat', 'Ø Fett', fmt(avg('f')), ` / ${fmt(g.f)} g`, { v: avg('f'), g: g.f }),
    stat('', 'Im Ziel (±10 %)', String(inGoal), ` Tage`),
    stat('water', 'Ø Wasser', fmtL(avgWater), ` / ${fmtL(state.waterGoal)} l`, { v: avgWater, g: state.waterGoal }),
  );

  // Tabelle
  const table = el('table', {},
    el('thead', {}, el('tr', {}, ...['Tag', 'kcal', 'Eiweiß', 'KH', 'Fett'].map(h => el('th', {}, h)))));
  const tbody = el('tbody');
  for (const r of tracked) {
    tbody.append(el('tr', {},
      el('td', {}, r.d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })),
      el('td', {}, fmt(r.t.kcal)), el('td', {}, fmt(r.t.p)), el('td', {}, fmt(r.t.c)), el('td', {}, fmt(r.t.f))));
  }
  table.append(tbody);
  $('#histTable').replaceChildren(tracked.length ? table : el('p', { class: 'hint' }, 'Keine Einträge.'));
}
$('#openHistory').addEventListener('click', () => { histAnchor = new Date(currentDate); renderHistory(); openSheet('#historySheet'); });
for (const b of $$('#historyMode .tab')) {
  b.addEventListener('click', () => {
    histMode = b.dataset.mode;
    for (const x of $$('#historyMode .tab')) x.classList.toggle('active', x === b);
    renderHistory();
  });
}
function shiftHistory(dir) {
  if (histMode === 'week') histAnchor.setDate(histAnchor.getDate() + 7 * dir);
  else histAnchor = new Date(histAnchor.getFullYear(), histAnchor.getMonth() + dir, 1, 12);
  renderHistory();
}
$('#histPrev').addEventListener('click', () => shiftHistory(-1));
$('#histNext').addEventListener('click', () => shiftHistory(1));

/* ---------- Hintergrund-Einstellungen ---------- */
function updateSkySettings() {
  if (!window.Sky) return;
  const mode = Sky.mode();
  for (const b of $$('#cardStyle .tab')) b.addEventListener('click', () => { Scene.setPref('style', b.dataset.style); updateSkySettings(); });
for (const b of $$('#animMode .tab')) b.addEventListener('click', () => { Scene.setPref('anim', b.dataset.anim === 'true'); updateSkySettings(); });
for (const b of $$('#progressMode .tab')) b.addEventListener('click', () => { Scene.setPref('progress', b.dataset.progress === 'true'); updateSkySettings(); });
$('#seasonSelect').addEventListener('change', (ev) => { Scene.setPref('season', ev.target.value); });
$('#brightRange').addEventListener('input', (ev) => {
  const v = Number(ev.target.value);
  $('#brightOut').textContent = v + ' %';
  Scene.setPref('bright', v);
});
for (const b of $$('#skyMode .tab')) b.classList.toggle('active', b.dataset.sky === mode);
  const has = Sky.hasLocation();
  $('#skyLocBtn').hidden = mode === 'off';
  $('#sceneLabel').hidden = mode === 'off';
  $('#sceneSelect').value = Sky.scenePref();
  const sceneOn = mode !== 'off' && Sky.scenePref() !== 'none';
  $('#sceneOptions').hidden = !sceneOn || !window.Scene;
  if (window.Scene) {
    const p = Scene.prefs();
    for (const b of $$('#cardStyle .tab')) b.classList.toggle('active', b.dataset.style === p.style);
    for (const b of $$('#animMode .tab')) b.classList.toggle('active', b.dataset.anim === String(p.anim));
    for (const b of $$('#progressMode .tab')) b.classList.toggle('active', b.dataset.progress === String(p.progress));
    $('#seasonSelect').value = p.season;
    $('#brightRange').value = p.bright;
    $('#brightOut').textContent = p.bright + ' %';
  }
  const place = Sky.place();
  $('#skyLocBtn').textContent = has ? 'Standort entfernen' : 'Standort fürs Wetter freigeben';
  $('#skyHint').textContent = mode === 'off'
    ? 'Schlichter dunkler Hintergrund.'
    : has
      ? `Der Himmel folgt der Tageszeit und dem Wetter an deinem Ort (Open-Meteo).${place?.name ? ` Erkannt: ${place.name}, Szene „${{ city: 'Großstadt', beach: 'Strand', town: 'Kleinstadt' }[place.type]}“.` : ''}`
      : 'Der Himmel folgt der Tageszeit. Für Sonne, Wolken oder Regen braucht die App deinen ungefähren Standort.';
}
$('#sceneSelect').addEventListener('change', (ev) => { Sky.setScene(ev.target.value); updateSkySettings(); updateLocHint(); });
for (const b of $$('#skyMode .tab')) b.addEventListener('click', () => { Sky.setMode(b.dataset.sky); updateSkySettings(); });
$('#skyLocBtn').addEventListener('click', async () => {
  if (Sky.hasLocation()) { Sky.forgetLocation(); updateSkySettings(); toast('Standort entfernt'); return; }
  $('#skyLocBtn').textContent = 'Frage Standort ab …';
  try {
    await Sky.requestLocation();
    toast('Wetter wird jetzt angezeigt');
  } catch (e) {
    toast(e.message);
  }
  updateSkySettings();
  updateLocHint();
});

/* ---------- Hinweis Standort (kein Pop-up, nur eine dezente Karte) ---------- */
const HINT_KEY = 'makros-lochint';
function updateLocHint() {
  const show = !!window.Sky && Sky.mode() !== 'off' && !Sky.hasLocation() && Sky.scenePref() === 'auto' && !localStorage.getItem(HINT_KEY);
  $('#locHint').hidden = !show;
}
function dismissLocHint() { localStorage.setItem(HINT_KEY, '1'); updateLocHint(); }
$('#locHintGo').addEventListener('click', () => {
  $('#openSettings').click();
  setTimeout(() => {
    const btn = $('#skyLocBtn');
    btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
    btn.classList.add('pulse');
    setTimeout(() => btn.classList.remove('pulse'), 2600);
  }, 250);
});
$('#locHintLater').addEventListener('click', () => { dismissLocHint(); toast('Du findest das jederzeit unter Einstellungen › Hintergrund'); });
$('#locHintClose').addEventListener('click', dismissLocHint);

/* ---------- Start ---------- */

render();
updateLocHint();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') render();
  else stopScanner();
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(console.error);
}

// Damit die Konsole beim Testen hilft
window.__makros = { get state() { return state; } };
