// ---------- Today screen ----------
// Banner (flare mode, recovery day, raised tension), quick check-in, loose ends, food and train cards.
// The level, quests and recap come from gameui.js, the tracker rows from calendar.js.
// Uses globals from index.html, food.js and plan.js.

// ----- Banner
const RED_FLAGS = 'New leg weakness, saddle numbness, or a bladder or bowel change: emergency care now.';
function renderBanner() {
  const el = $('#today-banner'), t = today(), f = openFlare(), rec = recoveryDay(), warn = tensionWarning();
  const box = (html, btn) => `<div class="banner">${ic('shield')}<p>${html}</p><div class="row"><button type="button" class="ghost">${btn}</button></div></div>`;
  if (f) {
    const day = Math.round((new Date(t + 'T12:00') - new Date(f.date + 'T12:00')) / 864e5) + 1;
    const calm = !warn && day > 2;
    el.innerHTML = box(`<b>Flare mode, day ${day}.</b> ${day >= 7 ? 'Still needed? If this is not settling, consider getting it reviewed.' : calm ? 'No spasm or raised tension logged for 2 days. Ready to turn it off?' : 'Rest counts in full.'}
      <span class="hint" style="display:block">${RED_FLAGS}</span>`, 'Turn off');
    $('button', el).onclick = () => { setFlare(false); toast('Flare mode is off'); };
  } else if (rec) {
    el.innerHTML = box('<b>Recovery day.</b> Rest or an easy walk. A check-in today counts the same as training.', 'Undo');
    $('button', el).onclick = () => removeEntry(rec.id, 'Recovery day removed');
  } else if (warn) {
    el.innerHTML = box(`<b>${esc(warn)}</b> Flare mode swaps training for short walks and a gentle Big 3. Rest counts in full.`, 'Turn on flare mode');
    $('button', el).onclick = () => setFlare(true);
  } else el.innerHTML = '';
}

