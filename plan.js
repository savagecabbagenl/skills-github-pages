// ---------- Workout plan ----------
// Self-directed plan for a flexion-intolerant (discogenic) low back that also dislikes end-range extension,
// with left hip OA and right patellofemoral OA. Neutral spine, endurance before strength, cardio every session.
// Uses globals from index.html / food.js: $, $$, esc, entries, settings, saveSettings, toast, setSeg, exRow, syncGym, show, nowLocal.

// Builders. Each returns {name, kind, perSide, sets:[...], cue}.
const PYR = { 1: [5, 3, 1], 2: [6, 4, 2], 3: [8, 6, 4] };
const holdEx = (name, perSide, reps, sec, cue) => ({ name, kind: 'hold', perSide, sets: reps.map(r => ({ reps: r, sec })), cue });
const wtEx = (name, perSide, n, reps, cue) => ({ name, kind: 'wt', perSide, sets: Array.from({ length: n }, () => ({ reps, kg: '' })), cue });
const carryEx = (name, perSide, n, m, cue) => ({ name, kind: 'carry', perSide, sets: Array.from({ length: n }, () => ({ m, kg: '' })), cue });

function big3(phase, flare) {
  const r = flare ? [3, 2, 1] : PYR[phase];
  const fromFeet = !flare && phase >= 2;
  return [
    holdEx('McGill curl-up', false, r, 10, phase >= 2 && !flare
      ? 'One knee bent, hands under the low back arch, elbows just off the floor. Lift head and shoulders a few cm as one unit. Switch the bent leg halfway.'
      : 'One knee bent, hands under the low back arch. Brace, lift head and shoulders a few cm as one unit. No chin tuck, no flattening the back. Switch the bent leg halfway.'),
    holdEx(fromFeet ? 'Side bridge (from feet)' : 'Side bridge (from knees)', true, r, 10, fromFeet
      ? 'Top foot in front of bottom foot, hips forward. If the left hip complains, go back to knees.'
      : 'Elbow under shoulder, knees bent, hips pushed forward so knee, hip and shoulder line up. Breathe while holding.'),
    holdEx('Bird dog', true, r, 10, flare
      ? 'Arm-only or leg-only is fine if the full version is too much.'
      : 'Reach arm and opposite leg out long, not up. Pelvis stays level, like a cup of tea on your low back. Make a fist and squeeze.'),
  ];
}
// Mobility warm-up before the Big 3 (McGill): motion, not a stretch.
const catCamel = () => wtEx('Cat-camel', false, 1, 8, 'On hands and knees, slowly round then gently hollow the back. Move through the comfortable middle only, never to end range. It loosens, it doesn\'t stretch.');
// Cool-down stretches: hips and legs get the range, the lumbar spine stays neutral throughout.
function stretches(flare) {
  const n = flare ? 1 : 2;
  const list = [
    holdEx('Standing hip flexor stretch', true, Array(n).fill(1), 30, 'Split stance, back leg straight. Tuck the pelvis under and squeeze the back glute until you feel the front of the hip. Don\'t lean back or arch.'),
    holdEx('Calf stretch at the wall', true, Array(n).fill(1), 30, 'Back heel down, knee straight, then repeat with the knee slightly bent.'),
    holdEx('Knees to chest (lying)', false, Array(n).fill(1), 30, 'On your back, hug both knees in gently with hands behind the thighs. Not first thing in the morning.'),
  ];
  if (flare) return list;
  return [
    list[0],
    holdEx('Hamstring stretch with strap (lying)', true, [1, 1], 30, 'Lie on your back, other leg flat. Raise the straight leg with a strap until you feel the hamstring. Low back stays flat and relaxed on the floor.'),
    holdEx('Figure-4 glute stretch (lying)', true, [1, 1], 30, 'Ankle across the opposite knee, gently draw the legs in. Stop short of any groin pinch, especially on the left. Skip the left side if it pinches.'),
    list[1],
    list[2],
    holdEx('Doorway chest stretch', false, [1, 1], 30, 'Forearm on the door frame at shoulder height, step through gently. Undoes the lead-apron hunch.'),
    wtEx('Open book (side-lying)', true, 1, 8, 'Lie on your side with knees bent and stacked, and keep them together. Rotate the top arm open through the upper back only. Pause 3 s.'),
  ];
}
function strengthA(phase) {
  const n = { 1: 2, 2: 3, 3: 3 }[phase], c = { 1: 2, 2: 3, 3: 4 }[phase];
  return [
    wtEx('Pallof press', true, n, 10, 'Band or cable. Stand side-on to the anchor, press straight out and hold 2 s. Don\'t let the trunk rotate. kg = cable stack, or leave blank for a band.'),
    carryEx('Suitcase carry', true, c, 30, 'One dumbbell or kettlebell. Walk tall, don\'t lean. Pick it up from a bench or rack, never the floor.'),
    wtEx('Glute bridge', false, n, 10, 'Brace first, then drive the hips up only to a straight line and hold 3 s. Don\'t arch at the top.'),
    wtEx('Hip hinge drill (dowel)', false, 2, 10, 'Dowel touches head, upper back and sacrum the whole time. Practice for shoes and socks.'),
  ];
}
function strengthB(phase) {
  const n = { 1: 2, 2: 3, 3: 3 }[phase], c = { 1: 2, 2: 3, 3: 4 }[phase];
  const list = [
    wtEx('Sit-to-stand to high box', false, n, 8, 'Box at knee height or higher. Hinge to sit, stand without rocking forward. Hold a dumbbell at the chest when it gets easy.'),
    wtEx('Standing cable row', false, n, 12, 'Upright, split stance, no forward lean or twist. Upper-back endurance for the lead apron.'),
    holdEx(phase >= 2 ? 'Front plank' : 'Front plank (from knees)', false, PYR[phase], 10, 'Squeeze glutes and fists. Stop before the back sags.'),
    carryEx('Farmer carry', false, c, 30, 'A weight in each hand, heavy enough to feel it in the trunk. Lift from a bench, not the floor.'),
  ];
  if (phase === 3) list.push(wtEx('Stir the pot (Swiss ball)', false, 2, 5, 'Forearms on the ball, plank position, 5 small circles each way. Only if the plank is solid.'));
  return list;
}

