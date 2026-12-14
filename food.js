// ---------- Food / calorie tracker ----------
// Uses globals from index.html: $, $$, esc, entries, upsert, store, toast, today, render.
// Food search: Open Food Facts (packaged foods, barcodes; free, no key) and USDA FoodData Central (generic foods; DEMO_KEY or your own key).
// Only the search words or barcode are sent to those services. Your log stays on this phone.

const FOODLIB_KEY = 'healthlog.foods';
const SETTINGS_KEY = 'healthlog.settings';
let foodLib = (() => { try { return JSON.parse(localStorage.getItem(FOODLIB_KEY)) || {}; } catch { return {}; } })();
let settings = (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } })();
const saveLib = () => { localStorage.setItem(FOODLIB_KEY, JSON.stringify(foodLib)); if (window.afterSave) window.afterSave(); };
const saveSettings = () => { settings._ts = Date.now(); localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); if (window.afterSave) window.afterSave(); };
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
  return { id: 'off:' + p.code, name: p.product_name || p.generic_name || 'Unnamed product', brand: (p.brands || '').split(',')[0].trim(),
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

const OFF_FIELDS = 'code,product_name,generic_name,brands,nutriments,serving_size,serving_quantity';
async function offBarcode(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
  const j = await r.json(); return j.status === 1 && j.product ? fromOFF({ ...j.product, code: j.product.code || code }) : null;
}
async function offSearch(q) {
  try {
    const r = await fetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=20&fields=${OFF_FIELDS}`);
    if (!r.ok) throw 0; const j = await r.json(); const hits = (j.hits || []).map(fromOFF).filter(Boolean);
    if (hits.length) return hits; throw 0;
  } catch {
    const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&json=1&page_size=20&fields=${OFF_FIELDS}`);
    const j = await r.json(); return (j.products || []).map(fromOFF).filter(Boolean);
  }
}
async function usdaSearch(q) {
  const key = settings.usdaKey || 'DEMO_KEY';
  const r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&pageSize=15&dataType=${encodeURIComponent('Foundation,SR Legacy,Survey (FNDDS)')}`);
  if (r.status === 429) throw new Error('USDA rate limit: add your free key in Food settings');
  const j = await r.json(); return (j.foods || []).map(fromUSDA).filter(Boolean);
}

// ----- Food tab rendering
function foodDayEntries(d) { return entries.filter(e => e.type === 'food' && e.date === d); }
function sumFood(list) { return list.reduce((s, e) => ({ kcal: s.kcal + (e.kcal || 0), p: s.p + (e.p || 0), c: s.c + (e.c || 0), f: s.f + (e.f || 0), fib: s.fib + (e.fib || 0) }), { kcal: 0, p: 0, c: 0, f: 0, fib: 0 }); }

// ----- Targets
function latestWeight(upTo) {
  const ws = entries.filter(e => (e.type === 'weight' || (e.type === 'healthday' && e.weightKg != null)) && (!upTo || e.date <= upTo))
    .map(e => ({ date: e.date, kg: +(e.kg ?? e.weightKg) })).sort((x, y) => x.date.localeCompare(y.date));
  return ws.length ? ws[ws.length - 1].kg : null;
}
function avgActive(d) {
  const since = new Date(new Date(d + 'T12:00') - 7 * 864e5).toISOString().slice(0, 10);
  const v = entries.filter(e => e.type === 'healthday' && e.activeKcal != null && e.date > since && e.date <= d).map(e => +e.activeKcal);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
// Returns {kcal, p, c, f, fib, why} or null if the profile is incomplete.
function targets(d) {
  const kg = +settings.weight || latestWeight(d), cm = +settings.height, age = +settings.age;
  let t = null;
  if (kg && cm && age) {
    const bmr = 10 * kg + 6.25 * cm - 5 * age + (settings.sex === 'f' ? -161 : 5);
    const act = +(settings.activity || 1.2);
    let exercise, exWhy;
    if (settings.useHealth) {
      const hd = entries.find(e => e.type === 'healthday' && e.date === d);
      const a = hd?.activeKcal != null ? +hd.activeKcal : avgActive(d);
      exercise = a ?? 250; exWhy = hd?.activeKcal != null ? `${r0(exercise)} kcal exercise today (Health)` : a != null ? `${r0(exercise)} kcal exercise (7-day Health average)` : '250 kcal exercise (no Health data yet)';
    } else { exercise = 250; exWhy = '~250 kcal/day for the 5-day plan'; }
    const goalAdj = +(settings.goal ?? 0);
    const floor = settings.sex === 'f' ? 1200 : 1500;
    const kcal = Math.max(floor, Math.round((bmr * act + exercise + goalAdj) / 10) * 10);
    const p = Math.round(kg * +(settings.proteinPerKg || 1.6));
    const f = Math.round(kcal * 0.28 / 9);
    const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
    const fib = Math.max(30, Math.round(kcal / 1000 * 14));
    const bmi = kg / Math.pow(cm / 100, 2);
    t = { kcal, p, c, f, fib, why: `BMR ${r0(bmr)} × ${act} activity + ${exWhy}${goalAdj ? ` ${goalAdj > 0 ? '+' : '−'} ${Math.abs(goalAdj)} for your goal` : ''} = ${kcal} kcal. Protein ${settings.proteinPerKg || 1.6} g/kg at ${r1(kg)} kg, fat 28% of calories, carbs the rest, fibre 14 g per 1000 kcal (at least 30). BMI ${r1(bmi)}.` };
  }
  const o = { kcal: +settings.kcalGoal, p: +settings.proteinGoal, c: +settings.carbGoal, f: +settings.fatGoal };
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
  const color = !goal ? 'var(--line)' : over && overIsBad ? 'hsl(0,70%,45%)' : got >= goal * 0.9 ? 'hsl(120,55%,40%)' : 'var(--accent2)';
  return `<div class="mrow"><span>${label}</span><div class="bar"><div style="width:${pct}%;background:${color}"></div></div>
    <span><b>${r0(got)}</b>${goal ? `<span class="hint"> / ${r0(goal)}${unit}</span>` : unit}</span></div>`;
}

function renderFood() {
  $('#f-date').value = foodDate;
  const list = foodDayEntries(foodDate), tot = sumFood(list);
  const t = targets(foodDate);
  const hd = entries.find(e => e.type === 'healthday' && e.date === foodDate);
  $('#f-summary').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="v">${r0(tot.kcal)}${t ? `<span class="hint"> / ${t.kcal}</span>` : ''}</div><div class="k">kcal eaten${t ? ` · ${r0(t.kcal - tot.kcal)} ${t.kcal - tot.kcal >= 0 ? 'left' : 'over'}` : ''}</div></div>
      <div class="stat"><div class="v">${r0(tot.p)}${t ? `<span class="hint"> / ${t.p}</span>` : ''} g</div><div class="k">protein</div></div>
    </div>
    ${macroRow('kcal', tot.kcal, t?.kcal, '')}
    ${macroRow('Protein', tot.p, t?.p, ' g', false)}
    ${macroRow('Carbs', tot.c, t?.c, ' g')}
    ${macroRow('Fat', tot.f, t?.f, ' g')}
    ${macroRow('Fibre', tot.fib, t?.fib, ' g', false)}
    ${t ? '' : `<div class="hint" style="margin-top:8px">Fill in <a href="#" id="f-open-profile">My targets and profile</a> below to get recommended calories and macros.</div>`}
    ${hd?.activeKcal != null ? `<div class="hint" style="margin-top:6px">Active burn today: ${hd.activeKcal} kcal (Health)</div>` : ''}`;
  const op = $('#f-open-profile'); if (op) op.onclick = ev => { ev.preventDefault(); $('#f-profile').open = true; $('#f-profile').scrollIntoView({ behavior: 'smooth' }); };
  $('#f-explain').textContent = t?.why || '';
  renderWeight(); renderLib();
  $('#f-meals').innerHTML = MEALS.map(m => {
    const items = list.filter(e => e.meal === m), mt = sumFood(items);
    return `<div class="meal"><div class="mealhead"><b>${m}</b><span class="hint">${r0(mt.kcal)} kcal</span></div>
      ${items.map(e => `<div class="fitem" data-id="${e.id}"><div><div>${esc(e.name)}</div><div class="hint">${esc(e.brand ? e.brand + ' · ' : '')}${esc(e.amountText || '')}</div></div>
        <div class="kc">${r0(e.kcal)}</div><button class="x" data-del="${e.id}" type="button">×</button></div>`).join('')}
      <div class="row"><button type="button" class="ghost" data-add="${m}">+ Add food</button><button type="button" class="ghost" data-copy="${m}">Copy from yesterday</button></div></div>`;
  }).join('');
  $$('#f-meals [data-add]').forEach(b => b.onclick = () => openFoodSearch(b.dataset.add));
  $$('#f-meals [data-del]').forEach(b => b.onclick = () => { entries = entries.filter(x => x.id !== b.dataset.del); store(entries); renderFood(); });
  $$('#f-meals .fitem > div:first-child').forEach(d => d.onclick = () => { const e = entries.find(x => x.id === d.parentElement.dataset.id); if (e) openPortion(e.food || foodLib[e.foodId], e.meal, e); });
  $$('#f-meals [data-copy]').forEach(b => b.onclick = () => copyMeal(b.dataset.copy));
}
function copyMeal(meal) {
  const y = new Date(foodDate + 'T12:00'); y.setDate(y.getDate() - 1); const yd = y.toISOString().slice(0, 10);
  const items = foodDayEntries(yd).filter(e => e.meal === meal);
  if (!items.length) return toast(`No ${meal.toLowerCase()} logged on ${yd}`);
  items.forEach(e => entries.push({ ...e, id: crypto.randomUUID(), date: foodDate, when: undefined, savedAt: new Date().toISOString() }));
  store(entries); renderFood(); toast(`Copied ${items.length} item${items.length > 1 ? 's' : ''}`);
}

