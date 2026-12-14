'use strict';
// Komfort-Funktionen: Favoriten, Vorlagen, Kopieren, Rezepte, Gewicht, Rest-Vorschläge, Serie, Vibration.
// Nutzt die Hilfsfunktionen und den Zustand aus app.js (gleicher globaler Bereich).

let addMode = 'day';      // 'day' = in den Tag eintragen, 'recipe' = Zutat fürs Rezept
let recipeDraft = null;

/* ---------- Löffel-Portionen für Öle, Soßen, Zucker & Co. ---------- */
// Grammangaben pro gestrichenem/üblichem Löffel (Richtwerte)
const SPOON_RULES = [
  { re: /(protein|eiwei(ss|ß)|whey)[ -]?(pulver|powder|shake)|\bwhey\b|en:protein-powders/, el: 10, tl: 4, scoop: 30, label: 'Pulver' },
  { re: /honig|honey|sirup|syrup|agave|ahorn|marmelade|konfit[uü]re|\bjam\b|gelee|en:honeys|en:syrups|en:jams/, el: 20, tl: 7, label: 'Honig/Sirup/Marmelade' },
  { re: /zucker|sugar|s[uü](ss|ß)stoff|erythrit|xylit|en:sugars/, el: 12, tl: 4, label: 'Zucker' },
  { re: /(öl|oel|oil)(\b|$|[^a-zäöüß])|olive|en:vegetable-oils|en:olive-oils|en:fats\b|chili ?crisp/, el: 10, tl: 4, label: 'Öl' },
  { re: /mayo|ketchup|senf|mustard|sauce|so(ss|ß)e|dressing|remoulade|aioli|pesto|sriracha|tabasco|essig|vinegar|\bdip\b|bbq|barbecue|hoisin|teriyaki|sambal|harissa|tahin|en:sauces|en:condiments|en:dressings|en:vinegars|en:mayonnaises|en:ketchups|en:mustards/, el: 15, tl: 5, label: 'Soße' },
  { re: /butter|margarine|nutella|nuss[- ]?nougat|aufstrich|en:spreads|en:butters|en:nut-butters/, el: 15, tl: 5, label: 'Aufstrich' },
  { re: /\bsalz|\bsalt\b|gew[uü]rz|pfeffer|paprikapulver|zimt|curry|br[uü]he|bouillon|backpulver|kakaopulver|natron|hefe|en:spices|en:salts|en:condiments-and-spices/, el: 9, tl: 3, label: 'Gewürz' },
];
function spoonInfo(food) {
  if (!food || food.isRecipe) return null;
  const text = (food.name + ' ' + (food.cats || []).join(' ')).toLowerCase();
  // Getränke und Hauptspeisen mit „Soße“ im Namen (z. B. „Nudeln in Tomatensoße“) nicht als Löffelware werten
  if (/nudeln|pasta|reis |gericht|pizza|en:meals|en:beverages|getr[aä]nk|thunfisch|sardine|makrele|hering|in [öo]l|ohne zucker|zuckerfrei|zuckermais|zuckerschote|melone|wurst|salami|schinken|keks|milch|brezel|croissant|kuchen|zopf|brot|br[oö]tchen|joghurt|quark|skyr|eis\b|riegel|chips/.test(text)) return null;
  for (const r of SPOON_RULES) if (r.re.test(text)) return r;
  return null;
}
function defaultGrams(food) {
  if (food.lastGrams) return food.lastGrams;
  const sp = spoonInfo(food);
  if (sp) {
    if (food.serving && food.serving <= 60) return food.serving;
    return sp.scoop || sp.el;
  }
  return food.serving || 100;
}

/* ---------- Vibration ---------- */
// Android & Co.: navigator.vibrate. iPhone (Safari ab iOS 18): ein unsichtbarer Schalter löst ein kurzes „Tick“ aus.
const hapticSwitch = (() => {
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:-200px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  const input = document.createElement('input');
  input.type = 'checkbox'; input.setAttribute('switch', ''); input.tabIndex = -1;
  label.append(input);
  document.body.append(label);
  return label;
})();
function haptic(kind) {
  if (!state.haptics) return;
  try {
    if (navigator.vibrate) { navigator.vibrate(kind === 'strong' ? [15, 50, 15] : 12); return; }
    hapticSwitch.click();
    if (kind === 'strong') setTimeout(() => hapticSwitch.click(), 90);
  } catch { /* egal */ }
}
function updateHapticUI() {
  for (const b of $$('#hapticMode .tab')) b.classList.toggle('active', (b.dataset.h === 'on') === state.haptics);
}
for (const b of $$('#hapticMode .tab')) b.addEventListener('click', () => {
  state.haptics = b.dataset.h === 'on'; save(); updateHapticUI(); haptic();
});
$('#openSettings').addEventListener('click', updateHapticUI);
function updateScanModeUI() {
  for (const b of $$('#scanModeTabs .tab')) b.classList.toggle('active', b.dataset.sm === state.scanMode);
}
for (const b of $$('#scanModeTabs .tab')) b.addEventListener('click', () => {
  state.scanMode = b.dataset.sm; save(); updateScanModeUI(); haptic();
  if (state.scanMode === 'photo') stopScanner(true);
});
$('#openSettings').addEventListener('click', updateScanModeUI);

