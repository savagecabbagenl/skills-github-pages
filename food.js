// ---------- Food / calorie tracker ----------
// Uses globals from index.html: $, $$, esc, entries, putEntry, removeEntry, store, setLS, toast, today, addDays, refreshAll.
// Food search: Open Food Facts (packaged foods, barcodes; free, no key) and USDA FoodData Central (generic foods; DEMO_KEY or your own key).
// Only the search words or barcode are sent to those services. Nothing else about your log is.

const FOODLIB_KEY = 'healthlog.foods';
const SETTINGS_KEY = 'healthlog.settings';
let foodLib = (() => { try { return JSON.parse(localStorage.getItem(FOODLIB_KEY)) || {}; } catch { return {}; } })();
let settings = (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } })();
const saveLib = () => { setLS(FOODLIB_KEY, JSON.stringify(foodLib)); if (window.afterSave) window.afterSave(); };
const saveSettings = () => { settings._ts = Date.now(); dataVer++; setLS(SETTINGS_KEY, JSON.stringify(settings)); if (window.afterSave) window.afterSave(); };
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const r0 = n => Math.round(n || 0), r1 = n => Math.round((n || 0) * 10) / 10;
let foodDate = today();

function defaultMeal() { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snacks'; }

// ----- Normalise foods from each source to {id, name, brand, per100:{kcal,p,c,f,fib}, servings:[{label,g}], source, code}
function fromOFF(p) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n['energy_100g'] != null) kcal = n['energy_100g'] / 4.184; // kJ -> kcal
  if (kcal == null) return null;
  const servings = [];
  const sq = parseFloat(p.serving_quantity);
  if (sq > 0) servings.push({ label: `serving (${p.serving_size || sq + ' g'})`, g: sq });
  const en = p.product_name_en || (p.lang === 'en' ? p.product_name : '');
  return { id: 'off:' + p.code, en: !!en, ca: (p.countries_tags || []).includes('en:canada'), name: en || p.product_name || p.generic_name_en || p.generic_name || 'Unnamed product', brand: (p.brands || '').split(',')[0].trim(),
    per100: { kcal: +kcal, p: +(n.proteins_100g || 0), c: +(n.carbohydrates_100g || 0), f: +(n.fat_100g || 0), fib: +(n.fiber_100g || 0) },
    servings, source: 'Open Food Facts', code: p.code };
}
function fromUSDA(fd) {
  const val = (...ids) => { for (const id of ids) { const x = (fd.foodNutrients || []).find(n => n.nutrientId === id || String(n.nutrientNumber) === String(id)); if (x && x.value != null) return x.value; } return null; };
  let kcal = val(1008, 208, 2047, 2048);
  if (kcal == null) { const kj = val(1062); if (kj != null) kcal = kj / 4.184; }
  if (kcal == null) return null;
  const servings = (fd.foodMeasures || []).filter(m => m.gramWeight > 0 && m.disseminationText && m.disseminationText !== 'Quantity not specified')
    .slice(0, 6).map(m => ({ label: m.disseminationText, g: m.gramWeight }));
  if (fd.servingSize && /^g$/i.test(fd.servingSizeUnit || '')) servings.unshift({ label: `serving (${fd.servingSize} g)`, g: fd.servingSize });
  return { id: 'usda:' + fd.fdcId, name: fd.description, brand: fd.brandOwner || '', per100: { kcal, p: val(1003, 203) || 0, c: val(1005, 205) || 0, f: val(1004, 204) || 0, fib: val(1079, 291) || 0 },
    servings, source: 'USDA', code: String(fd.fdcId) };
}

const OFF_FIELDS = 'code,product_name,product_name_en,generic_name,generic_name_en,lang,countries_tags,brands,nutriments,serving_size,serving_quantity';

// Network helper: timeout plus automatic retries, so a slow or flaky response doesn't need you to search again.
async function getJSON(url, { timeout = 9000, retries = 2 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctl.signal }); clearTimeout(t);
      if (r.status === 429) { const e = new Error('rate'); e.rate = true; throw e; }
      if (r.status >= 500) throw new Error('server ' + r.status);
      if (!r.ok) { const e = new Error('http ' + r.status); e.fatal = true; throw e; }
      return await r.json();
    } catch (e) { clearTimeout(t); lastErr = e; if (e.fatal || e.rate) throw e; if (i < retries) await new Promise(res => setTimeout(res, 700 * (i + 1))); }
  }
  throw lastErr;
}
const englishFirst = list => { const en = list.filter(f => f.en); const out = en.length >= 3 ? en : [...en, ...list.filter(f => !f.en)];
  return out.sort((a, b) => (b.ca === true) - (a.ca === true)); };