// ----- Search sheet
let searchMeal = 'Breakfast', searchSeq = 0;
function openFoodSearch(meal) {
  searchMeal = meal || defaultMeal();
  $('#fs-title').textContent = `Add to ${searchMeal}`;
  $('#fs-q').value = ''; showLocalResults('');
  $('#food-search').classList.add('on'); document.body.style.overflow = 'hidden';
}
function closeFoodSearch() { stopScan(); $('#food-search').classList.remove('on'); document.body.style.overflow = ''; }
function libRecent() {
  const last = {}; entries.filter(e => e.type === 'food' && e.foodId).forEach(e => { last[e.foodId] = e.savedAt || e.date; });
  return Object.values(foodLib).sort((a, b) => (last[b.id] || '').localeCompare(last[a.id] || ''));
}
const isFav = f => !!foodLib[f.id]?.fav;
const starBtn = (f, i) => `<button type="button" class="star ${isFav(f) ? 'on' : ''}" data-star="${i}" aria-label="Favourite">${isFav(f) ? '★' : '☆'}</button>`;
function toggleFav(f) {
  foodLib[f.id] = { ...(foodLib[f.id] || f), fav: !isFav(f), _ts: Date.now() }; saveLib();
  toast(foodLib[f.id].fav ? `★ ${f.name} added to favourites` : `Removed from favourites`);
}
function resultRow(f, i) {
  return `<div class="fres" data-i="${i}"><div><div>${esc(f.name)}</div><div class="hint">${esc([f.brand, f.source].filter(Boolean).join(' · '))}</div></div>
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
  groups.forEach(([title, list, note]) => {
    if (!list.length && !note) return;
    html += `<div class="rgroup">${esc(title)}</div>` + (note ? `<div class="hint" style="padding:4px 0 8px">${esc(note)}</div>` : '');
    list.forEach(f => { html += resultRow(f, shownResults.length); shownResults.push(f); });
  });
  $('#fs-results').innerHTML = html || '<div class="hint">No matches.</div>';
  $$('#fs-results .fres').forEach(d => d.onclick = () => openPortion(shownResults[+d.dataset.i], searchMeal));
  $$('#fs-results .star').forEach(b => b.onclick = ev => { ev.stopPropagation(); const f = shownResults[+b.dataset.star]; toggleFav(f);
    b.classList.toggle('on', isFav(f)); b.textContent = isFav(f) ? '★' : '☆'; });
}
function showLocalResults(q) {
  const ql = q.toLowerCase();
  const [fav, rest] = libMatches(ql, 15);
  paintResults([['★ Favourites', fav], [q ? 'My food library' : 'Recent', rest, fav.length || rest.length ? '' : (q ? '' : 'Every food you log is saved to your library for quick re-adding. Tap ☆ to make it a favourite.')]]);
}
async function runSearch() {
  const q = $('#fs-q').value.trim(); if (!q) return showLocalResults('');
  if (/^\d{8,14}$/.test(q)) return lookupBarcode(q);
  const seq = ++searchSeq; const ql = q.toLowerCase();
  const [fav, mine0] = libMatches(ql, 8); const mine = [...fav, ...mine0];
  paintResults([['My food library', mine], ['Searching…', [], 'Generic foods (USDA) and packaged foods (Open Food Facts)']]);
  const [u, o] = await Promise.allSettled([usdaSearch(q), offSearch(q)]);
  if (seq !== searchSeq) return;
  paintResults([['My food library', mine],
    ['Generic foods (USDA)', u.status === 'fulfilled' ? u.value : [], u.status === 'rejected' ? (u.reason?.message || 'USDA search failed (offline?)') : ''],
    ['Packaged foods (Open Food Facts)', o.status === 'fulfilled' ? o.value : [], o.status === 'rejected' ? 'Open Food Facts search failed (offline or busy). Try again or scan the barcode.' : '']]);
}
async function lookupBarcode(code) {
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
  const units = [{ label: 'grams', g: 1 }, ...food.servings];
  $('#pf-unit').innerHTML = units.map((u, i) => `<option value="${i}">${esc(u.label)}</option>`).join('');
  const last = editEntry || [...entries].reverse().find(e => e.type === 'food' && e.foodId === food.id);
  if (last) { const ui = units.findIndex(u => u.label === last.unitLabel); $('#pf-unit').value = ui >= 0 ? ui : 0; $('#pf-amt').value = ui >= 0 ? last.amount : last.grams; }
  else if (food.servings.length) { $('#pf-unit').value = 1; $('#pf-amt').value = 1; }
  else { $('#pf-unit').value = 0; $('#pf-amt').value = 100; }
  $('#pf-meal').innerHTML = MEALS.map(m => `<option ${m === meal ? 'selected' : ''}>${m}</option>`).join('');
  $('#pf-add').textContent = editEntry ? 'Update' : 'Add';
  portionCalc(); $('#portion').classList.add('on'); $('#portion-bg').classList.add('on');
}
function paintPfStar() { const b = $('#pf-star'); b.textContent = isFav(portionFood) ? '★' : '☆'; b.classList.toggle('on', isFav(portionFood)); }
$('#pf-star').onclick = () => { toggleFav(portionFood); paintPfStar(); };
function portionUnits() { return [{ label: 'grams', g: 1 }, ...portionFood.servings]; }
function portionCalc() {
  const u = portionUnits()[+$('#pf-unit').value], amt = parseFloat(String($('#pf-amt').value).replace(',', '.')) || 0, g = amt * u.g, k = g / 100, n = portionFood.per100;
  const res = { grams: g, kcal: n.kcal * k, p: n.p * k, c: n.c * k, f: n.f * k, fib: n.fib * k };
  $('#pf-out').innerHTML = `<b>${r0(res.kcal)} kcal</b> · P ${r1(res.p)} g · C ${r1(res.c)} g · F ${r1(res.f)} g${u.g !== 1 ? ` <span class="hint">(${r0(g)} g)</span>` : ''}`;
  return { ...res, amount: amt, unitLabel: u.label };
}
function closePortion() { $('#portion').classList.remove('on'); $('#portion-bg').classList.remove('on'); }
function addPortion() {
  const r = portionCalc(); if (!r.grams) return toast('Enter an amount');
  const f = portionFood; foodLib[f.id] = { ...f, fav: !!foodLib[f.id]?.fav, _ts: Date.now() }; saveLib();
  const meal = $('#pf-meal').value;
  const e = { id: portionEdit?.id || crypto.randomUUID(), type: 'food', date: portionEdit?.date || foodDate, meal, savedAt: new Date().toISOString(),
    foodId: f.id, food: { ...f }, name: f.name, brand: f.brand, source: f.source, amount: r.amount, unitLabel: r.unitLabel,
    amountText: r.unitLabel === 'grams' ? `${r1(r.amount)} g` : `${r1(r.amount)} × ${r.unitLabel}`, grams: r1(r.grams),
    kcal: r1(r.kcal), p: r1(r.p), c: r1(r.c), f: r1(r.f), fib: r1(r.fib) };
  const i = entries.findIndex(x => x.id === e.id); if (i >= 0) entries[i] = e; else entries.push(e);
  store(entries); closePortion(); closeFoodSearch(); renderFood(); toast(`${portionEdit ? 'Updated' : 'Added'} ${r0(r.kcal)} kcal`);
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
$('#f-prev').onclick = () => { const d = new Date(foodDate + 'T12:00'); d.setDate(d.getDate() - 1); foodDate = d.toISOString().slice(0, 10); renderFood(); };
$('#f-next').onclick = () => { const d = new Date(foodDate + 'T12:00'); d.setDate(d.getDate() + 1); foodDate = d.toISOString().slice(0, 10); renderFood(); };
let qTimer; $('#fs-q').oninput = () => { clearTimeout(qTimer); const q = $('#fs-q').value.trim(); showLocalResults(q); };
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
function loadProfileForm() {
  $('#pf-sex').value = settings.sex || 'm'; $('#pf-age').value = settings.age || ''; $('#pf-height').value = settings.height || '';
  $('#pf-weight').value = settings.weight || ''; $('#pf-weight').placeholder = latestWeight() ? `${latestWeight()} (from weight log)` : 'or use the weight log';
  $('#pf-activity').value = settings.activity || '1.2'; $('#pf-usehealth').checked = !!settings.useHealth;
  $('#pf-goal').value = settings.goal ?? '0'; $('#pf-protein').value = settings.proteinPerKg || '1.6';
  $('#f-goal').value = settings.kcalGoal || ''; $('#f-pgoal').value = settings.proteinGoal || ''; $('#f-cgoal').value = settings.carbGoal || ''; $('#f-fgoal').value = settings.fatGoal || '';
  $('#f-usda').value = settings.usdaKey || '';
}
$('#f-save-settings').onclick = () => {
  Object.assign(settings, { sex: $('#pf-sex').value, age: $('#pf-age').value, height: $('#pf-height').value, weight: $('#pf-weight').value,
    activity: $('#pf-activity').value, useHealth: $('#pf-usehealth').checked, goal: $('#pf-goal').value, proteinPerKg: $('#pf-protein').value,
    kcalGoal: $('#f-goal').value, proteinGoal: $('#f-pgoal').value, carbGoal: $('#f-cgoal').value, fatGoal: $('#f-fgoal').value, usdaKey: $('#f-usda').value.trim() });
  saveSettings(); renderFood(); toast('Saved'); $('#f-profile').open = false; window.scrollTo({ top: 0, behavior: 'smooth' });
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
  const change = last7.length && first7.length && pts.length > 2 ? ` · change over 60 days ${av(last7) - av(first7) > 0 ? '+' : ''}${r1(av(last7) - av(first7))} kg` : '';
  $('#wt-trend').innerHTML = spark(shifted, hi - lo, '#6a4fb3', `Weight, ${r1(lo)}–${r1(hi)} kg range`).replace(/latest <b>[^<]*<\/b>/, `latest <b>${pts[pts.length - 1].y} kg</b>${last7.length ? ` · 7-day average ${r1(av(last7))} kg` : ''}${change}`);
}
$('#wt-save').onclick = () => {
  const kg = parseFloat(String($('#wt-kg').value).replace(',', '.')); if (!(kg > 20 && kg < 400)) return toast('Enter weight in kg');
  const d = foodDate; const ex = entries.find(e => e.type === 'weight' && e.date === d);
  if (ex) ex.kg = kg; else entries.push({ id: crypto.randomUUID(), type: 'weight', date: d, kg, savedAt: new Date().toISOString() });
  store(entries); $('#wt-kg').value = ''; renderFood(); loadProfileForm(); toast(`Logged ${kg} kg for ${d}`);
};
loadProfileForm();
renderFood();