/* ---------- Auswahl-Menü ---------- */
function actionSheet(title, actions, opts = {}) {
  $('#actionTitle').textContent = title;
  const body = $('#actionBody');
  body.replaceChildren();
  if (opts.hint) body.append(el('p', { class: 'hint' }, opts.hint));
  if (actions.length) {
    body.append(el('ul', { class: 'action-list' }, ...actions.map(([label, fn, sub]) => el('li', {},
      el('button', { type: 'button', onclick: () => { closeSheet('#actionSheet'); fn(); } }, label, sub ? el('span', { class: 'sub' }, sub) : null)))));
  }
  if (opts.node) body.append(opts.node);
  openSheet('#actionSheet');
}

/* ---------- Favoriten ---------- */
function isFav(key) { return !!(state.foods[key] && state.foods[key].fav); }
function updateFavStar() {
  const b = $('#favStar');
  if (!currentFood) { b.hidden = true; return; }
  b.hidden = false;
  const on = isFav(currentFood.key);
  b.textContent = on ? '★' : '☆';
  b.classList.toggle('on', on);
  b.setAttribute('aria-label', on ? 'Aus Favoriten entfernen' : 'Als Favorit merken');
}
$('#favStar').addEventListener('click', () => {
  const f = currentFood;
  if (!f) return;
  const ex = state.foods[f.key];
  if (ex) ex.fav = !ex.fav; else state.foods[f.key] = { ...f, fav: true };
  save(); updateFavStar(); haptic();
  toast(isFav(f.key) ? 'Als Favorit gemerkt ★' : 'Aus Favoriten entfernt');
});

function listRow(name, sub, right, onclick, action) {
  const li = el('li', { onclick },
    el('div', { class: 'row-main' }, el('span', { class: 'name' }, name), el('span', { class: 'kcal' }, right)),
    el('div', { class: 'sub' }, sub));
  if (action) {
    li.classList.add('has-action');
    li.append(el('button', { type: 'button', class: 'row-action', 'aria-label': action.label, onclick: (ev) => { ev.stopPropagation(); action.fn(); } }, action.icon));
  }
  return li;
}
function sumKcal(items) { return items.reduce((s, e) => s + calc(e.per100, e.grams).kcal, 0); }

function renderFavs() {
  const list = $('#favList');
  list.replaceChildren();
  const foods = Object.values(state.foods);
  const recipes = foods.filter(f => f.isRecipe).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const favs = foods.filter(f => f.fav && !f.isRecipe).sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0));

  if (addMode === 'day' && state.templates.length) {
    list.append(el('li', { class: 'group' }, 'Vorlagen (ganze Mahlzeit)'));
    for (const t of state.templates) {
      list.append(listRow(t.name, `${t.items.length} ${t.items.length === 1 ? 'Teil' : 'Teile'}: ${t.items.map(i => i.name).join(', ')}`,
        `${fmt(sumKcal(t.items))} kcal`,
        () => { closeSheet('#addSheet'); addEntries(t.items, targetMeal, `Vorlage „${t.name}“ eingefügt`); },
        { icon: '✕', label: `Vorlage ${t.name} löschen`, fn: () => deleteTemplate(t.id) }));
    }
  }
  list.append(el('li', { class: 'group' }, 'Eigene Rezepte'));
  for (const r of recipes) {
    list.append(listRow(r.name, `${fmt(r.serving)} g pro Portion · ${fmt(r.per100.kcal * r.serving / 100)} kcal`, `${fmt(r.per100.kcal)} kcal`,
      () => openAmount(r),
      addMode === 'day' ? { icon: '✎', label: `Rezept ${r.name} bearbeiten`, fn: () => { closeSheet('#addSheet'); openRecipe(r); } } : null));
  }
  if (addMode === 'day') list.append(el('li', { class: 'new-item', onclick: () => { closeSheet('#addSheet'); openRecipe(null); } }, '＋ Neues Rezept aus Zutaten'));
  else if (!recipes.length) list.append(el('li', { class: 'group', style: 'text-transform:none;letter-spacing:0;color:var(--muted)' }, 'Noch keine Rezepte'));

  list.append(el('li', { class: 'group' }, 'Favoriten ★'));
  if (favs.length) for (const f of favs) list.append(searchRow(f, subLine(f)));
  else list.append(el('li', { class: 'group', style: 'text-transform:none;letter-spacing:0;color:var(--muted);font-weight:600' },
    'Tippe beim Eintragen auf ☆, um ein Lebensmittel hier zu sammeln. Über ⋯ an einer Mahlzeit speicherst du sie als Vorlage.'));
}