async function offBarcode(code) {
  const j = await getJSON(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?lc=en&fields=${OFF_FIELDS}`);
  return j.status === 1 && j.product ? fromOFF({ ...j.product, code: j.product.code || code }) : null;
}
async function offSearch(q) {
  try {
    const j = await getJSON(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&langs=en&page_size=30&fields=${OFF_FIELDS}`, { retries: 1 });
    const hits = (j.hits || []).map(fromOFF).filter(Boolean);
    if (hits.length) return englishFirst(hits).slice(0, 15); throw 0;
  } catch {
    const j = await getJSON(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&json=1&lc=en&page_size=30&fields=${OFF_FIELDS}`, { timeout: 12000 });
    return englishFirst((j.products || []).map(fromOFF).filter(Boolean)).slice(0, 15);
  }
}
async function usdaSearch(q) {
  const key = settings.usdaKey || 'DEMO_KEY';
  try {
    const j = await getJSON(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&pageSize=15&dataType=${encodeURIComponent('Survey (FNDDS),Foundation,SR Legacy')}`);
    return (j.foods || []).map(fromUSDA).filter(Boolean);
  } catch (e) {
    if (e.rate || (e.fatal && !settings.usdaKey)) throw new Error(settings.usdaKey ? 'USDA is limiting searches right now. Try again in a minute.' : 'USDA search limit reached on the shared demo key. Add your own free key in Settings (takes 1 minute).');
    throw new Error('USDA didn\'t respond.');
  }
}

// ----- Food tab rendering
function foodDayEntries(d) { return entries.filter(e => e.type === 'food' && e.date === d); }
function sumFood(list) { return list.reduce((s, e) => ({ kcal: s.kcal + (e.kcal || 0), p: s.p + (e.p || 0), c: s.c + (e.c || 0), f: s.f + (e.f || 0), fib: s.fib + (e.fib || 0) }), { kcal: 0, p: 0, c: 0, f: 0, fib: 0 }); }