// Cardio by phase: [minutes, treadmill speed/incline text, elliptical text]
const CARDIO = {
  1: { tm: 25, tmText: 'Treadmill: 4.5–5.5 km/h, 3–5% incline, RPE 4–5 (can talk in full sentences).', el: 25, elText: 'Elliptical: steady, low–moderate resistance, stand tall, light hands on the fixed handles.', long: 30 },
  2: { tm: 30, tmText: 'Treadmill: 5–5.5 km/h, 5–8% incline, RPE 5–6.', el: 30, elText: 'Elliptical: steady, moderate resistance, RPE 5–6.', long: 40 },
  3: { tm: 35, tmText: 'Treadmill: 5–6 km/h, up to 8–10% incline if hip and knee are happy, RPE 6.', el: 35, elText: 'Elliptical intervals: 2 min easy / 1 min harder, repeated, RPE up to 7.', long: 45 },
};

const SESSIONS = ['A', 'B', 'C', 'D', 'E'];
function sessionDef(key, phase) {
  const c = CARDIO[phase];
  const strength = (set) => set === 'A' ? strengthA(phase) : strengthB(phase);
  switch (key) {
    case 'A': return { key, title: 'Treadmill hill walk + Big 3 + core strength A', activity: 'Treadmill (incline)', minutes: c.tm, cardio: c.tmText, strength: strength('A') };
    case 'B': return { key, title: 'Elliptical + Big 3', activity: 'Elliptical', minutes: c.el, cardio: c.elText, strength: [] };
    case 'C': return { key, title: 'Treadmill hill walk + Big 3 + core strength B', activity: 'Treadmill (incline)', minutes: c.tm, cardio: c.tmText, strength: strength('B') };
    case 'D': return { key, title: 'Elliptical + Big 3', activity: 'Elliptical', minutes: c.el, cardio: c.elText, strength: [] };
    case 'E': return { key, title: 'Longer hill walk + Big 3', activity: 'Treadmill (incline)', minutes: c.long, cardio: c.tmText.replace(/incline/, 'incline (use the lower end today)'), strength: [] };
  }
}
const FLARE = { key: 'F', title: 'Flare / tension-phase session', activity: 'Walk', minutes: 10,
  cardio: 'Walk 10 min, flat or 1–2% incline, easy pace, arms swinging. Repeat 2–3 times through the day rather than one long walk.',
  flare: true, strength: [] };