/* ---------- Vorlagen & Kopieren ---------- */
function copyEntry(e, meal) {
  return { id: uid(), meal: meal || e.meal, foodKey: e.foodKey, name: e.name, brand: e.brand || '', grams: e.grams, per100: { ...e.per100 }, at: Date.now() };
}
function addEntries(items, meal, label) {
  if (!items.length) return;
  const key = dateKey(currentDate);
  const added = items.map(e => copyEntry(e, meal));
  (state.days[key] ||= []).push(...added);
  for (const e of added) if (state.foods[e.foodKey]) state.foods[e.foodKey].lastUsed = Date.now();
  save(); render(); haptic();
  const ids = new Set(added.map(a => a.id));
  toast(label, 'Rückgängig', () => {
    state.days[key] = (state.days[key] || []).filter(e => !ids.has(e.id));
    if (!state.days[key].length) delete state.days[key];
    save(); render();
  });
}
function prevDay() { const d = new Date(currentDate); d.setDate(d.getDate() - 1); return d; }
function prevWord() { return dayLabel(prevDay()) === 'Gestern' ? 'gestern' : 'vom Vortag'; }
function countText(n) { return `${n} ${n === 1 ? 'Eintrag' : 'Einträge'}`; }

function mealMenu(mealId) {
  const items = dayEntries().filter(e => e.meal === mealId);
  const y = (state.days[dateKey(prevDay())] || []).filter(e => e.meal === mealId);
  const actions = [];
  if (y.length) actions.push([`${mealName(mealId)} ${prevWord()} übernehmen`, () => addEntries(y, mealId, `${mealName(mealId)} ${prevWord()} übernommen`),
    `${countText(y.length)} · ${fmt(sumKcal(y))} kcal: ${y.map(e => e.name).join(', ')}`]);
  if (items.length) actions.push(['Als Vorlage speichern', () => askTemplateName(mealId, items), `${countText(items.length)} · ${fmt(sumKcal(items))} kcal`]);
  for (const t of state.templates) actions.push([`Vorlage einfügen: ${t.name}`, () => addEntries(t.items, mealId, `Vorlage „${t.name}“ eingefügt`), `${fmt(sumKcal(t.items))} kcal`]);
  actionSheet(mealName(mealId), actions, actions.length ? {} : { hint: `Noch nichts da: ${prevWord() === 'gestern' ? 'Gestern' : 'Am Vortag'} ist bei dieser Mahlzeit nichts eingetragen und es gibt noch keine Vorlagen. Trag etwas ein, dann kannst du die Mahlzeit hier als Vorlage speichern.` });
}
function askTemplateName(mealId, items) {
  const input = el('input', { value: `${mealName(mealId)}: ${items.slice(0, 2).map(i => i.name).join(', ')}${items.length > 2 ? ' …' : ''}`, 'aria-label': 'Name der Vorlage' });
  const form = el('form', { class: 'action-input', onsubmit: (ev) => {
    ev.preventDefault();
    const name = input.value.trim() || mealName(mealId);
    state.templates.unshift({ id: uid(), name, items: items.map(e => ({ foodKey: e.foodKey, name: e.name, brand: e.brand || '', grams: e.grams, per100: { ...e.per100 } })) });
    save(); closeSheet('#actionSheet'); haptic();
    toast(`Vorlage „${name}“ gespeichert. Du findest sie unter ⋯ und bei „Favoriten“.`);
  } }, el('label', { class: 'sublabel', style: 'margin:0' }, 'Name der Vorlage'), input, el('button', { class: 'btn primary full', type: 'submit' }, 'Vorlage speichern'));
  actionSheet('Als Vorlage speichern', [], { node: form });
  setTimeout(() => input.focus(), 100);
}
function deleteTemplate(id) {
  const idx = state.templates.findIndex(t => t.id === id);
  if (idx < 0) return;
  const [t] = state.templates.splice(idx, 1);
  save(); renderFavs(); haptic('strong');
  toast(`Vorlage „${t.name}“ gelöscht`, 'Rückgängig', () => { state.templates.splice(idx, 0, t); save(); renderFavs(); });
}
$('#copyDay').addEventListener('click', () => {
  const y = state.days[dateKey(prevDay())] || [];
  addEntries(y, null, `Alles ${prevWord()} übernommen`);
});

