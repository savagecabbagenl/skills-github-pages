// ---------- Meal photo estimate ----------
// Two ways to get numbers from a photo: straight to the Claude API with your own key, or through the
// Claude app by copy and paste. Both end in the same parser and the same review screen, and nothing is
// saved until you tap Add. The photo stays in memory only. The key lives in localStorage
// `healthlog.device`, which is never synced or backed up.
// Exposes one global, Photo. Under Node only the pure parts are usable (see tests/photo.test.js).
(function (root) {
  'use strict';
  const MODEL = 'claude-opus-5-6';
  const API_URL = 'https://api.anthropic.com/v1/messages';
  const DEVICE_KEY = 'healthlog.device';
  const TIMEOUT_MS = 60000, DRAFT_MS = 2 * 3600e3;
  const MAX_CHARS = 100 * 1024, MAX_ITEMS = 20;
  const LIMIT = { grams: 3000, kcal: 5000, macro: 500 };
  const CONF = ['low', 'medium', 'high'];
  const MACROS = ['p', 'c', 'f', 'fib'];
  const API_NAME = { p: 'protein_g', c: 'carbs_g', f: 'fat_g', fib: 'fibre_g' };
  const LABEL = { p: 'Protein', c: 'Carbs', f: 'Fat', fib: 'Fibre' };

  // ===== Pure part =====
  const num = { type: 'number' };
  const ITEM_PROPS = { name: { type: 'string' }, grams: num, kcal: num, protein_g: num, carbs_g: num, fat_g: num, fibre_g: num,
    kcal_low: num, kcal_high: num, confidence: { type: 'string', enum: CONF } };
  const SCHEMA = { type: 'object', additionalProperties: false, required: ['items', 'notes'], properties: {
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(ITEM_PROPS), properties: ITEM_PROPS } },
    notes: { type: 'string' } } };

  const EXAMPLE = '{"items":[{"name":"White rice, cooked","grams":180,"kcal":235,"protein_g":4,"carbs_g":51,"fat_g":1,"fibre_g":1,"kcal_low":190,"kcal_high":290,"confidence":"medium"}],"notes":""}';
  function prompt(note, forApp) {
    const extra = clean(note, 300) || 'none';
    return 'Estimate the food in this photo. List each distinct item separately, including visible oils, sauces and drinks. ' +
      'Use plate, cutlery or hand for scale. Grams are the edible portion as served; nutrition values are for that portion, not per 100 g. ' +
      'Give a realistic low and high for calories. Use confidence "low" when the portion or ingredients are hidden. ' +
      'If there is no food, return an empty items list. Extra information from me: ' + extra +
      (forApp ? '\n\nReply with only this JSON, no other text:\n' + EXAMPLE : '');
  }

  function clean(s, max) {
    if (typeof s !== 'string' && typeof s !== 'number') return '';
    return String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
  }
  // A number, or null when missing, negative or not a number. Accepts "150 g", "1,200", "2,5", "~90".
  function toNum(v) {
    if (typeof v === 'string') {
      const m = v.trim().match(/^[~\u2248]?\s*(\d[\d.,]*)/);
      if (!m) return null;
      const s = m[1].replace(/[.,]+$/, '');
      v = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? +s.replace(/,/g, '') : +s.replace(',', '.');
    }
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const r1 = n => Math.round((n || 0) * 10) / 10;
  // Calories against protein, carbs and fat. Differences under 20 kcal are rounding, not a mistake.
  function mismatch(it) {
    const diff = Math.abs(4 * it.p + 4 * it.c + 9 * it.f - it.kcal);
    return diff > 20 && diff > it.kcal * 0.25;
  }

  // First balanced {...} that is valid JSON with an items list. Braces inside strings do not count.
  function findObject(text) {
    let from = 0;
    for (let tries = 0; tries < 40; tries++) {
      const start = text.indexOf('{', from);
      if (start < 0) return null;
      let depth = 0, inStr = false, end = -1;
      for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; }
        else if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) { end = i; break; }
      }
      if (end > 0) {
        try { const o = JSON.parse(text.slice(start, end + 1)); if (o && Array.isArray(o.items)) return o; } catch { /* try the next brace */ }
      }
      from = start + 1;
    }
    return null;
  }

  // Untrusted text in, plain checked values out. `error` is '' when the answer could be read, even with no food in it.
  function parse(text) {
    const out = { items: [], notes: '', warnings: [], error: '' };
    const fail = m => { out.error = m; out.warnings.push(m); return out; };
    text = typeof text === 'string' ? text : '';
    if (!text.trim()) return fail('There is no answer here yet.');
    if (text.length > MAX_CHARS) return fail('That is too long to be a meal estimate.');
    // Phones sometimes turn straight quotes into curly ones on the way through a chat.
    const obj = findObject(text) || findObject(text.replace(/[\u201c\u201d\u201e]/g, '"'));
    if (!obj) return fail('Could not find an estimate in that text. Copy the whole answer, including the curly brackets.');
    out.notes = clean(obj.notes, 300);
    let dropped = 0;
    if (obj.items.length > MAX_ITEMS) out.warnings.push(`Only the first ${MAX_ITEMS} items were kept.`);
    for (const raw of obj.items.slice(0, MAX_ITEMS)) {
      const src = raw && typeof raw === 'object' ? raw : {};
      const grams = toNum(src.grams), kcal = toNum(src.kcal), flags = [];
      if (grams == null || kcal == null) { dropped++; continue; }
      const it = { name: clean(src.name, 80) || 'Unnamed food', grams: r1(clamp(grams, 1, LIMIT.grams)), kcal: r1(clamp(kcal, 0, LIMIT.kcal)) };
      if (grams > LIMIT.grams || kcal > LIMIT.kcal || grams < 1) flags.push('Unusual amount, limited to a sensible range. Check it.');
      const missing = [];
      for (const k of MACROS) {
        const v = toNum(src[API_NAME[k]]);
        if (v == null) missing.push(LABEL[k].toLowerCase());
        it[k] = r1(clamp(v ?? 0, 0, LIMIT.macro));
      }
      if (missing.length) flags.push(`No usable value for ${missing.join(', ')}. Set to 0.`);
      it.low = Math.min(it.kcal, r1(clamp(toNum(src.kcal_low) ?? it.kcal, 0, LIMIT.kcal)));
      it.high = Math.max(it.kcal, r1(clamp(toNum(src.kcal_high) ?? it.kcal, 0, LIMIT.kcal)));
      it.conf = CONF.includes(src.confidence) ? src.confidence : 'low';
      if (!missing.length && mismatch(it)) flags.push('Calories do not match the protein, carbs and fat. Check them.');
      it.flags = flags;
      out.items.push(it);
    }
    if (dropped) out.warnings.push(`${dropped} item${dropped > 1 ? 's' : ''} left out: no usable grams or calories.`);
    return out;
  }

  // Scale an estimate to a new weight.
  function scale(base, grams) {
    const k = grams / base.grams, o = { ...base, grams };
    o.kcal = r1(Math.min(LIMIT.kcal, base.kcal * k)); o.low = r1(base.low * k); o.high = r1(base.high * k);
    MACROS.forEach(m => { o[m] = r1(Math.min(LIMIT.macro, base[m] * k)); });
    return o;
  }

  // One reviewed item as an ordinary food entry. Items typed in by hand carry no `est`.
  function toEntry(it, { date, meal, via, uuid, now }) {
    const g = r1(it.grams), label = `portion (${g} g)`, per = v => Math.round(v * 10000 / g) / 100;
    const source = it.manual ? 'My food' : 'Photo estimate', foodId = 'est:' + uuid();
    const e = { id: uuid(), type: 'food', date, meal, savedAt: now, foodId,
      food: { id: foodId, name: it.name, brand: '', source, per100: { kcal: per(it.kcal), p: per(it.p), c: per(it.c), f: per(it.f), fib: per(it.fib) }, servings: [{ label, g }] },
      name: it.name, brand: '', source, amount: 1, unitLabel: label, amountText: it.manual ? `${g} g` : `about ${g} g`, grams: g,
      kcal: r1(it.kcal), p: r1(it.p), c: r1(it.c), f: r1(it.f), fib: r1(it.fib) };
    if (!it.manual) e.est = { via, conf: it.conf, low: r1(it.low), high: r1(it.high) };
    return e;
  }

  // Never let a key into text that is shown on screen, whatever the server sent back.
  function redact(msg, key) {
    let s = clean(msg, 2000);
    if (key) s = s.split(key).join('[key]');
    return s.replace(/sk-ant-[\w-]+/g, '[key]').slice(0, 200);
  }
  function requestBody(b64, note) {
    return { model: MODEL, max_tokens: 16000, fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
        { type: 'text', text: prompt(note, false) }] }] };
  }
  const COULD_NOT = 'Couldn\'t read this one. Try again, or use the Claude app instead.';
  // A finished API response: {result} or {error}.
  function readResponse(j) {
    if (!j || j.stop_reason !== 'end_turn' || !Array.isArray(j.content)) return { error: COULD_NOT };
    const text = j.content.filter(b => b && b.type === 'text' && typeof b.text === 'string').map(b => b.text).join('');
    const result = parse(text);
    return result.error ? { error: COULD_NOT } : { result };
  }
  function httpError(status, apiMsg, key) {
    if (status === 401) return 'Anthropic did not accept the key. Check it in Settings.';
    if (status === 429 || status === 529) return 'Claude is busy. Try again in a minute.';
    if (status === 413) return 'The photo is too large to send.';
    if (status >= 500) return 'Anthropic had a problem. Try again in a minute.';
    const m = redact(apiMsg, key);
    return m ? 'Anthropic said: ' + m : `The request was refused (${status}).`;
  }

  // ===== Device-only storage =====
  const readDevice = () => { try { const d = JSON.parse(localStorage.getItem(DEVICE_KEY)); return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
  function writeDevice(patch) {
    const d = { ...readDevice(), ...patch };
    Object.keys(d).forEach(k => { if (d[k] == null || d[k] === '') delete d[k]; });
    try { localStorage.setItem(DEVICE_KEY, JSON.stringify(d)); return true; } catch { return false; }
  }
  const getKey = () => { const k = readDevice().anthropicKey; return typeof k === 'string' ? k : ''; };
  function draft() {
    const d = readDevice().photoDraft;
    if (!d || !(Date.now() - d.at < DRAFT_MS) || !/^\d{4}-\d\d-\d\d$/.test(d.date)) return null;
    return { date: d.date, meal: String(d.meal || ''), at: d.at };
  }

  // ===== Network =====
  async function post(body, key, signal) {
    const r = await fetch(API_URL, { method: 'POST', signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: {
      'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true', 'anthropic-beta': 'server-side-fallback-2026-07-01' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    return { status: r.status, ok: r.ok, j };
  }
  // Runs one request with a timeout. `ctl.cancelled` separates a tap on Cancel from the timeout.
  async function call(body, key, ctl) {
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try { return await post(body, key, ctl.signal); }
    catch (e) {
      return { netError: e && e.name === 'AbortError' ? 'That took too long. Try again.' : navigator.onLine === false ? 'You are offline. Try again when you have a connection.' : 'Couldn\'t reach Anthropic. Check your connection and try again.' };
    } finally { clearTimeout(t); }
  }

  // ===== Photo handling =====
  function loadImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
      img.src = url;
    });
  }
  // Redrawing the picture drops its EXIF data, location included.
  function toJpeg(img, edge) {
    const k = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', 0.8));
  }
  const toBase64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(',')[1] || ''); f.onerror = rej; f.readAsDataURL(blob); });

  // ===== Screen =====
  let S = null; // {stage, date, meal, note, img, file, url, items, ...} while the screen is open
  let lastFocus = null, oldOverflow = '';
  const q = (sel, r) => (r || document.getElementById('photo-screen')).querySelector(sel);
  const qa = (sel, r) => [...(r || document.getElementById('photo-screen')).querySelectorAll(sel)];
  const mealNames = () => MEALS; // food.js
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dayName = d => { const x = new Date(d + 'T12:00'); return `${DAYS[x.getDay()]} ${x.getDate()} ${MONTHS[x.getMonth()]}`; };

  function host() {
    let el = document.getElementById('photo-screen');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'photo-screen'; el.className = 'full'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Meal photo');
    el.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); askClose(); } else trapTab(el, ev); });
    document.body.appendChild(el);
    return el;
  }
  function trapTab(el, ev) {
    if (ev.key !== 'Tab') return;
    const f = [...el.querySelectorAll('button, input, select, textarea, summary, a[href]')].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  function start(opts, stage) {
    if (S) dispose();
    const meal = mealNames().includes(opts.meal) ? opts.meal : defaultMeal();
    const date = /^\d{4}-\d\d-\d\d$/.test(opts.date || '') && opts.date <= today() ? opts.date : today();
    S = { stage, date, meal, note: '', items: [], step: {}, err: '', pasteOpen: false, pasteText: '', ctl: null };
    const el = host();
    if (!el.classList.contains('on')) { lastFocus = document.activeElement; oldOverflow = document.body.style.overflow; }
    el.classList.add('on'); document.body.style.overflow = 'hidden';
    paint();
  }
  // Call from a tap: it opens the camera or photo library straight away.
  function open(opts) {
    start(opts || {}, 'pick');
    q('#ph-file').click();
  }
  function dispose() {
    if (!S) return;
    if (S.ctl) { S.ctl.cancelled = true; S.ctl.abort(); }
    if (S.url) URL.revokeObjectURL(S.url);
    S = null;
  }
  function close() {
    dispose(); writeDevice({ photoDraft: null });
    const el = host(); el.classList.remove('on'); el.innerHTML = '';
    document.body.style.overflow = oldOverflow;
    if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }
  function askClose() {
    if (S && S.stage === 'review' && S.items.length && !confirm('Discard this estimate?')) return;
    close();
  }

  const bar = title => `<div class="fullbar"><button type="button" class="iconbtn" id="ph-close" aria-label="Cancel">${ic('x')}</button><h2 id="ph-title" tabindex="-1" style="outline:none">${title}</h2></div>`;
  const shot = () => S.url ? `<img class="shot" alt="Your photo" src="${S.url}">` : '';
  const problem = at => S.err && (S.errAt || '') === at ? `<div class="banner error" role="alert">${ic('alert')}<p>${esc(S.err)}</p></div>` : '';

  function paint(focusTitle = true) {
    const el = host();
    el.classList.toggle('has-foot', S.stage === 'review');
    if (S.stage === 'review') paintReview(el); else paintCapture(el);
    q('#ph-close').onclick = askClose;
    if (focusTitle) { el.scrollTop = 0; q('#ph-title').focus({ preventScroll: true }); }
  }

  // ----- Capture, estimate, Claude app steps
  function paintCapture(el) {
    const key = getKey(), busy = S.stage === 'busy', has = !!S.url;
    const canShare = has && (() => { try { return !!navigator.canShare && navigator.canShare({ files: [S.file] }); } catch { return false; } })();
    const step = (n, id, icon, text, off) => `<div class="pstep ${S.step[id] ? 'done' : ''}"><i>${S.step[id] ? ic('tick', 'sm') : n}</i><button type="button" class="ghost" id="ph-${id}" ${off ? 'disabled' : ''}>${icon ? ic(icon) : ''}${text}</button></div>`;
    const app = `<p class="hint">The photo and answer stay in your Claude chat history until you delete them there. Food only: no people, patients or paperwork.</p>
      ${step(1, 'copy', 'copy', S.step.copy ? 'Prompt copied' : 'Copy prompt')}
      ${has && !canShare ? `<div class="pstep"><i>2</i><span>Open Claude, attach the photo there and paste the prompt.</span></div>`
        : step(2, 'share', 'share', 'Share photo to Claude', !has)}
      ${canShare ? '<p class="hint">Choose Claude, paste the prompt, send. Then copy its answer.</p>' : ''}
      ${step(3, 'paste', '', 'Paste answer')}
      <div id="ph-pastebox" ${S.pasteOpen ? '' : 'hidden'}>${problem('paste').replace('class="banner error"', 'class="banner error" style="margin:8px 0"')}<label for="ph-text">Claude's answer</label><textarea id="ph-text" rows="5" autocapitalize="off" autocorrect="off" spellcheck="false">${esc(S.pasteText)}</textarea>
        <div class="row"><button type="button" class="ghost grow" id="ph-read">Use this answer</button></div></div>`;
    el.innerHTML = `${bar(S.stage === 'paste' ? 'Paste the answer' : 'Photo estimate')}${shot()}
      <input type="file" accept="image/*" id="ph-file" hidden>
      ${problem('')}
      ${S.stage === 'paste' ? '' : `<section class="card">
        <button type="button" class="${has ? 'ghost' : 'primary'}" id="ph-pick" style="width:100%;margin-top:0" ${busy ? 'disabled' : ''}>${has ? ic('camera') + 'Change photo' : 'Take or choose a photo'}</button>
        <label for="ph-note">Anything it can't see? (oil, sauce, portion)</label>
        <input type="text" id="ph-note" maxlength="300" value="${esc(S.note)}" autocomplete="off" ${busy ? 'disabled' : ''}></section>`}
      ${key && S.stage !== 'paste' ? `<section class="card"><h2>Estimate with your key</h2>
        <p class="hint">Sends this photo and your note to Anthropic, which keeps them for 30 days. Food only: no people, patients or paperwork.</p>
        ${busy ? `<div class="busy" role="status"><span class="spin"></span><span>Estimating, usually under a minute</span></div><button type="button" class="ghost" id="ph-stop" style="width:100%">Cancel</button>`
          : `<button type="button" class="primary" id="ph-go" ${has && navigator.onLine !== false ? '' : 'disabled'}>Estimate now</button>${navigator.onLine === false ? '<p class="hint">You are offline.</p>' : ''}`}</section>` : ''}
      ${busy ? '' : key && S.stage !== 'paste' ? `<section class="card"><details ${S.appOpen ? 'open' : ''} id="ph-app"><summary>Use the Claude app instead</summary>${app}</details></section>`
        : `<section class="card"><h2>Estimate with the Claude app</h2>${app}${key ? '' : '<p class="hint" style="margin-top:12px">With your own API key this takes one tap. <button type="button" class="link" id="ph-setkey">Add a key</button></p>'}</section>`}`;

    const on = (id, fn) => { const b = q('#ph-' + id); if (b) b.onclick = fn; };
    const file = q('#ph-file');
    file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) takePhoto(f); };
    on('pick', () => file.click());
    const note = q('#ph-note'); if (note) note.oninput = () => { S.note = note.value; if (S.step.copy) { S.step.copy = false; const p = q('#ph-copy').parentElement; p.classList.remove('done'); p.firstElementChild.textContent = '1'; p.lastElementChild.lastChild.textContent = 'Copy prompt'; } };
    const app2 = q('#ph-app'); if (app2) app2.ontoggle = () => { if (S) S.appOpen = app2.open; };
    on('go', estimate);
    on('stop', () => { if (S.ctl) { S.ctl.cancelled = true; S.ctl.abort(); } S.ctl = null; S.stage = 'ready'; S.err = ''; paint(false); q('#ph-go').focus(); });
    on('copy', copyPrompt); on('share', sharePhoto); on('paste', pasteAnswer);
    on('read', () => readAnswer(q('#ph-text').value));
    const ta = q('#ph-text'); if (ta) ta.oninput = () => { S.pasteText = ta.value; };
    on('setkey', () => { close(); show('settings'); const f = document.getElementById('ph-key'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } });
  }

  async function takePhoto(f) {
    const my = S; my.err = my.errAt = '';
    try {
      const img = await loadImage(f), blob = await toJpeg(img, 1568);
      if (S !== my) return;
      if (my.url) URL.revokeObjectURL(my.url);
      my.img = img; my.file = new File([blob], 'meal.jpg', { type: 'image/jpeg' }); my.url = URL.createObjectURL(blob);
      my.stage = 'ready'; my.step = {};
    } catch { if (S !== my) return; my.err = 'Couldn\'t open that picture. Try another one.'; }
    paint();
  }

  async function estimate() {
    const my = S, key = getKey();
    if (!key || !my.file || my.stage === 'busy') return;
    my.stage = 'busy'; my.err = my.errAt = ''; paint(false);
    const ctl = my.ctl = new AbortController();
    const live = () => S === my && my.ctl === ctl && !ctl.cancelled;
    let res;
    try {
      res = await call(requestBody(await toBase64(my.file), my.note), key, ctl);
      if (live() && res.status === 413) res = await call(requestBody(await toBase64(await toJpeg(my.img, 1024)), my.note), key, ctl);
    } catch { res = { netError: COULD_NOT }; }
    if (!live()) return;
    my.ctl = null; my.stage = 'ready';
    const out = res.netError ? { error: res.netError } : !res.ok ? { error: httpError(res.status, res.j?.error?.message, key) } : readResponse(res.j);
    if (out.error) { my.err = out.error; my.appOpen = true; paint(); return; }
    toReview(out.result, 'api');
  }

  // ----- Claude app path. The draft is saved first, because iOS may reload the app while Claude is open.
  const saveDraft = () => writeDevice({ photoDraft: { date: S.date, meal: S.meal, at: Date.now() } });
  const tickStep = id => { S.step[id] = true; const y = host().scrollTop; paint(false); host().scrollTop = y; const b = q('#ph-' + id); if (b) b.focus({ preventScroll: true }); };
  async function copyPrompt() {
    const my = S, text = prompt(my.note, true); saveDraft();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; host().appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch { /* reported below */ } t.remove();
    }
    if (S !== my) return;
    if (ok) tickStep('copy'); else toast('Copying is blocked in this browser');
  }
  async function sharePhoto() {
    const my = S; saveDraft();
    try { await navigator.share({ files: [my.file] }); if (S === my) tickStep('share'); }
    catch (e) { if (S === my && e?.name !== 'AbortError') toast('Sharing didn\'t work. Attach the photo in Claude instead.'); }
  }
  async function pasteAnswer() {
    const my = S; let t = '';
    try { t = await navigator.clipboard.readText(); } catch { /* the text box is the fallback */ }
    if (S !== my) return;
    if (t && !parse(t).error) return readAnswer(t);
    // Do not echo unrelated clipboard text into the page: just open an empty box.
    my.pasteOpen = true; my.errAt = 'paste'; my.err = t ? 'What you copied is not an estimate. Copy Claude\'s whole answer, then paste it below.' : '';
    paint(false); q('#ph-text').focus();
  }
  function readAnswer(text) {
    const r = parse(text);
    if (r.error) { S.err = r.error; S.errAt = 'paste'; S.pasteOpen = true; S.pasteText = text.length > MAX_CHARS ? '' : text; paint(false); q('.banner.error').scrollIntoView({ block: 'center' }); return; }
    toReview(r, 'paste');
  }

  // ----- Review
  const blank = () => ({ name: '', grams: '', kcal: '', p: '', c: '', f: '', fib: '', conf: null, flags: [], manual: true, hand: true });
  function toReview(r, via) {
    S.via = via; S.err = ''; S.notes = r.notes; S.warnings = r.warnings; S.stage = 'review';
    S.items = r.items.map(it => ({ ...it, base: { ...it }, hand: false, manual: false }));
    S.noFood = !r.items.length;
    paint();
  }
  const val = v => v === '' || v == null ? '' : +v;
  const shown = v => v === '' ? '' : Math.round(v * 10) / 10;
  function itemHtml(it, i) {
    const lvl = CONF.indexOf(it.conf) + 1, name = it.name || `item ${i + 1}`;
    const fld = (l, k, max) => `<label class="fld"><span>${l}</span><input type="number" inputmode="decimal" min="0" max="${max}" step="any" data-k="${k}" value="${shown(it[k])}"></label>`;
    return `<article class="est ${it.conf === 'low' ? 'low' : ''}" data-i="${i}"><div class="est-h"><input type="text" maxlength="80" data-k="name" value="${esc(it.name)}" aria-label="Food name" placeholder="Food name" ${it.manual && !it.name ? 'style="padding-left:10px;border-color:var(--edge)"' : ''}><button type="button" class="x" aria-label="Remove ${esc(name)}">${ic('x')}</button></div>
      ${lvl ? `<div class="conf"><b><span class="meter" aria-hidden="true">${[1, 2, 3].map(n => `<i class="${n <= lvl ? 'on' : ''}"></i>`).join('')}</span>${['Low', 'Medium', 'High'][lvl - 1]} confidence</b><span class="rng"></span></div>` : ''}
      <div class="est-main">${fld('Grams', 'grams', LIMIT.grams)}${fld('kcal', 'kcal', LIMIT.kcal)}</div>
      ${(it.conf === 'low' ? ['Hard to judge from the photo. Check the grams.'] : []).concat(it.flags).map(t => `<p class="est-note">${ic('alert')}<span>${esc(t)}</span></p>`).join('')}
      <div class="est-sub">${MACROS.map(k => fld(LABEL[k], k, LIMIT.macro)).join('')}</div></article>`;
  }
  function paintReview(el) {
    const warn = S.warnings.concat(S.notes ? ['Note from Claude: ' + S.notes] : []);
    el.innerHTML = `${bar('Check the estimate')}${shot()}
      <div class="card"><div class="pair"><div><label for="ph-meal">Meal</label><select id="ph-meal">${mealNames().map(m => `<option ${m === S.meal ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        <div><label for="ph-date">Date</label><input type="date" id="ph-date" value="${S.date}" max="${today()}"></div></div>
        ${warn.map(w => `<p class="hint">${esc(w)}</p>`).join('')}</div>
      ${S.noFood && !S.items.length ? '<div class="card"><div class="empty"><b>No food found in the photo</b>Add an item yourself, or try another photo.</div></div>' : ''}
      <div id="ph-items">${S.items.map(itemHtml).join('')}</div>
      <div class="row" style="margin:0 12px 14px"><button type="button" class="ghost grow" id="ph-additem">${ic('plus')}Add an item</button></div>
      <div class="card"><label class="setrowline" style="border-top:0">Save to my foods<input type="checkbox" class="switch" id="ph-lib" ${S.lib ? 'checked' : ''}></label></div>
      <div class="foot"><div class="total" aria-live="polite"><b id="ph-kcal"></b><span id="ph-range"></span><span class="end" id="ph-prot"></span></div>
        <div class="hint">Rough estimate from a photo. Hidden oil and portion size can move it a lot. Check the grams.</div><button type="button" class="primary" id="ph-save"></button></div>`;
    q('#ph-meal').onchange = ev => { S.meal = ev.target.value; };
    q('#ph-date').onchange = ev => { S.date = ev.target.value; };
    q('#ph-lib').onchange = ev => { S.lib = ev.target.checked; };
    q('#ph-additem').onclick = () => { if (S.items.length >= MAX_ITEMS) return toast(`${MAX_ITEMS} items is the most in one go`); S.items.push(blank()); repaintItems(); const n = qa('.est').pop(); n.scrollIntoView({ block: 'center' }); q('[data-k=name]', n).focus({ preventScroll: true }); };
    q('#ph-save').onclick = save;
    bindItems(); totals();
  }
  function repaintItems() { const y = host().scrollTop; paint(false); host().scrollTop = y; }
  function bindItems() {
    qa('.est').forEach(card => {
      const i = +card.dataset.i, it = S.items[i];
      q('.x', card).onclick = () => { S.items.splice(i, 1); repaintItems(); const next = qa('.est .x')[Math.min(i, S.items.length - 1)] || q('#ph-additem'); next.focus({ preventScroll: true }); };
      card.querySelectorAll('input').forEach(inp => inp.oninput = () => {
        inp.removeAttribute('aria-invalid'); inp.style.borderColor = '';
        const k = inp.dataset.k;
        if (k === 'name') { it.name = inp.value; return; }
        it[k] = inp.value === '' ? '' : toNum(inp.value.replace(',', '.')) ?? '';
        if (k !== 'grams') it.hand = true;
        else if (!it.hand && it.grams > 0) {
          const s = scale(it.base, +it.grams);
          ['kcal', 'low', 'high', ...MACROS].forEach(m => { it[m] = s[m]; const f = q(`[data-k=${m}]`, card); if (f) f.value = shown(s[m]); });
        }
        totals();
      });
    });
  }
  // The range always includes the current number, so a hand-edited value cannot sit outside it.
  const lowOf = it => it.manual ? +it.kcal || 0 : Math.min(it.low, +it.kcal || 0), highOf = it => it.manual ? +it.kcal || 0 : Math.max(it.high, +it.kcal || 0);
  function totals() {
    const sum = fn => Math.round(S.items.reduce((s, it) => s + (fn(it) || 0), 0));
    qa('.est').forEach(c => { const r = q('.rng', c), it = S.items[+c.dataset.i]; if (r) r.textContent = `${Math.round(lowOf(it))} to ${Math.round(highOf(it))} kcal`; });
    q('#ph-kcal').textContent = sum(it => +it.kcal);
    q('#ph-range').textContent = S.items.length ? `kcal, likely ${sum(lowOf)} to ${sum(highOf)}` : 'kcal';
    q('#ph-prot').textContent = `${sum(it => +it.p)} g protein`;
    const n = S.items.length, b = q('#ph-save'); b.disabled = !n; b.textContent = n ? `Add ${n} item${n > 1 ? 's' : ''}` : 'Nothing to add';
  }
  function firstProblem() {
    if (!S.date || S.date > today()) return [q('#ph-date'), 'Pick a date, today or earlier'];
    for (const card of qa('.est')) {
      const it = S.items[+card.dataset.i], at = k => q(`[data-k=${k}]`, card);
      if (!clean(it.name, 80)) return [at('name'), 'Give each item a name'];
      if (!(it.grams >= 1 && it.grams <= LIMIT.grams)) return [at('grams'), `Grams must be 1 to ${LIMIT.grams}`];
      if (it.kcal === '' || it.kcal > LIMIT.kcal) return [at('kcal'), `kcal must be 0 to ${LIMIT.kcal}`];
      for (const k of MACROS) if (it[k] > LIMIT.macro) return [at(k), `${LABEL[k]} must be 0 to ${LIMIT.macro} g`];
    }
    return null;
  }
  function save() {
    if (!S || !S.items.length) return;
    const bad = firstProblem();
    if (bad) { bad[0].setAttribute('aria-invalid', 'true'); bad[0].style.borderColor = 'var(--warn)'; bad[0].focus({ preventScroll: true }); bad[0].scrollIntoView({ block: 'center' }); return toast(bad[1]); }
    const { date, meal, via, lib } = S, now = new Date().toISOString();
    const list = S.items.map(it => toEntry({ name: clean(it.name, 80), grams: val(it.grams), kcal: val(it.kcal) || 0, p: val(it.p) || 0, c: val(it.c) || 0, f: val(it.f) || 0, fib: val(it.fib) || 0,
      conf: it.conf, low: lowOf(it), high: highOf(it), manual: it.manual }, { date, meal, via, uuid: () => crypto.randomUUID(), now }));
    const before = gameBefore();
    if (lib) { list.forEach(e => { foodLib[e.foodId] = { ...e.food, fav: false, _ts: Date.now() }; }); try { saveLib(); } catch (e) { console.error(e); } }
    foodDate = date;
    entries.push(...list.slice(0, -1)); putEntry(list[list.length - 1]); // one store and one refresh for the whole meal
    close();
    if (document.getElementById('food-search')?.classList.contains('on')) closeFoodSearch();
    savedToast(`Added ${list.length} item${list.length > 1 ? 's' : ''}, ${Math.round(list.reduce((s, e) => s + e.kcal, 0))} kcal`);
    gameAfter(before);
  }

  // ----- Called once at start-up: fills the Settings block, then offers to carry on after a reload in the middle of the Claude app steps
  function resume() {
    renderSettings(document.getElementById('set-photo'));
    const d = draft();
    if (!d) { if (readDevice().photoDraft) writeDevice({ photoDraft: null }); return false; }
    if (S || document.getElementById('photo-resume')) return false;
    const box = document.createElement('div'); box.id = 'photo-resume';
    box.innerHTML = `<div class="sheet-bg on"></div><div class="sheet on" role="dialog" aria-modal="true" aria-labelledby="ph-rt"><h3 id="ph-rt" tabindex="-1" style="outline:none">Got the answer from Claude?</h3>
      <p class="hint">${esc(d.meal)}, ${dayName(d.date)}. Copy Claude's answer, then paste it here.</p>
      <button type="button" class="primary" data-a="go">Paste the answer</button>
      <div class="row"><button type="button" class="ghost grow" data-a="later">Not now</button><button type="button" class="ghost grow" data-a="drop">Discard</button></div></div>`;
    document.body.appendChild(box);
    const done = () => box.remove(), btn = a => q(`[data-a=${a}]`, box);
    btn('go').onclick = () => { done(); start(d, 'paste'); pasteAnswer(); };
    btn('later').onclick = q('.sheet-bg', box).onclick = done;
    btn('drop').onclick = () => { writeDevice({ photoDraft: null }); done(); };
    box.onkeydown = ev => { if (ev.key === 'Escape') done(); else trapTab(box, ev); };
    q('#ph-rt', box).focus({ preventScroll: true });
    return true;
  }

  // ----- Settings block
  function renderSettings(el, force) {
    if (!el) return;
    const typing = el.querySelector('#ph-key');
    if (!force && typing && typing.value) return; // do not wipe a half-typed key
    const has = !!getKey();
    el.innerHTML = `<section class="card"><h2>Photo estimates</h2>
      <p class="hint">Works without a key through the Claude app. With your own Anthropic API key it takes one tap, at roughly US$0.04 a photo.</p>
      ${has ? `<p>A key is saved on this device.</p><div class="row"><button type="button" class="ghost grow" id="ph-test">Test key</button><button type="button" class="ghost grow danger" id="ph-remove">Remove key</button></div>`
        : `<label for="ph-key">Anthropic API key</label><input type="password" id="ph-key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-...">
        <div class="row"><button type="button" class="ghost grow" id="ph-savekey">Save key</button></div>`}
      <p class="hint" id="ph-keymsg" role="status"></p>
      <p class="hint">Key is kept on this device only, not in sync or backups. Create a separate key with a low spend limit. Photos go to Anthropic when you tap Estimate; this model requires 30-day retention.</p></section>`;
    const at = id => el.querySelector('#ph-' + id), say = t => { const m = at('keymsg'); if (m) m.textContent = t; };
    if (!has) {
      at('savekey').onclick = () => {
        const k = at('key').value.trim();
        if (!/^sk-ant-[\x21-\x7e]{10,300}$/.test(k)) return say('That does not look like an Anthropic key. They start with sk-ant-.');
        if (!writeDevice({ anthropicKey: k })) return say('Not saved. This device\'s storage is full.');
        renderSettings(el, true); say('Saved.'); at('test').focus({ preventScroll: true });
      };
      return;
    }
    at('remove').onclick = () => { writeDevice({ anthropicKey: null }); renderSettings(el, true); say('Key removed.'); };
    at('test').onclick = async () => {
      const b = at('test'), key = getKey(); b.disabled = true; say('Testing...');
      const res = await call({ model: MODEL, max_tokens: 16, messages: [{ role: 'user', content: 'Say OK.' }] }, key, new AbortController());
      b.disabled = false;
      say(res.netError || (res.ok ? 'Key works.' : httpError(res.status, res.j?.error?.message, key)));
    };
  }

  const api = { open, resume, parse, renderSettings, _: { prompt, SCHEMA, scale, toEntry, redact, requestBody, readResponse, httpError, toNum, mismatch } };
  root.Photo = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