// ----- state
const phase = () => [1, 2, 3].includes(+settings.planPhase) ? +settings.planPhase : 1;
const flares = () => entries.filter(e => e.type === 'flare');
const openFlare = () => flares().filter(e => !e.end).sort((a, b) => (a.when || a.date).localeCompare(b.when || b.date))[0] || null;
const flareOn = () => !!openFlare();
// A single recovery day, chosen from the tension prompt.
const recoveryDay = () => flares().find(e => e.end && e.date === today() && e.end === today()) || null;
const recovering = () => flareOn() || !!recoveryDay();
const newFlare = end => ({ id: 'flare:' + crypto.randomUUID(), type: 'flare', date: today(), when: nowLocal(), end });
function setFlare(on) {
  const before = gameBefore(), t = today();
  if (on) { if (!flareOn()) putEntry(newFlare('')); }
  else flares().filter(e => !e.end).forEach(e => {
    // Turned on by mistake a moment ago: leave no trace.
    if (e.date === t && Date.now() - new Date(e.savedAt) < 10 * 6e4) { entries = entries.filter(x => x.id !== e.id); store(entries); return; }
    // Today still counts as a flare day once it has a check-in. Otherwise the flare ended yesterday, and training today is ordinary training.
    const lastDay = e.date === t || dailyFor(t) ? t : addDays(t, -1);
    putEntry({ ...e, end: lastDay });
  });
  shownKey = null; settings.planFlare = flareOn(); saveSettings(); refreshAll(); gameAfter(before, true);
}
// Flare entries are the record; settings.planFlare only mirrors them for older copies of the app.
// A flare switched on before flare entries existed becomes one that starts today.
function syncFlare() {
  if (settings.planFlare && !flares().length) { entries.push({ ...newFlare(''), savedAt: new Date().toISOString() }); entries.sort(byWhen); store(entries); }
  else if (!!settings.planFlare !== flareOn()) { settings.planFlare = flareOn(); saveSettings(); }
}
function weekStart(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function weekDone() {
  const ws = isoDay(weekStart());
  return entries.filter(e => e.type === 'workout' && e.date >= ws && e.planSession);
}
function nextKey() { const done = new Set(weekDone().map(e => e.planSession)); return SESSIONS.find(k => !done.has(k)) || null; }
// Raised tension or a spasm today or in the 2 days before it.
function tensionWarning() {
  const recent = entries.filter(e => e.date >= addDays(today(), -2) && e.date <= today());
  const ep = recent.filter(e => e.type === 'episode').pop();
  const tense = recent.filter(e => e.type === 'daily' && ['Moderate', 'Strong'].includes(e.tension)).pop();
  const day = d => d === today() ? 'today' : `on ${niceDate(d)}`;
  return ep ? `Spasm logged ${day(ep.date)}.` : tense ? `Tension logged as ${tense.tension.toLowerCase()} ${day(tense.date)}.` : '';
}
// Same points either way, so the choice is about the back and nothing else. s = the session that was about to start, if any.
function offerRecovery(s, done) {
  const flareSession = () => { if (!entries.some(e => e.type === 'workout' && e.date === today())) startSession(FLARE); };
  ask('Tension is up. Make today a recovery day?', '<p class="hint" style="font-size:15px">Same points as training.</p>', [
    { label: 'Recovery day', cls: 'primary', fn: () => { const before = gameBefore(); putEntry(newFlare(today())); done?.('recovery'); gameAfter(before, true); flareSession(); } },
    { label: 'Flare mode', fn: () => { setFlare(true); done?.('flare'); flareSession(); } },
    { label: 'Train anyway', fn: () => { done?.('train'); if (s) startSession(s); } },
  ], () => done?.('train'));
}
const requestStart = s => SESSIONS.includes(s.key) && !recovering() && tensionWarning() ? offerRecovery(s) : startSession(s);

// ----- rendering
function describe(x) {
  const n = x.sets.length, side = x.perSide ? ', each side' : '';
  if (x.kind === 'hold') return x.sets.every(t => +t.reps === 1) ? `${n} × ${x.sets[0].sec} s hold${side}` : `${n} sets: ${x.sets.map(t => t.reps).join(', ')} reps × ${x.sets[0].sec} s hold${side}`;
  if (x.kind === 'carry') return `${n} × ${x.sets[0].m} m${side}`;
  return `${n} × ${x.sets[0].reps} reps${side}`;
}
const exHtml = list => list.map(x => `<div class="pex"><div><b>${esc(x.name)}</b> <span class="hint">${esc(describe(x))}</span></div><div class="hint">${esc(x.cue)}</div></div>`).join('');
const STRETCH_ONLY = { key: 'S', title: 'Stretch and mobility only', activity: 'Stretching / mobility', minutes: 12, stretchOnly: true, strength: [] };
function sessionHtml(s) {
  if (s.stretchOnly) return `<div class="hint" style="margin-top:6px">About 12 minutes, any time after the first hour of the day. Good on rest days, after a long day in the apron, or in the evening.</div>
    <div class="rgroup">Warm-up</div>${exHtml([catCamel()])}<div class="rgroup">Stretches (30 s holds, breathe slowly)</div>${exHtml(stretches(false))}`;
  const b3 = big3(phase(), !!s.flare);
  let n = 1;
  return `<div class="hint" style="margin-top:6px"><b>${n++}. Cardio, ${s.minutes} min.</b> ${esc(s.cardio)}</div>
    <div class="rgroup">${n++}. Cat-camel, then McGill Big 3 (descending pyramid, rest 20–30 s between sets)</div>${exHtml([catCamel(), ...b3])}
    ${s.strength.length ? `<div class="rgroup">${n++}. Core strength</div>${exHtml(s.strength)}` : ''}
    <div class="rgroup">${n++}. Stretch (cool-down, 30 s holds)</div>${exHtml(stretches(!!s.flare))}`;
}
const routine = s => s.stretchOnly ? [catCamel(), ...stretches(false)] : [catCamel(), ...big3(phase(), !!s.flare), ...s.strength, ...stretches(!!s.flare)];
let shownKey = null;
function renderPlan() {
  const p = phase(), flare = recovering();
  $('#plan-phase').value = String(p); $('#plan-flare').checked = flareOn();
  const done = weekDone(), doneKeys = new Set(done.map(e => e.planSession));
  const doneToday = done.find(e => e.date === today());
  $('#plan-week').innerHTML = SESSIONS.map(k => `<button type="button" class="dot ${doneKeys.has(k) ? 'done' : ''} ${shownKey === k ? 'sel' : ''}" data-k="${k}" aria-label="Session ${k}${doneKeys.has(k) ? ', done' : ''}">${k}</button>`).join('') +
    `<span class="hint" style="margin-left:6px">${SESSIONS.filter(k => doneKeys.has(k)).length}/5 this week${done.some(e => e.planSession === 'F') ? ', plus flare sessions' : ''}</span>`;
  $$('#plan-week .dot').forEach(b => b.onclick = () => { shownKey = b.dataset.k; renderPlan(); });
  const warn = tensionWarning();
  $('#plan-warn').innerHTML = warn && !flare ? `<div class="warnbox">${esc(warn)} Consider flare mode for a couple of days.</div>` : '';
  let s;
  if (flare) s = FLARE;
  else { const k = shownKey || nextKey(); s = k ? sessionDef(k, p) : null; }
  $('#plan-title').textContent = flare ? (flareOn() ? 'Flare mode' : 'Recovery day') : s ? `${shownKey ? 'Session' : (doneToday ? 'Done today. Next up:' : 'Today:')} ${s.key}, ${s.title}` : 'All 5 sessions done this week. Rest or take an easy walk.';
  $('#plan-body').innerHTML = s ? sessionHtml(s) : '';
  $('#plan-start').style.display = s ? '' : 'none';
  $('#plan-start').onclick = () => requestStart(s);
  $('#plan-details').hidden = !s; $('#plan-stretch').hidden = flare; $('#plan-next').hidden = !shownKey;
}
let loadedForm = ''; // the form as a session filled it in, so an untouched one can be swapped without asking
function startSession(s) {
  const r = $('#v-workout');
  if (!leaveEdit()) return; // a new session, even if an old workout was open for editing
  if (formDirty('workout') && formText('workout') !== loadedForm && !confirm('Replace the workout you have started filling in?')) return;
  if (view !== 'workout') openView('workout');
  resetWorkout(); setSeg(r, 'activity', s.activity);
  $('#w-min').value = s.minutes; $('#w-plan').value = s.key;
  routine(s).forEach(x => exRow(x, 'targets'));
  $('#w-notes').value = s.stretchOnly ? 'Stretch routine' : `Plan session ${s.key}${s.key === 'F' ? '' : `, phase ${phase()}`}`;
  syncGym(); $('#save-workout').textContent = s.stretchOnly ? 'Save stretching' : `Save session ${s.key}`; loadedForm = formText('workout');
  document.querySelector('#workout-form').scrollIntoView({ behavior: 'smooth' });
  toast('Session loaded. Adjust anything, then save.');
}
$('#plan-phase').onchange = () => { settings.planPhase = $('#plan-phase').value; saveSettings(); renderPlan(); };
$('#plan-flare').onchange = () => setFlare($('#plan-flare').checked);
$('#plan-next').onclick = () => { shownKey = null; renderPlan(); };
$('#plan-stretch').onclick = () => {
  $('#plan-title').textContent = 'Stretch and mobility only'; $('#plan-body').innerHTML = sessionHtml(STRETCH_ONLY);
  $('#plan-details').hidden = $('#plan-next').hidden = false; $('#plan-start').style.display = ''; $('#plan-start').onclick = () => startSession(STRETCH_ONLY);
};