/* ---------- Rezepte ---------- */
function openRecipe(food) {
  recipeDraft = food
    ? { key: food.key, name: food.name, items: food.recipe.items.map(i => ({ ...i })), portions: food.recipe.portions, cooked: food.recipe.cooked || '' }
    : { key: null, name: '', items: [], portions: 1, cooked: '' };
  showRecipe();
}
function showRecipe() {
  const f = $('#recipeForm');
  f.elements.name.value = recipeDraft.name;
  f.elements.portions.value = recipeDraft.portions;
  f.elements.cooked.value = recipeDraft.cooked;
  $('#recipeTitle').textContent = recipeDraft.key ? 'Rezept bearbeiten' : 'Neues Rezept';
  $('#recipeDelete').hidden = !recipeDraft.key;
  renderRecipe();
  openSheet('#recipeSheet');
}
function stashRecipeForm() {
  const f = $('#recipeForm');
  recipeDraft.name = f.elements.name.value;
  recipeDraft.portions = f.elements.portions.value;
  recipeDraft.cooked = f.elements.cooked.value;
}
function recipeCalc() {
  const t = { kcal: 0, p: 0, c: 0, f: 0, g: 0 };
  for (const it of recipeDraft.items) {
    const v = calc(it.per100, it.grams);
    t.kcal += v.kcal; t.p += v.p; t.c += v.c; t.f += v.f; t.g += it.grams;
  }
  const cooked = parseNum(String(recipeDraft.cooked || ''));
  const weight = cooked > 0 ? cooked : t.g;
  const portions = Math.max(1, Math.round(parseNum(String(recipeDraft.portions || '1')) || 1));
  const per100 = weight > 0 ? { kcal: t.kcal / weight * 100, p: t.p / weight * 100, c: t.c / weight * 100, f: t.f / weight * 100 } : { kcal: 0, p: 0, c: 0, f: 0 };
  return { t, weight, portions, per100, serving: weight / portions };
}
function renderRecipe() {
  const ul = $('#recipeItems');
  ul.replaceChildren();
  recipeDraft.items.forEach((it, i) => {
    const kc = el('span', { class: 'ri-kcal' }, `${fmt(calc(it.per100, it.grams).kcal)} kcal`);
    const inp = el('input', { inputmode: 'decimal', value: String(round(it.grams)), 'aria-label': `Gramm ${it.name}` });
    inp.addEventListener('input', () => {
      const g = parseNum(inp.value);
      if (g > 0) { it.grams = g; kc.textContent = `${fmt(calc(it.per100, g).kcal)} kcal`; updateRecipePreview(); }
    });
    ul.append(el('li', {}, el('span', { class: 'ri-name' }, it.name), inp, el('span', { class: 'sub' }, 'g'), kc,
      el('button', { type: 'button', 'aria-label': `${it.name} entfernen`, onclick: () => { recipeDraft.items.splice(i, 1); renderRecipe(); } }, '✕')));
  });
  if (!recipeDraft.items.length) ul.append(el('li', { class: 'sub' }, 'Noch keine Zutaten. Füge sie per Scan, Suche oder manuell hinzu.'));
  updateRecipePreview();
}
function updateRecipePreview() {
  stashRecipeForm();
  const r = recipeCalc();
  const v = calc(r.per100, r.serving);
  $('#recipePreview').replaceChildren(
    el('div', {}, el('b', {}, fmt(v.kcal)), el('span', {}, 'kcal')),
    el('div', {}, el('b', {}, fmt(v.p, 1)), el('span', {}, 'Eiweiß')),
    el('div', {}, el('b', {}, fmt(v.c, 1)), el('span', {}, 'KH')),
    el('div', {}, el('b', {}, fmt(v.f, 1)), el('span', {}, 'Fett')));
  $('#recipeHint').textContent = recipeDraft.items.length
    ? `Pro Portion (${fmt(r.serving)} g). Ganzes Rezept: ${fmt(r.weight)} g, ${fmt(r.t.kcal)} kcal, ${fmt(r.per100.kcal)} kcal pro 100 g.`
    : '';
}
$('#recipeForm').addEventListener('input', (ev) => { if (ev.target.closest('#recipeItems')) return; updateRecipePreview(); });
$('#recipeAddItem').addEventListener('click', () => {
  stashRecipeForm();
  closeSheet('#recipeSheet');
  addMode = 'recipe';
  openAdd(targetMeal);
  if (activeTab === 'favs' || activeTab === 'photo') switchTab('search');
});
function addRecipeItem(food, grams) {
  recipeDraft.items.push({ foodKey: food.key, name: food.name, brand: food.brand || '', grams, per100: { ...food.per100 } });
  if (!state.foods[food.key]) state.foods[food.key] = { ...food, lastGrams: grams };
  save();
  haptic();
  closeSheet('#amountSheet');
  closeSheet('#addSheet'); // öffnet über onAddSheetClosed wieder das Rezept
  toast(`${food.name} hinzugefügt`);
}
function onAddSheetClosed() {
  if (addMode !== 'recipe') return;
  addMode = 'day';
  $('#mealLabel').hidden = false;
  if (recipeDraft) showRecipe();
}
$('#recipeCancel').addEventListener('click', () => { recipeDraft = null; closeSheet('#recipeSheet'); });
$('#recipeForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  stashRecipeForm();
  if (!recipeDraft.items.length) { toast('Bitte mindestens eine Zutat hinzufügen.'); return; }
  const name = recipeDraft.name.trim();
  if (!name) { toast('Bitte gib dem Rezept einen Namen.'); return; }
  const r = recipeCalc();
  const key = recipeDraft.key || 'recipe:' + uid();
  const old = state.foods[key] || {};
  state.foods[key] = {
    ...old, key, name, brand: 'Eigenes Rezept', img: '', per100: r.per100,
    serving: Math.round(r.serving), servingName: 'Portion', isRecipe: true,
    recipe: { items: recipeDraft.items, portions: r.portions, cooked: parseNum(String(recipeDraft.cooked || '')) || null },
    lastUsed: old.lastUsed || Date.now(),
  };
  save(); haptic();
  recipeDraft = null;
  closeSheet('#recipeSheet');
  toast(`Rezept „${name}“ gespeichert`);
  openAdd(targetMeal);
  switchTab('favs');
});
$('#recipeDelete').addEventListener('click', () => {
  const key = recipeDraft && recipeDraft.key;
  if (!key) return;
  const food = state.foods[key];
  delete state.foods[key];
  save(); haptic('strong');
  recipeDraft = null;
  closeSheet('#recipeSheet');
  toast(`Rezept „${food.name}“ gelöscht`, 'Rückgängig', () => { state.foods[key] = food; save(); });
});