// ----- Quick check-in: one question at a time, saved into the day's normal check-in entry
const SCALE = Array.from({ length: 11 }, (_, i) => String(i));
const QC = [
  { f: 'function', q: 'How functional are you today?', ends: ['0 could not function', '10 fully normal'], opts: SCALE, dir: 'up', word: 'Function' },
  { f: 'painMax', q: 'Worst back pain today?', ends: ['0 is none', '10 is the worst'], opts: SCALE, dir: 'down', word: 'Worst pain' },
  { f: 'tension', q: 'Tension building?', ends: ['The feeling before a spasm', ''], opts: ['None', 'Mild', 'Moderate', 'Strong'], dir: 'down', word: 'Tension' },
  { f: 'mood', q: 'How is your mood?', ends: ['0 is very low', '10 is great'], opts: SCALE, dir: 'up', word: 'Mood' },
  { f: 'sleepHours', q: 'Hours slept last night?', ends: ['', ''], opts: ['3', '4', '5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '10'], word: 'Sleep' },
];
const filled = v => v !== '' && v != null;
let qc = null; // {date, i, a: answers, open}
const qcStart = (open = false) => ({ date: today(), i: 0, a: {}, open, at: Date.now() });
function renderQuickCheckin(moveFocus) {
  const el = $('#today-checkin');
  // Past midnight, keep a check-in only while it is still being filled in; otherwise start tonight's.
  if (!qc || (qc.date !== today() && (!Object.keys(qc.a).length || Date.now() - qc.at > 3600e3))) qc = qcStart();
  // A redraw from sync must not wipe hours that are being typed.
  if (!moveFocus && el.contains(document.activeElement) && document.activeElement.matches('input')) return;
  const e = dailyFor(qc.date), val = f => qc.a[f] ?? (e && filled(e[f]) ? e[f] : '');
  const words = QC.filter(s => filled(val(s.f))).map(s => `<span class="chip">${s.word} <i>${esc(val(s.f))}${s.f === 'sleepHours' ? ' h' : ''}</i></span>`).join('');
  const missing = QC.findIndex(s => !filled(val(s.f)));
  const full = '<button type="button" class="link" data-k="full">Full check-in</button>';
  if (e && !qc.open) {
    el.innerHTML = `<section class="card"><div class="cardhead"><h2>Check-in</h2><span class="hint">Saved for today</span></div><div class="chips" style="margin:0">${words || '<span class="hint">Details saved.</span>'}</div>
      <div class="step-nav"><button type="button" class="link" data-k="open">${missing >= 0 ? 'Fill in the rest' : 'Change'}</button>${full}</div></section>`;
  } else {
    const n = QC.length, last = qc.i >= n, s = QC[qc.i];
    const hd = entries.find(x => x.type === 'healthday' && x.date === qc.date && x.sleepH != null);
    el.innerHTML = `<section class="card"><div class="cardhead"><h2>${qc.date === today() ? 'Quick check-in' : `Check-in for ${esc(niceDate(qc.date))}`}</h2><span class="hint">${last ? 'Ready to save' : `${qc.i + 1} of ${n}`}</span></div>
      <div class="steps" role="img" aria-label="${last ? 'All questions seen' : `Question ${qc.i + 1} of ${n}`}">${QC.map((_, i) => `<i class="${i < qc.i ? 'done' : i === qc.i ? 'now' : ''}"></i>`).join('')}</div>
      <div class="step on">${last
        ? `<p class="step-q" tabindex="-1">Your answers</p><div class="chips">${words || '<span class="hint">Nothing answered yet.</span>'}</div><button type="button" class="primary" data-k="save" ${Object.keys(qc.a).length ? '' : 'disabled'}>Save check-in</button>`
        : `<p class="step-q" tabindex="-1">${s.q}</p><div class="step-ends"><span>${s.ends[0]}</span><span>${s.ends[1]}</span></div>
           <div class="seg ${s.opts.length > 4 ? 'scale' : ''}">${s.opts.map(o => `<button type="button" data-v="${o}">${o}</button>`).join('')}</div>
           ${s.f === 'sleepHours' ? `<div class="daynav" style="margin-top:8px"><input type="number" inputmode="decimal" id="qc-sleep" placeholder="Other, e.g. 6.2" aria-label="Hours slept"><button type="button" class="ghost" data-k="hours">Next</button></div>${hd ? `<div class="hint">Your Health import says ${esc(hd.sleepH)} h.</div>` : ''}` : ''}`}</div>
      <div class="step-nav"><button type="button" class="link" data-k="back" ${qc.i ? '' : 'disabled'}>Back</button>${full}${last ? '<span style="width:44px"></span>' : '<button type="button" class="link" data-k="skip">Skip</button>'}</div></section>`;
    if (!last) {
      const cur = String(val(s.f));
      $$('.seg button', el).forEach((b, i) => {
        if (s.dir) { const p = i / (s.opts.length - 1); tintButton(b, s.dir === 'up' ? 1 - p : p); }
        press(b, b.dataset.v === cur);
        b.onclick = () => { qc.a[s.f] = b.dataset.v; qcGo(1); };
      });
      const box = $('#qc-sleep');
      if (box) {
        if (cur && !s.opts.includes(cur)) box.value = cur; else if (!cur && hd) box.value = hd.sleepH;
        const next = () => { const h = parseFloat(box.value.replace(',', '.')); if (!(h >= 0 && h <= 24)) return toast('Enter hours, 0 to 24'); qc.a.sleepHours = String(h); qcGo(1); };
        $('[data-k=hours]', el).onclick = next;
        box.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); next(); } };
      }
    }
  }
  const on = (k, fn) => { const b = $(`[data-k=${k}]`, el); if (b) b.onclick = fn; };
  on('open', () => { qc = qcStart(true); qc.i = Math.max(0, missing); renderQuickCheckin(true); });
  on('back', () => qcGo(-1)); on('skip', () => qcGo(1));
  on('full', openFullCheckin); on('save', saveQuickCheckin);
  if (moveFocus) $('.step-q', el)?.focus({ preventScroll: true });
}
function qcGo(n) { qc.at = Date.now(); qc.i = Math.max(0, Math.min(QC.length, qc.i + n)); renderQuickCheckin(true); }
// Carries answers already tapped into the full form.
function openFullCheckin() {
  const { a, date } = qc;
  if (!show('daily', { date })) return;
  Object.entries(a).forEach(([f, v]) => { if (f === 'sleepHours') $('#d-sleeph').value = v; else setSeg($('#v-daily'), f, v); });
}
function saveQuickCheckin() {
  const prev = dailyFor(qc.date);
  const e = { ...(prev || { id: crypto.randomUUID(), type: 'daily', date: qc.date }), ...qc.a };
  document.activeElement?.blur?.();
  saveCheckin(e, () => { qc = null; renderQuickCheckin(); });
}