// ----- Targets
// Weights, Health days and goals sorted by date, rebuilt only when something changed. The game asks for targets on every logged day.
let idx = null, idxVer = -1, targetCache = {};
function index() {
  if (idx && idxVer === dataVer) return idx;
  const date = (a, b) => a.date.localeCompare(b.date);
  idx = { weights: entries.filter(e => e.type === 'weight' || (e.type === 'healthday' && e.weightKg != null)).map(e => ({ date: e.date, kg: +(e.kg ?? e.weightKg) })).filter(w => w.kg > 0).sort(date),
    active: entries.filter(e => e.type === 'healthday' && e.activeKcal != null).map(e => ({ date: e.date, kcal: +e.activeKcal })).sort(date),
    goals: entries.filter(e => e.type === 'goals').sort(date) };
  idxVer = dataVer; targetCache = {};
  return idx;
}
const lastUpTo = (list, d) => { for (let i = list.length - 1; i >= 0; i--) if (!d || list[i].date <= d) return list[i]; return null; };
const latestWeight = upTo => lastUpTo(index().weights, upTo)?.kg ?? null;
function avgActive(d) {
  const since = addDays(d, -7), v = index().active.filter(a => a.date > since && a.date <= d).map(a => a.kcal);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
// The profile and goals in force on a date: the latest saved on or before it, else the earliest one, else today's settings.
const goalsFor = d => { const g = index().goals; return lastUpTo(g, d) || g[0] || settings; };
// {kcal, p, c, f, fib, why} or null if the profile is incomplete.
function targets(d) {
  index(); if (d in targetCache) return targetCache[d];
  return targetCache[d] = computeTargets(d);
}
const targetsFor = targets;
function computeTargets(d) {
  const S = goalsFor(d), kg = latestWeight(d) ?? +(S.weight || settings.weight || 0), cm = +S.height, age = +S.age;
  let t = null;
  if (kg && cm && age) {
    const bmr = 10 * kg + 6.25 * cm - 5 * age + (S.sex === 'f' ? -161 : 5);
    const act = +(S.activity || 1.2);
    let exercise, exWhy;
    if (S.useHealth) {
      const hd = index().active.find(a => a.date === d);
      const a = hd ? hd.kcal : avgActive(d);
      exercise = a ?? 250; exWhy = hd ? `${r0(exercise)} kcal exercise that day (Health)` : a != null ? `${r0(exercise)} kcal exercise (7-day Health average)` : '250 kcal exercise (no Health data yet)';
    } else { exercise = 250; exWhy = 'about 250 kcal a day for the 5-day plan'; }
    const goalAdj = +(S.goal ?? 0);
    const floor = S.sex === 'f' ? 1200 : 1500;
    const kcal = Math.max(floor, Math.round((bmr * act + exercise + goalAdj) / 10) * 10);
    const p = Math.round(kg * +(S.proteinPerKg || 1.6));
    const f = Math.round(kcal * 0.28 / 9);
    const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
    const fib = Math.max(30, Math.round(kcal / 1000 * 14));
    const bmi = kg / Math.pow(cm / 100, 2);
    t = { kcal, p, c, f, fib, why: `BMR ${r0(bmr)} × ${act} activity + ${exWhy}${goalAdj ? ` ${goalAdj > 0 ? '+' : '-'} ${Math.abs(goalAdj)} for your goal` : ''} = ${kcal} kcal. Protein ${S.proteinPerKg || 1.6} g/kg at ${r1(kg)} kg, fat 28% of calories, carbs the rest, fibre 14 g per 1000 kcal (at least 30). BMI ${r1(bmi)}.` };
  }
  const o = { kcal: +S.kcalGoal, p: +S.proteinGoal, c: +S.carbGoal, f: +S.fatGoal };
  if (Object.values(o).some(Boolean)) {
    t = t || { kcal: 0, p: 0, c: 0, f: 0, fib: 30, why: '' };
    Object.entries(o).forEach(([k, v]) => { if (v) t[k] = v; });
    t.why += ' Some targets are your own overrides.';
  }
  return t;
}
function macroRow(label, got, goal, unit, overIsBad = true) {
  const pct = goal ? Math.min(100, got / goal * 100) : 0;
  const over = goal && got > goal * 1.05;
  const color = !goal ? 'var(--line)' : over && overIsBad ? 'var(--slip)' : got >= goal * 0.9 ? 'var(--good)' : 'var(--accent2)';
  return `<div class="mrow"><span>${label}</span><div class="bar" aria-hidden="true"><div style="width:${pct}%;background:${color}"></div></div>
    <span><b>${r0(got)}</b>${goal ? `<span class="hint"> / ${r0(goal)}${unit}</span>` : unit}</span></div>`;
}

function renderFood() {
  $('#f-date').value = foodDate;
  const list = foodDayEntries(foodDate), tot = sumFood(list);
  const t = targets(foodDate);
  const hd = entries.find(e => e.type === 'healthday' && e.date === foodDate);
  $('#f-summary').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="v">${r0(tot.kcal)}${t?.kcal ? `<span class="hint"> / ${t.kcal}</span>` : ''}</div><div class="k">kcal eaten${t?.kcal ? `, ${r0(Math.abs(t.kcal - tot.kcal))} ${t.kcal >= tot.kcal ? 'left' : 'over'}` : ''}</div></div>
      <div class="stat"><div class="v">${r0(tot.p)}${t?.p ? `<span class="hint"> / ${t.p}</span>` : ''} g</div><div class="k">protein</div></div>
    </div>
    ${macroRow('Energy', tot.kcal, t?.kcal, ' kcal', false)}
    ${macroRow('Protein', tot.p, t?.p, ' g', false)}
    ${macroRow('Carbs', tot.c, t?.c, ' g')}
    ${macroRow('Fat', tot.f, t?.f, ' g')}
    ${macroRow('Fibre', tot.fib, t?.fib, ' g', false)}
    ${t ? '' : `<div class="hint" style="margin-top:8px">Fill in <a href="#" id="f-open-profile">your profile</a> in Settings to get recommended calories and macros.</div>`}
    ${hd?.activeKcal != null ? `<div class="hint" style="margin-top:6px">Active burn: ${esc(hd.activeKcal)} kcal (Health)</div>` : ''}`;
  const op = $('#f-open-profile'); if (op) op.onclick = ev => { ev.preventDefault(); if (show('settings')) $('#f-profile').open = true; };
  $('#f-explain').textContent = targets(today())?.why || '';
  renderWeight(); renderLib();
  $('#f-meals').innerHTML = MEALS.map(m => {
    const items = list.filter(e => e.meal === m), mt = sumFood(items);
    return `<div class="meal"><div class="mealhead"><b>${m}</b><span class="hint">${r0(mt.kcal)} kcal</span></div>
      ${items.map(e => `<div class="fitem" data-id="${esc(e.id)}"><div><div>${esc(e.name)}</div><div class="hint">${esc(e.brand ? e.brand + ' · ' : '')}${esc(e.amountText || '')}</div></div>
        <div class="kc">${r0(e.kcal)}</div><button class="x" data-del="${esc(e.id)}" type="button" aria-label="Delete ${esc(e.name)}">×</button></div>`).join('')}
      <div class="row"><button type="button" class="ghost" data-add="${m}">+ Add food</button><button type="button" class="ghost" data-copy="${m}">Copy from yesterday</button></div></div>`;
  }).join('');
  $$('#f-meals [data-add]').forEach(b => b.onclick = () => openFoodSearch(b.dataset.add));
  $$('#f-meals [data-del]').forEach(b => b.onclick = () => removeEntry(b.dataset.del, `${entries.find(x => x.id === b.dataset.del)?.name || 'Food'} deleted`));
  $$('#f-meals .fitem > div:first-child').forEach(d => d.onclick = () => { const e = entries.find(x => x.id === d.parentElement.dataset.id); if (e) openPortion(e.food || foodLib[e.foodId], e.meal, e); });
  $$('#f-meals [data-copy]').forEach(b => b.onclick = () => copyMeal(b.dataset.copy));
}
function copyMeal(meal) {
  const yd = addDays(foodDate, -1);
  const items = foodDayEntries(yd).filter(e => e.meal === meal);
  if (!items.length) return toast(`No ${meal.toLowerCase()} logged on ${yd}`);
  const before = gameBefore();
  items.forEach(e => entries.push({ ...e, id: crypto.randomUUID(), date: foodDate, when: undefined, savedAt: new Date().toISOString() }));
  entries.sort(byWhen); store(entries); refreshAll(); savedToast(`Copied ${items.length} item${items.length > 1 ? 's' : ''}`); gameAfter(before);
}

// ----- Search sheet
let searchMeal = 'Breakfast', searchSeq = 0;
function openFoodSearch(meal) {
  searchMeal = meal || defaultMeal();
  $('#fs-title').textContent = `Add to ${searchMeal}`;
  $('#fs-q').value = ''; pendingQty = null; showLocalResults('');
  $('#food-search').classList.add('on'); document.body.style.overflow = 'hidden';
}
function closeFoodSearch() { stopScan(); pendingQty = null; $('#food-search').classList.remove('on'); document.body.style.overflow = ''; }
function libRecent() {
  const last = {}; entries.filter(e => e.type === 'food' && e.foodId).forEach(e => { last[e.foodId] = e.savedAt || e.date; });
  return Object.values(foodLib).sort((a, b) => (last[b.id] || '').localeCompare(last[a.id] || ''));
}
const isFav = f => !!foodLib[f.id]?.fav;
const starBtn = (f, i) => `<button type="button" class="star ${isFav(f) ? 'on' : ''}" data-star="${i}" aria-label="Favourite" aria-pressed="${isFav(f)}">${isFav(f) ? '★' : '☆'}</button>`;
function toggleFav(f) {
  foodLib[f.id] = { ...(foodLib[f.id] || f), fav: !isFav(f), _ts: Date.now() }; saveLib();
  toast(foodLib[f.id].fav ? `★ ${f.name} added to favourites` : `Removed from favourites`);
}
function resultRow(f, i) {
  return `<div class="fres" data-i="${i}"><div><div>${esc(f.name)}</div><div class="hint">${esc([f.brand, f.source].filter(Boolean).join(', '))}</div></div>
    <div class="kc">${r0(f.per100.kcal)}<div class="hint">/100 g</div></div>${starBtn(f, i)}</div>`;
}
// Favourites first, then the rest of the library by most recently used.
function libMatches(ql, n) {
  const all = libRecent().filter(f => !ql || (f.name + ' ' + (f.brand || '')).toLowerCase().includes(ql));
  return [all.filter(isFav).sort((a, b) => a.name.localeCompare(b.name)), all.filter(f => !isFav(f)).slice(0, n)];
}
let shownResults = [];
function paintResults(groups) {
  shownResults = []; let html = '';
  groups.forEach(([title, list, note, retryKey]) => {
    if (!list.length && !note) return;
    html += `<div class="rgroup">${esc(title)}</div>` + (note ? `<div class="hint" style="padding:4px 0 8px">${esc(note)}${retryKey ? ` <button type="button" class="ghost" data-retry="${retryKey}" style="padding:4px 10px;margin-left:6px">Retry</button>` : ''}</div>` : '');
    list.forEach(f => { html += resultRow(f, shownResults.length); shownResults.push(f); });
  });
  $('#fs-results').innerHTML = html || '<div class="hint">No matches.</div>';
  $$('#fs-results .fres').forEach(d => d.onclick = () => openPortion(shownResults[+d.dataset.i], searchMeal));
  $$('#fs-results [data-retry]').forEach(b => b.onclick = () => retryFns[b.dataset.retry]?.());
  $$('#fs-results .star').forEach(b => b.onclick = ev => { ev.stopPropagation(); const f = shownResults[+b.dataset.star]; toggleFav(f);
    press(b, isFav(f)); b.textContent = isFav(f) ? '★' : '☆'; });
}
// "1 cup cucumber slices", "2 eggs", "150 g chicken": split the amount and unit off the search words.
const NUMWORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, half: 0.5, '½': 0.5, '¼': 0.25, '¾': 0.75 };
const UNIT_RE = '(cups?|tbsps?|tablespoons?|tsps?|teaspoons?|slices?|g|grams?|oz|ounces?|ml|medium|large|small|pieces?|scoops?|cans?|bottles?|glass(?:es)?|bowls?|handfuls?|servings?)';
let pendingQty = null;
function parseQty(q) {
  const m = q.match(new RegExp(`^\\s*(\\d+(?:[.,]\\d+)?|\\d+\\/\\d+|a|an|one|two|three|four|half|½|¼|¾)\\s*${UNIT_RE}?\\.?\\s+(?:of\\s+)?(.+)$`, 'i'));
  if (!m) return { term: q, qty: null };
  let amt = m[1].toLowerCase(); amt = NUMWORDS[amt] ?? (amt.includes('/') ? amt.split('/')[0] / amt.split('/')[1] : parseFloat(amt.replace(',', '.')));
  return { term: m[3], qty: { amt, unit: (m[2] || '').toLowerCase() } };
}
const STOP = new Set(['slice', 'slices', 'sliced', 'chopped', 'diced', 'fresh', 'raw', 'some', 'of', 'cup', 'cups', 'plain']);
const cleanTerm = t => t.split(/\s+/).filter(w => !STOP.has(w.toLowerCase())).join(' ') || t;
function unitIndex(units, qty) {
  if (!qty) return null;
  const leadNum = l => { const m = l.match(/^\s*(\d+\/\d+|\d+(?:\.\d+)?)/); return m ? (m[1].includes('/') ? m[1].split('/')[0] / m[1].split('/')[1] : +m[1]) : 1; };
  const u = qty.unit.replace(/(es|s)$/, '').replace(/^tablespoon$/, 'tbsp').replace(/^teaspoon$/, 'tsp');
  if (/^(g|gram)$/.test(u)) return { i: 0, amount: qty.amt };
  if (/^(oz|ounce)$/.test(u)) { const i = units.findIndex(x => /\boz\b/.test(x.label)); return i > 0 ? { i, amount: qty.amt / leadNum(units[i].label) } : { i: 0, amount: Math.round(qty.amt * 28.35) }; }
  if (u === 'ml') return { i: 0, amount: qty.amt };
  const cands = units.map((x, k) => k).filter(k => k > 0 && (!u || units[k].label.toLowerCase().includes(u)));
  const i = cands.find(k => leadNum(units[k].label) === qty.amt) ?? cands.find(k => leadNum(units[k].label) === 1) ?? cands[0] ?? -1;
  return i > 0 ? { i, amount: Math.round(qty.amt / leadNum(units[i].label) * 100) / 100 } : null;
}

function showLocalResults(q) {
  const { term } = parseQty(q); const ql = cleanTerm(term).toLowerCase();
  const [fav, rest] = libMatches(q ? ql : '', 15);
  const common = q ? commonSearch(cleanTerm(term)) : [];
  let cnf = q ? cnfSearch(cleanTerm(term)) : [];
  if (q && cnf === null) { cnf = []; loadCNF().then(() => { if ($('#fs-q').value.trim() === q) showLocalResults(q); }); }
  paintResults([['★ Favourites', fav], ['Common foods', common], ['Canadian Nutrient File', cnf], [q ? 'My food library' : 'Recent', rest, fav.length || rest.length || common.length ? '' : (q ? '' : 'Every food you log is saved to your library for quick re-adding. Tap ☆ to make it a favourite.')]]);
}
// Remote search: each source fills in on its own; a failed source shows why, with a Retry button.
let remote = {};
async function runSearch() {
  const q = $('#fs-q').value.trim(); if (!q) return showLocalResults('');
  if (/^\d{8,14}$/.test(q)) return lookupBarcode(q);
  const { term, qty } = parseQty(q); pendingQty = qty; const t = cleanTerm(term);
  const seq = ++searchSeq;
  const [fav, mine] = libMatches(t.toLowerCase(), 8);
  const common = commonSearch(t);
  await loadCNF(); const cnf = cnfSearch(t) || [];
  if (seq !== searchSeq) return;
  remote = { usda: { state: 'loading' }, off: { state: 'loading' } };
  const paint = () => {
    if (seq !== searchSeq) return;
    const grp = (title, r) => [title, r.state === 'ok' ? r.list : [], r.state === 'loading' ? 'Searching…' : r.state === 'error' ? r.msg : r.state === 'ok' && !r.list.length ? 'No matches.' : '', r.state === 'error' ? r.key : null];
    paintResults([['★ Favourites', fav], ['My food library', mine], ['Common foods', common], ['Canadian Nutrient File (Health Canada)', cnf, cnf.length ? '' : ''],
      grp('More generic foods (USDA)', remote.usda), grp('Packaged and branded foods (Open Food Facts)', remote.off)]);
  };
  const go = (key, fn) => { remote[key] = { state: 'loading' }; paint();
    fn(t).then(list => { remote[key] = { state: 'ok', list }; }, e => { remote[key] = { state: 'error', key, msg: e.message && !/abort|fetch|network|load failed/i.test(e.message) ? e.message : 'Couldn\'t reach the food database (slow connection or busy). Tap Retry.' }; }).finally(paint); };
  retryFns = { usda: () => go('usda', usdaSearch), off: () => go('off', offSearch) };
  go('usda', usdaSearch); go('off', offSearch);
}
let retryFns = {};
async function lookupBarcode(code) {
  pendingQty = null;
  const known = Object.values(foodLib).find(f => f.code === code);
  if (known) return openPortion(known, searchMeal);
  toast('Looking up ' + code);
  try { const f = await offBarcode(code); if (f) openPortion(f, searchMeal); else { toast('Not in Open Food Facts. Add it as a custom food.'); openCustom(code); } }
  catch { toast('Lookup failed (offline?)'); }
}

// ----- Barcode scanning (native BarcodeDetector where available, otherwise the bundled ZXing library)
let scanStop = null;
function loadZXing() {
  if (window.ZXing) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/zxing.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
async function startScan() {
  const box = $('#scanbox'), video = $('#scanvideo'); box.style.display = 'block';
  const done = code => { stopScan(); if (navigator.vibrate) navigator.vibrate(60); lookupBarcode(code); };
  try {
    if ('BarcodeDetector' in window) {
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = stream; await video.play(); let live = true;
      scanStop = () => { live = false; stream.getTracks().forEach(t => t.stop()); };
      const tick = async () => { if (!live) return; try { const c = await det.detect(video); if (c[0]) return done(c[0].rawValue); } catch { } requestAnimationFrame(tick); };
      tick();
    } else {
      await loadZXing();
      const hints = new Map(); hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]);
      const reader = new ZXing.BrowserMultiFormatReader(hints);
      scanStop = () => reader.reset();
      await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video, (result) => { if (result) done(result.getText()); });
    }
  } catch (err) { stopScan(); toast('Camera unavailable. Type the barcode number instead.'); }
}
function stopScan() { if (scanStop) { try { scanStop(); } catch { } scanStop = null; } const box = $('#scanbox'); if (box) box.style.display = 'none'; }

// ----- Portion sheet
let portionFood = null, portionMeal = null, portionEdit = null;
function openPortion(food, meal, editEntry) {
  if (!food) return toast('Food details missing');
  portionFood = food; portionMeal = meal; portionEdit = editEntry || null;
  $('#pf-name').textContent = food.name; paintPfStar(); $('#pf-sub').textContent = [food.brand, food.source].filter(Boolean).join(' · ');
  const units = portionUnits();
  $('#pf-unit').innerHTML = units.map((u, i) => `<option value="${i}">${esc(u.label)}</option>`).join('');
  const last = editEntry || [...entries].reverse().find(e => e.type === 'food' && e.foodId === food.id);
  const pq = !editEntry && unitIndex(units, pendingQty);
  if (pq) { $('#pf-unit').value = pq.i; $('#pf-amt').value = pq.amount; }
  else if (last) { const ui = units.findIndex(u => u.label === last.unitLabel); $('#pf-unit').value = ui >= 0 ? ui : 0; $('#pf-amt').value = ui >= 0 ? last.amount : last.grams; }
  else if (food.servings?.length) { $('#pf-unit').value = 1; $('#pf-amt').value = 1; }
  else { $('#pf-unit').value = 0; $('#pf-amt').value = 100; }
  $('#pf-meal').innerHTML = MEALS.map(m => `<option ${m === meal ? 'selected' : ''}>${m}</option>`).join('');
  $('#pf-add').textContent = editEntry ? 'Update' : 'Add';
  portionCalc(); $('#portion').classList.add('on'); $('#portion-bg').classList.add('on');
}
function paintPfStar() { const b = $('#pf-star'); b.textContent = isFav(portionFood) ? '★' : '☆'; press(b, isFav(portionFood)); }
$('#pf-star').onclick = () => { toggleFav(portionFood); paintPfStar(); };
function portionUnits() { return [{ label: 'grams', g: 1 }, ...(portionFood.servings || [])]; }
function portionCalc() {
  const u = portionUnits()[+$('#pf-unit').value], amt = parseFloat(String($('#pf-amt').value).replace(',', '.')) || 0, g = amt * u.g, k = g / 100, n = portionFood.per100;
  const res = { grams: g, kcal: n.kcal * k, p: n.p * k, c: n.c * k, f: n.f * k, fib: n.fib * k };
  $('#pf-out').innerHTML = `<b>${r0(res.kcal)} kcal</b>, P ${r1(res.p)} g, C ${r1(res.c)} g, F ${r1(res.f)} g${u.g !== 1 ? ` <span class="hint">(${r0(g)} g)</span>` : ''}`;
  return { ...res, amount: amt, unitLabel: u.label };
}
// The typed amount ("3 eggs") lasts only as long as the search it was typed in.
function closePortion() { if (!$('#food-search').classList.contains('on')) pendingQty = null; $('#portion').classList.remove('on'); $('#portion-bg').classList.remove('on'); }
function addPortion() {
  const r = portionCalc(); if (!r.grams) return toast('Enter an amount');
  const f = portionFood;
  // Photo estimates are one-offs: they join the library only when asked to.
  if (!String(f.id).startsWith('est:') || foodLib[f.id]) { foodLib[f.id] = { ...f, fav: !!foodLib[f.id]?.fav, _ts: Date.now() }; saveLib(); }
  const meal = $('#pf-meal').value;
  const e = { ...portionEdit, id: portionEdit?.id || crypto.randomUUID(), type: 'food', date: portionEdit?.date || foodDate, meal,
    foodId: f.id, food: { ...f }, name: f.name, brand: f.brand, source: f.source, amount: r.amount, unitLabel: r.unitLabel,
    amountText: r.unitLabel === 'grams' ? `${r1(r.amount)} g` : `${r1(r.amount)} × ${r.unitLabel}`, grams: r1(r.grams),
    kcal: r1(r.kcal), p: r1(r.p), c: r1(r.c), f: r1(r.f), fib: r1(r.fib) };
  const edited = !!portionEdit, before = gameBefore();
  putEntry(e); closePortion(); closeFoodSearch(); savedToast(`${edited ? 'Updated' : 'Added'} ${r0(r.kcal)} kcal`); gameAfter(before);
}

// ----- Custom food
function openCustom(code) {
  $('#cf-code').value = code || ''; ['#cf-name', '#cf-brand', '#cf-kcal', '#cf-p', '#cf-c', '#cf-f', '#cf-serv'].forEach(q => $(q).value = '');
  $('#custom').classList.add('on'); $('#custom-bg').classList.add('on');
}
function saveCustom() {
  const num = q => parseFloat(String($(q).value).replace(',', '.')) || 0;
  const name = $('#cf-name').value.trim(); if (!name || !$('#cf-kcal').value) return toast('Name and kcal are needed');
  const per = $('#cf-per').value, serv = num('#cf-serv');
  // Values may be entered per 100 g or per serving; store per 100 g.
  const factor = per === '100' ? 1 : (serv > 0 ? 100 / serv : null);
  let food;
  if (factor) food = { id: 'my:' + crypto.randomUUID(), name, brand: $('#cf-brand').value.trim(), source: 'My food', code: $('#cf-code').value.trim(),
    per100: { kcal: num('#cf-kcal') * factor, p: num('#cf-p') * factor, c: num('#cf-c') * factor, f: num('#cf-f') * factor, fib: 0 },
    servings: serv > 0 ? [{ label: `serving (${serv} g)`, g: serv }] : [] };
  else // per serving with unknown weight: treat one "serving" as a 100-unit pseudo weight
    food = { id: 'my:' + crypto.randomUUID(), name, brand: $('#cf-brand').value.trim(), source: 'My food', code: $('#cf-code').value.trim(),
      per100: { kcal: num('#cf-kcal'), p: num('#cf-p'), c: num('#cf-c'), f: num('#cf-f'), fib: 0 }, servings: [{ label: 'serving', g: 100 }] };
  foodLib[food.id] = food; saveLib();
  $('#custom').classList.remove('on'); $('#custom-bg').classList.remove('on');
  openPortion(food, searchMeal);
}

// ----- Library manager (Food tab)
let libFilter = '', libFavOnly = false;
function renderLib() {
  const all = Object.values(foodLib), nf = all.filter(isFav).length;
  $('#lib-count').textContent = `${all.length} food${all.length === 1 ? '' : 's'}, ${nf} favourite${nf === 1 ? '' : 's'}`;
  const ql = libFilter.toLowerCase();
  const list = all.filter(f => (!libFavOnly || isFav(f)) && (!ql || (f.name + ' ' + (f.brand || '')).toLowerCase().includes(ql)))
    .sort((a, b) => (isFav(b) - isFav(a)) || a.name.localeCompare(b.name));
  $('#lib-list').innerHTML = list.length ? list.map(f => `<div class="librow" data-id="${esc(f.id)}">${starBtn(f, 0)}
      <div class="lname"><div>${esc(f.name)}</div><div class="hint">${esc([f.brand, `${r0(f.per100.kcal)} kcal/100 g`, `P ${r1(f.per100.p)} · C ${r1(f.per100.c)} · F ${r1(f.per100.f)}`].filter(Boolean).join(' · '))}</div></div>
      <button type="button" class="x" aria-label="Remove">×</button></div>`).join('')
    : `<div class="hint">${all.length ? 'No matches.' : 'Your library fills up as you log foods. Searched, scanned and custom foods are all saved here.'}</div>`;
  $$('#lib-list .librow').forEach(r => {
    const f = foodLib[r.dataset.id];
    $('.star', r).onclick = () => { toggleFav(f); renderLib(); };
    $('.lname', r).onclick = () => openPortion(f, defaultMeal());
    $('.x', r).onclick = () => { if (!confirm(`Remove ${f.name} from your library? Logged meals keep their numbers.`)) return; delete foodLib[f.id]; saveLib(); renderLib(); };
  });
}
$('#lib-q').oninput = () => { libFilter = $('#lib-q').value; renderLib(); };
$('#lib-favonly').onchange = () => { libFavOnly = $('#lib-favonly').checked; renderLib(); };
$('#lib-custom').onclick = () => { searchMeal = defaultMeal(); openCustom(''); };

// ----- Wire up
$('#f-date').onchange = () => { foodDate = $('#f-date').value || today(); renderFood(); };
$('#f-prev').onclick = () => { foodDate = addDays(foodDate, -1); renderFood(); };
$('#f-next').onclick = () => { foodDate = addDays(foodDate, 1); renderFood(); };
$('#f-add').onclick = () => openFoodSearch(defaultMeal());
$('#f-photo').onclick = () => openPhoto(defaultMeal());
$('#fs-photo').onclick = () => { const m = searchMeal; closeFoodSearch(); openPhoto(m); };
function openPhoto(meal) { if (window.Photo?.open) window.Photo.open({ date: foodDate, meal }); else toast('Photo estimates are not ready yet'); }
let qTimer; $('#fs-q').oninput = () => { clearTimeout(qTimer); searchSeq++; const q = $('#fs-q').value.trim(); pendingQty = parseQty(q).qty; showLocalResults(q); };
$('#fs-q').onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('#fs-q').blur(); runSearch(); } };
$('#fs-go').onclick = runSearch;
$('#fs-close').onclick = closeFoodSearch;
$('#fs-scan').onclick = startScan;
$('#scan-cancel').onclick = stopScan;
$('#fs-custom').onclick = () => openCustom('');
$('#pf-amt').oninput = portionCalc; $('#pf-unit').onchange = portionCalc;
$('#pf-add').onclick = addPortion; $('#pf-cancel').onclick = closePortion; $('#portion-bg').onclick = closePortion;
$('#cf-save').onclick = saveCustom; $('#cf-cancel').onclick = () => { $('#custom').classList.remove('on'); $('#custom-bg').classList.remove('on'); };
$('#custom-bg').onclick = $('#cf-cancel').onclick;
// Fields changed but not yet saved. A sync that lands while you type leaves them alone.
const profileTyped = new Set();
$('#f-profile').addEventListener('input', ev => profileTyped.add(ev.target.id));
function loadProfileForm() {
  const set = (id, v) => { if (!profileTyped.has(id)) { const el = $('#' + id); if (el.type === 'checkbox') el.checked = !!v; else el.value = v; } };
  const kg = latestWeight();
  $('#pf-weight').placeholder = kg ? `${kg} (from weight log)` : 'or use the weight log';
  set('pf-sex', settings.sex || 'm'); set('pf-age', settings.age || ''); set('pf-height', settings.height || ''); set('pf-weight', settings.weight || '');
  set('pf-activity', settings.activity || '1.2'); set('pf-usehealth', settings.useHealth);
  set('pf-goal', settings.goal ?? '0'); set('pf-protein', settings.proteinPerKg || '1.6');
  set('pf-goalkg', settings.goalKg || ''); set('pf-sessions', settings.weeklySessions || '5');
  set('f-goal', settings.kcalGoal || ''); set('f-pgoal', settings.proteinGoal || ''); set('f-cgoal', settings.carbGoal || ''); set('f-fgoal', settings.fatGoal || '');
  set('f-usda', settings.usdaKey || '');
}
// What a goals entry keeps, so that changing a goal later never changes how past days are judged.
const GOAL_FIELDS = ['sex', 'age', 'height', 'weight', 'activity', 'useHealth', 'goal', 'proteinPerKg', 'kcalGoal', 'proteinGoal', 'carbGoal', 'fatGoal', 'goalKg', 'weeklySessions'];
const goalsSnapshot = (date, from) => { const e = { id: `goals:${date}`, type: 'goals', date }; GOAL_FIELDS.forEach(k => e[k] = from[k] ?? ''); e.weeklySessions = +from.weeklySessions || 5; return e; };
$('#f-save-settings').onclick = () => {
  const goalKg = parseFloat(String($('#pf-goalkg').value).replace(',', '.')) || '', cm = +$('#pf-height').value;
  if (goalKg) {
    if (!(cm > 100 && cm < 250)) return toast('Add your height in cm to set a goal weight');
    const min = Math.ceil(18.5 * Math.pow(cm / 100, 2) * 10) / 10;
    if (goalKg < min) return toast(`Goal weight must be ${min} kg or more (BMI 18.5)`);
    if (goalKg > 400) return toast('Enter the goal weight in kg');
  }
  const before = gameBefore();
  // First save under the new scheme: record the old profile from the start of the log, so past days keep their targets.
  const first = entries.reduce((a, e) => e.date && (!a || e.date < a) ? e.date : a, '');
  if (!entries.some(e => e.type === 'goals') && first && first < today() && (settings.height || settings.kcalGoal || settings.proteinGoal)) entries.push({ ...goalsSnapshot(first, settings), savedAt: new Date().toISOString() });
  Object.assign(settings, { sex: $('#pf-sex').value, age: $('#pf-age').value, height: $('#pf-height').value, weight: $('#pf-weight').value,
    activity: $('#pf-activity').value, useHealth: $('#pf-usehealth').checked, goal: $('#pf-goal').value, proteinPerKg: $('#pf-protein').value, goalKg, weeklySessions: +$('#pf-sessions').value,
    kcalGoal: $('#f-goal').value, proteinGoal: $('#f-pgoal').value, carbGoal: $('#f-cgoal').value, fatGoal: $('#f-fgoal').value, usdaKey: $('#f-usda').value.trim() });
  profileTyped.clear(); saveSettings(); putEntry(goalsSnapshot(today(), settings));
  $('#f-profile').open = false; window.scrollTo(0, 0); savedToast('Saved'); gameAfter(before);
};
// ----- Weight log
function renderWeight() {
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 59);
  const idx = d => Math.round((new Date(d + 'T00:00') - start) / 864e5);
  const pts = entries.filter(e => e.type === 'weight' || (e.type === 'healthday' && e.weightKg != null))
    .map(e => ({ x: idx(e.date), y: +(e.kg ?? e.weightKg), date: e.date })).filter(p => p.x >= 0 && p.x < 60).sort((a, b) => a.x - b.x);
  if (!pts.length) { $('#wt-trend').innerHTML = '<div class="hint">Log your weight a few mornings a week to see a trend. It also keeps your calorie target up to date.</div>'; return; }
  const lo = Math.min(...pts.map(p => p.y)) - 1, hi = Math.max(...pts.map(p => p.y)) + 1;
  const shifted = pts.map(p => ({ x: p.x, y: r1(p.y - lo) }));
  const last7 = pts.filter(p => p.x >= 53), first7 = pts.filter(p => p.x < 7);
  const av = a => a.reduce((s, p) => s + p.y, 0) / a.length;
  const change = last7.length && first7.length && pts.length > 2 ? `, change over 60 days ${av(last7) - av(first7) > 0 ? '+' : ''}${r1(av(last7) - av(first7))} kg` : '';
  $('#wt-trend').innerHTML = spark(shifted, hi - lo, 'var(--recover)', `Weight, ${r1(lo)} to ${r1(hi)} kg range`).replace(/latest <b>[^<]*<\/b>/, `latest <b>${pts[pts.length - 1].y} kg</b>${last7.length ? `, 7-day average ${r1(av(last7))} kg` : ''}${change}`);
}
$('#wt-save').onclick = () => {
  const kg = parseFloat(String($('#wt-kg').value).replace(',', '.')); if (!(kg > 20 && kg < 400)) return toast('Enter weight in kg');
  const d = foodDate; const ex = entries.find(e => e.type === 'weight' && e.date === d);
  const before = gameBefore();
  putEntry(ex ? { ...ex, kg } : { id: crypto.randomUUID(), type: 'weight', date: d, kg });
  $('#wt-kg').value = ''; savedToast(`Logged ${kg} kg for ${d}`); gameAfter(before);
};