/* ---------- Rest-Anzeige und Vorschläge ---------- */
function leftover(total, g) {
  return { kcal: g.kcal - total.kcal, p: g.p - total.p, c: g.c - total.c, f: g.f - total.f };
}
function suggestions(left, g) {
  const res = [];
  if (left.kcal < 60) return res;
  for (const f of Object.values(state.foods)) {
    if (!f.per100 || !(f.per100.kcal > 0)) continue;
    let grams = f.lastGrams || f.serving || 100;
    let v = calc(f.per100, grams);
    if (v.kcal > left.kcal * 1.05) {
      grams = Math.floor(grams * left.kcal / v.kcal / 5) * 5;
      if (grams < 15) continue;
      v = calc(f.per100, grams);
    }
    let score = 0;
    const w = { p: 1.6, c: 1, f: 1 };
    for (const m of ['p', 'c', 'f']) {
      const need = Math.max(0, left[m]);
      if (need > 0) score += w[m] * Math.min(v[m], need) / need * (need / Math.max(1, g[m]));
      score -= 2 * Math.max(0, v[m] - Math.max(0, left[m])) / Math.max(1, g[m]);
    }
    score += 0.2 * Math.min(1, v.kcal / left.kcal);
    if (f.fav) score += 0.05;
    res.push({ f, grams: Math.round(grams), v, score });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, 8);
}
let lastLeft = null, lastGoal = null;
function showSuggestions() {
  const list = suggestions(lastLeft, lastGoal);
  const parts = [];
  for (const [m, n] of [['p', 'Eiweiß'], ['c', 'KH'], ['f', 'Fett']]) if (lastLeft[m] > 1) parts.push(`${fmt(lastLeft[m])} g ${n}`);
  const head = `Noch ${fmt(lastLeft.kcal)} kcal${parts.length ? ` und ${parts.join(', ')}` : ''} offen. Passend aus deinen Lebensmitteln:`;
  if (!list.length) {
    actionSheet('Ideen für den Rest', [], { hint: Object.keys(state.foods).length ? 'Gerade passt nichts aus deinen Lebensmitteln gut in den Rest.' : 'Sobald du ein paar Lebensmittel eingetragen hast, schlage ich dir hier passende vor.' });
    return;
  }
  actionSheet('Ideen für den Rest', list.map(s => {
    const why = [];
    if (lastLeft.p > 1 && s.v.p >= 5) why.push(`deckt ${fmt(Math.min(s.v.p, lastLeft.p))} von ${fmt(lastLeft.p)} g Eiweiß`);
    return [`${s.f.name} · ${fmt(s.grams)} g`, () => {
      targetMeal = defaultMeal();
      openAmount(s.f);
      $('#grams').value = s.grams;
      updatePreview();
    }, `${fmt(s.v.kcal)} kcal · E ${fmt(s.v.p, 1)} · K ${fmt(s.v.c, 1)} · F ${fmt(s.v.f, 1)}${why.length ? ' · ' + why.join(', ') : ''}`];
  }), { hint: head });
}
$('#restIdeas').addEventListener('click', showSuggestions);

