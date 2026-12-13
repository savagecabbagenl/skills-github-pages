// ---------- Food / calorie tracker ----------
// Uses globals from index.html: $, $$, esc, entries, upsert, store, toast, today, render.
// Food search: Open Food Facts (packaged foods, barcodes; free, no key) and USDA FoodData Central (generic foods; DEMO_KEY or your own key).
// Only the search words or barcode are sent to those services. Your log stays on this phone.

const FOODLIB_KEY = 'healthlog.foods';
const SETTINGS_KEY = 'healthlog.settings';
let foodLib = (() => { try { return JSON.parse(localStorage.getItem(FOODLIB_KEY)) || {}; } catch { return {}; } })();
let settings = (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } })();
const saveLib = () => localStorage.setItem(FOODLIB_KEY, JSON.stringify(foodLib));
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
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

function renderFood() {
  $('#f-date').value = foodDate;
  const list = foodDayEntries(foodDate), tot = sumFood(list);
  const goal = +settings.kcalGoal || 0, pGoal = +settings.proteinGoal || 0;
  const hd = entries.find(e => e.type === 'healthday' && e.date === foodDate);
  const pct = goal ? Math.min(100, tot.kcal / goal * 100) : 0;
  $('#f-summary').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="v">${r0(tot.kcal)}${goal ? `<span class="hint"> / ${goal}</span>` : ''}</div><div class="k">kcal eaten${goal ? ` · ${r0(goal - tot.kcal)} left` : ''}</div></div>
      <div class="stat"><div class="v">${r0(tot.p)}${pGoal ? `<span class="hint"> / ${pGoal}</span>` : ''} g</div><div class="k">protein</div></div>
    </div>
    ${goal ? `<div class="bar"><div style="width:${pct}%;background:${tot.kcal > goal ? 'var(--warn)' : 'var(--accent2)'}"></div></div>` : ''}
    <div class="hint" style="margin-top:6px">Carbs ${r0(tot.c)} g · Fat ${r0(tot.f)} g · Fibre ${r0(tot.fib)} g${hd?.activeKcal != null ? ` · Active burn ${hd.activeKcal} kcal (Health)` : ''}</div>`;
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
function resultRow(f, i) {
  return `<div class="fres" data-i="${i}"><div><div>${esc(f.name)}</div><div class="hint">${esc([f.brand, f.source].filter(Boolean).join(' · '))}</div></div>
    <div class="kc">${r0(f.per100.kcal)}<div class="hint">/100 g</div></div></div>`;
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
}
function showLocalResults(q) {
  const ql = q.toLowerCase();
  const mine = libRecent().filter(f => !ql || (f.name + ' ' + f.brand).toLowerCase().includes(ql)).slice(0, 15);
  paintResults([[q ? 'My foods' : 'Recent and my foods', mine, mine.length ? '' : (q ? '' : 'Foods you log will show up here for quick re-adding.')]]);
}
async function runSearch() {
  const q = $('#fs-q').value.trim(); if (!q) return showLocalResults('');
  if (/^\d{8,14}$/.test(q)) return lookupBarcode(q);
  const seq = ++searchSeq; const ql = q.toLowerCase();
  const mine = libRecent().filter(f => (f.name + ' ' + f.brand).toLowerCase().includes(ql)).slice(0, 8);
  paintResults([['My foods', mine], ['Searching…', [], 'Generic foods (USDA) and packaged foods (Open Food Facts)']]);
  const [u, o] = await Promise.allSettled([usdaSearch(q), offSearch(q)]);
  if (seq !== searchSeq) return;
  paintResults([['My foods', mine],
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
  $('#pf-name').textContent = food.name; $('#pf-sub').textContent = [food.brand, food.source].filter(Boolean).join(' · ');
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
  const f = portionFood; foodLib[f.id] = { ...f }; saveLib();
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
$('#f-goal').value = settings.kcalGoal || ''; $('#f-pgoal').value = settings.proteinGoal || ''; $('#f-usda').value = settings.usdaKey || '';
$('#f-save-settings').onclick = () => { settings.kcalGoal = $('#f-goal').value; settings.proteinGoal = $('#f-pgoal').value; settings.usdaKey = $('#f-usda').value.trim(); saveSettings(); renderFood(); toast('Settings saved'); };
renderFood();