// ----- Loose ends: answers that only exist later
function looseEnds() {
  const t = today(), out = [], seen = new Set();
  // One per workout day, the planned or hand-logged session first: Health imports of the same session need no second answer.
  entries.filter(e => e.type === 'workout' && e.date >= addDays(t, -3) && e.date < t).sort((a, b) => !!b.planSession - !!a.planSession || (a.source === 'health') - (b.source === 'health') || b.date.localeCompare(a.date))
    .forEach(e => { if (!seen.has(e.date)) { seen.add(e.date); if (!e.backNext) out.push({ e, f: 'backNext', opts: ['Better', 'Same', 'Worse', 'Flare'], q: 'How was your back the next morning?',
      title: e.planSession === 'S' ? 'stretching' : e.planSession ? `session ${e.planSession}` : (e.activity && e.activity !== 'Other' ? e.activity : e.activityOther || 'workout') }); } });
  out.sort((a, b) => b.e.date.localeCompare(a.e.date));
  entries.filter(e => e.type === 'episode' && !filled(e.recoveryDays) && e.date < t && e.date >= addDays(t, -14)).reverse().forEach(e => {
    const age = Math.round((new Date(t + 'T12:00') - new Date(e.date + 'T12:00')) / 864e5);
    out.push({ e, f: 'recoveryDays', opts: ['1', '2', '3', '5', '7'].filter(n => +n <= age), q: 'Back to normal? Tap how many days it took, or leave it for later.', title: 'spasm' });
  });
  return out;
}
function renderLoose() {
  const list = looseEnds(), el = $('#today-loose');
  el.innerHTML = list.length ? `<section class="card"><h2>Loose ends</h2>${list.slice(0, 3).map((l, i) => `<div class="loose" data-i="${i}"><p><b>${esc(niceDate(l.e.date))}, ${esc(l.title)}</b>${l.q}</p>
    <div class="seg">${l.opts.map(o => `<button type="button" data-v="${o}">${o}</button>`).join('')}${l.f === 'recoveryDays' ? '<button type="button" data-k="other">Other</button>' : ''}</div></div>`).join('')}</section>` : '';
  $$('.loose', el).forEach(d => {
    const l = list[+d.dataset.i];
    $$('[data-v]', d).forEach((b, i) => {
      if (l.f === 'backNext') tintButton(b, i / 3);
      b.onclick = () => { const before = gameBefore(); putEntry({ ...l.e, [l.f]: b.dataset.v }); savedToast('Saved'); gameAfter(before, l.f === 'recoveryDays' || ['Worse', 'Flare'].includes(b.dataset.v)); };
    });
    const o = $('[data-k=other]', d); if (o) o.onclick = () => edit(l.e.id);
  });
}

// ----- Food and train cards
function renderTodayFood() {
  const list = foodDayEntries(today()), tot = sumFood(list), t = targets(today()), n = new Set(list.map(e => e.meal)).size;
  $('#today-food').innerHTML = `<section class="card"><div class="cardhead"><h2>Food</h2><span class="hint">${n ? `${n} meal${n === 1 ? '' : 's'} logged` : 'Nothing logged yet'}</span></div>
    ${macroRow('Energy', tot.kcal, t?.kcal, ' kcal', false)}${macroRow('Protein', tot.p, t?.p, ' g', false)}
    <div class="row"><button type="button" class="ghost grow" data-k="add">${ic('plus')}Add food</button><button type="button" class="ghost grow" data-k="photo">${ic('camera')}Photo</button></div></section>`;
  const go = fn => () => { foodDate = today(); fn(defaultMeal()); };
  $('#today-food [data-k=add]').onclick = go(openFoodSearch); $('#today-food [data-k=photo]').onclick = go(openPhoto);
}
function movedToday() {
  try { const s = window.GameUI?.state?.(); if (s?.dayState && s.dayState(today()).move === 'done') return true; } catch { }
  return entries.some(e => e.type === 'workout' && e.date === today());
}
function renderTodayTrain() {
  const done = new Set(weekDone().map(e => e.planSession)), rec = recovering(), k = nextKey(), moved = movedToday();
  const s = rec ? FLARE : k ? sessionDef(k, phase()) : null;
  const short = { A: 'hill walk and core', B: 'elliptical', C: 'hill walk and core', D: 'elliptical', E: 'longer hill walk' };
  $('#today-train').innerHTML = `<section class="card"><h2>${rec ? 'Easy session: short walk, gentle Big 3' : k ? `${moved ? 'Next up' : 'Next session'}: ${k}, ${short[k]}` : 'All 5 sessions done this week'}</h2>
    ${!s ? '<div class="hint">Rest, or take an easy walk.</div>' : ''}
    <div class="row" style="gap:6px">${rec ? '' : SESSIONS.map(x => `<button type="button" class="dot ${done.has(x) ? 'done' : ''} ${x === k ? 'sel' : ''}" data-s="${x}" aria-label="Session ${x}${done.has(x) ? ', done' : ''}">${x}</button>`).join('')}
    ${s ? '<button type="button" class="primary" data-k="start">Start</button>' : ''}</div></section>`;
  $$('#today-train [data-s]').forEach(b => b.onclick = () => { shownKey = b.dataset.s; show('workout'); });
  const b = $('#today-train [data-k=start]'); if (b) b.onclick = () => requestStart(s);
  // Nothing done yet today: training sits right under the quests. Afterwards it moves to the end.
  const box = $('#today-train'), after = moved ? $('#today-food') : $('#today-game');
  if (after.nextElementSibling !== box) after.after(box);
}

function renderToday() { renderBanner(); renderQuickCheckin(); renderLoose(); renderTodayFood(); renderTodayTrain(); }