/* ---------- Serie ---------- */
function dayInGoal(d) {
  const t = dayTotals(dateKey(d));
  const g = goalsFor(d).kcal;
  return !!t && g > 0 && t.kcal >= g * 0.9 && t.kcal <= g * 1.1;
}
function streakInfo() {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  const todayIn = dayInGoal(d);
  let n = todayIn ? 1 : 0;
  d.setDate(d.getDate() - 1);
  while (n < 3660 && dayInGoal(d)) { n++; d.setDate(d.getDate() - 1); }
  return { n, todayIn };
}

/* ---------- Gewicht ---------- */
let weightRange = 90;
function weightSeries() {
  return Object.entries(state.weights)
    .map(([k, kg]) => { const [y, m, d] = k.split('-').map(Number); return { k, d: new Date(y, m - 1, d, 12), kg }; })
    .sort((a, b) => a.d - b.d);
}
// Geglätteter Trend (exponentiell, berücksichtigt Lücken zwischen Messungen)
function withTrend(series) {
  let tr = null, prev = null;
  return series.map(p => {
    if (tr === null) tr = p.kg;
    else { const days = Math.max(1, (p.d - prev) / 86400000); const a = 1 - Math.pow(0.8, days); tr = tr + a * (p.kg - tr); }
    prev = p.d;
    return { ...p, trend: tr };
  });
}
function weeklyRate(pts) {
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const from = pts.filter(p => (last.d - p.d) / 86400000 <= 28);
  if (from.length < 2) return null;
  const span = (last.d - from[0].d) / 86400000;
  if (span < 6) return null;
  return (last.trend - from[0].trend) / span * 7;
}
const fmtKg = (v, d = 1) => fmt(v, d);
const signed = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmt(Math.abs(v), d);

function renderWeightCard() {
  const pts = withTrend(weightSeries());
  const key = dateKey(currentDate);
  const todayKg = state.weights[key];
  const last = pts[pts.length - 1];
  $('#weightVal').textContent = todayKg ? `${fmtKg(todayKg)} kg` : last ? `zuletzt ${fmtKg(last.kg)} kg` : 'noch nichts';
  const mini = $('#weightMini');
  mini.replaceChildren();
  if (pts.length >= 2) {
    const recent = pts.slice(-30);
    const min = Math.min(...recent.map(p => Math.min(p.kg, p.trend))), max = Math.max(...recent.map(p => Math.max(p.kg, p.trend)));
    const t0 = recent[0].d.getTime(), t1 = recent[recent.length - 1].d.getTime();
    const X = t => 2 + (t1 > t0 ? (t - t0) / (t1 - t0) : 0.5) * 106, Y = v => 27 - (max > min ? (v - min) / (max - min) : 0.5) * 24;
    const s = svg('svg', { viewBox: '0 0 110 30', 'aria-hidden': 'true' });
    s.append(svg('polyline', { points: recent.map(p => `${X(p.d.getTime()).toFixed(1)},${Y(p.trend).toFixed(1)}`).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const lp = recent[recent.length - 1];
    s.append(svg('circle', { cx: X(lp.d.getTime()), cy: Y(lp.trend), r: 3, fill: 'var(--accent)' }));
    mini.append(s);
    const rate = weeklyRate(pts);
    mini.append(el('span', {}, `Trend ${fmtKg(last.trend)} kg`, rate !== null ? ` · ${signed(rate, 2)} kg/Woche` : ''));
  } else {
    mini.append(el('span', {}, pts.length ? 'Ab zwei Messungen siehst du hier deinen Trend.' : 'Tippe auf +, um dein Gewicht einzutragen.'));
  }
}
function openWeight() {
  const key = dateKey(currentDate);
  $('#weightInput').value = state.weights[key] ? String(state.weights[key]).replace('.', ',') : '';
  $('#weightFor').textContent = `Für ${dayLabel(currentDate) === 'Heute' ? 'heute' : dayLabel(currentDate)}. Am besten morgens nach dem Aufstehen wiegen.`;
  renderWeight();
  openSheet('#weightSheet');
}
$('#weightCard').addEventListener('click', openWeight);
$('#weightForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const v = parseNum($('#weightInput').value);
  if (!(v > 20 && v < 400)) { toast('Bitte dein Gewicht in kg eingeben, z. B. 82,4.'); return; }
  state.weights[dateKey(currentDate)] = Math.round(v * 10) / 10;
  save(); haptic(); renderWeight(); render();
  $('#weightInput').blur();
  toast('Gewicht gespeichert');
});
for (const b of $$('#weightRange .tab')) b.addEventListener('click', () => {
  weightRange = Number(b.dataset.wr);
  for (const x of $$('#weightRange .tab')) x.classList.toggle('active', x === b);
  renderWeight();
});

function renderWeight() {
  const all = withTrend(weightSeries());
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const startT = today.getTime() - weightRange * 86400000;
  const pts = all.filter(p => p.d.getTime() >= startT);
  const tip = $('#weightTip');
  const chartBox = $('#weightChart');
  if (!pts.length) {
    chartBox.replaceChildren(el('p', { class: 'hint' }, all.length ? 'In diesem Zeitraum gibt es keine Messung.' : 'Noch keine Messungen. Trag oben dein heutiges Gewicht ein.'));
    tip.textContent = '';
  } else {
    const W = 340, H = 170, padL = 34, padB = 20, padT = 10, padR = 8;
    const vals = pts.flatMap(p => [p.kg, p.trend]);
    let min = Math.min(...vals), max = Math.max(...vals);
    if (max - min < 2) { const mid = (max + min) / 2; min = mid - 1; max = mid + 1; }
    const pad = (max - min) * 0.12; min -= pad; max += pad;
    const t0 = startT, t1 = today.getTime();
    const X = t => padL + (t - t0) / (t1 - t0) * (W - padL - padR);
    const Y = v => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Gewichtsverlauf mit Trendlinie' });
    const step = (max - min) > 12 ? 5 : (max - min) > 5 ? 2 : (max - min) > 2.5 ? 1 : 0.5;
    for (let v = Math.ceil(min / step) * step; v <= max; v += step) {
      s.append(svg('line', { class: 'grid', x1: padL, x2: W - padR, y1: Y(v), y2: Y(v) }));
      s.append(svg('text', { class: 'axis', x: padL - 6, y: Y(v) + 3, 'text-anchor': 'end' }, fmt(v, step < 1 ? 1 : 0)));
    }
    const ticks = weightRange <= 30 ? 7 : weightRange <= 90 ? 30 : 91;
    for (let t = t1; t > t0; t -= ticks * 86400000) {
      const d = new Date(t);
      s.append(svg('text', { class: 'axis', x: X(t), y: H - 4, 'text-anchor': 'middle' }, d.toLocaleDateString('de-DE', weightRange > 90 ? { month: 'short' } : { day: 'numeric', month: 'numeric' })));
    }
    for (const p of pts) s.append(svg('circle', { class: 'w-dot', cx: X(p.d.getTime()), cy: Y(p.kg), r: pts.length > 60 ? 2 : 3 }));
    if (pts.length > 1) s.append(svg('polyline', { class: 'w-trend', points: pts.map(p => `${X(p.d.getTime()).toFixed(1)},${Y(p.trend).toFixed(1)}`).join(' ') }));
    const focus = svg('circle', { class: 'w-focus', r: 5, cx: -20, cy: -20 });
    s.append(focus);
    const hit = svg('rect', { x: padL, y: 0, width: W - padL - padR, height: H - padB, fill: 'transparent' });
    const show = (ev) => {
      const r = s.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width * W;
      let best = pts[0];
      for (const p of pts) if (Math.abs(X(p.d.getTime()) - x) < Math.abs(X(best.d.getTime()) - x)) best = p;
      focus.setAttribute('cx', X(best.d.getTime())); focus.setAttribute('cy', Y(best.kg));
      tip.replaceChildren(el('b', {}, `${best.d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })}: ${fmtKg(best.kg)} kg`), ` · Trend ${fmtKg(best.trend)} kg`);
    };
    hit.addEventListener('pointermove', show);
    hit.addEventListener('click', show);
    s.append(hit);
    chartBox.replaceChildren(s);
    tip.textContent = 'Tippe ins Diagramm für einzelne Werte.';
  }
  // Kennzahlen
  const last = all[all.length - 1];
  const stats = $('#weightStats');
  stats.replaceChildren();
  const stat = (label, value, unit) => el('div', { class: 'stat' }, el('div', { class: 'k' }, el('i'), label), el('div', { class: 'v' }, value, el('small', {}, unit)));
  if (last) {
    const rate = weeklyRate(all);
    const first = pts[0];
    stats.append(
      stat('Zuletzt', fmtKg(last.kg), ' kg'),
      stat('Trend', fmtKg(last.trend), ' kg'),
      stat('Tempo (4 Wochen)', rate === null ? '–' : signed(rate, 2), rate === null ? '' : ' kg/Woche'),
      stat(`Seit ${weightRange === 365 ? '1 Jahr' : weightRange + ' Tagen'}`, first && pts.length > 1 ? signed(last.trend - first.trend) : '–', first && pts.length > 1 ? ' kg' : ''));
  }
  // Liste
  const ul = $('#weightList');
  ul.replaceChildren(...all.slice().reverse().map(p => el('li', { class: 'has-action' },
    el('div', { class: 'row-main' }, el('span', { class: 'name' }, p.d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })), el('span', { class: 'kcal' }, `${fmtKg(p.kg)} kg`)),
    el('button', { type: 'button', class: 'row-action', 'aria-label': 'Messung löschen', onclick: () => {
      const kg = state.weights[p.k];
      delete state.weights[p.k];
      save(); haptic('strong'); renderWeight(); render();
      toast('Messung gelöscht', 'Rückgängig', () => { state.weights[p.k] = kg; save(); renderWeight(); render(); });
    } }, '✕'))));
  if (!all.length) ul.append(el('li', { class: 'sub' }, 'Noch keine Einträge.'));
}

/* ---------- Übersicht ergänzen ---------- */
function renderExtras(total, g) {
  // Rest
  const left = leftover(total, g);
  lastLeft = left; lastGoal = g;
  const rest = $('#restLine');
  const hasEntries = dayEntries().length > 0;
  if (hasEntries && left.kcal > 0) {
    const parts = [];
    for (const [m, n] of [['p', 'Eiweiß'], ['c', 'KH'], ['f', 'Fett']]) if (left[m] >= 1) parts.push(`${fmt(left[m])} g ${n}`);
    $('#restText').replaceChildren('Noch übrig: ', el('b', {}, parts.length ? parts.join(' · ') : `${fmt(left.kcal)} kcal`));
    $('#restIdeas').hidden = left.kcal < 60;
    rest.hidden = false;
  } else rest.hidden = true;

  // Serie (nur in der Heute-Ansicht)
  const st = $('#streak');
  const isToday = dayLabel(currentDate) === 'Heute';
  const s = isToday ? streakInfo() : { n: 0 };
  if (s.n >= 1) {
    st.textContent = s.todayIn
      ? `🔥 ${s.n} ${s.n === 1 ? 'Tag' : 'Tage'} in Folge im Ziel`
      : `🔥 Serie: ${s.n} ${s.n === 1 ? 'Tag' : 'Tage'} im Ziel. Bleib heute auch bei 90–110 %!`;
    st.hidden = false;
  } else st.hidden = true;

  // Tag vom Vortag übernehmen
  const y = state.days[dateKey(prevDay())] || [];
  const btn = $('#copyDay');
  btn.hidden = !y.length;
  if (y.length) btn.textContent = `⟳ Ganzen Tag ${prevWord()} übernehmen · ${fmt(sumKcal(y))} kcal`;

  renderWeightCard();
}

render();
