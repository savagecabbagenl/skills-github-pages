// ---------- Workout plan ----------
// Self-directed plan for a flexion-intolerant (discogenic) low back that also dislikes end-range extension,
// with left hip OA and right patellofemoral OA. Neutral spine, endurance before strength, cardio every session.
// Uses globals from index.html / food.js: $, $$, esc, entries, settings, saveSettings, toast, setSeg, exRow, syncGym, show, nowLocal.

const BIG3 = {
  1: [
    { name: 'McGill curl-up', sets: '1', reps: '5-3-1 × 10 s', cue: 'One knee bent, hands under the low back arch. Brace, lift head and shoulders a few cm as one unit. No chin tuck, no flattening the back. Switch the bent leg halfway.' },
    { name: 'Side bridge (from knees)', sets: '1/side', reps: '5-3-1 × 10 s', cue: 'Elbow under shoulder, knees bent, hips forward so knee-hip-shoulder are in a line. Breathe while holding.' },
    { name: 'Bird dog', sets: '1/side', reps: '5-3-1 × 10 s', cue: 'Reach arm and opposite leg out long, not up. Hips and back stay level, like a cup of tea on your low back. Make a fist and squeeze.' },
  ],
  2: [
    { name: 'McGill curl-up', sets: '1', reps: '6-4-2 × 10 s', cue: 'Same as before. Lift elbows off the floor slightly to make it harder.' },
    { name: 'Side bridge (from feet)', sets: '1/side', reps: '6-4-2 × 10 s', cue: 'Top foot in front of bottom foot. If the hip complains, go back to knees.' },
    { name: 'Bird dog', sets: '1/side', reps: '6-4-2 × 10 s', cue: 'Add a small square sweep with hand and foot at the end of each hold.' },
  ],
  3: [
    { name: 'McGill curl-up', sets: '1', reps: '8-6-4 × 10 s', cue: 'Elbows up, add a deep breath in and out at the top of each hold.' },
    { name: 'Side bridge (from feet)', sets: '1/side', reps: '8-6-4 × 10 s', cue: 'Option: roll from one side to the other through a front plank, moving shoulders and hips together.' },
    { name: 'Bird dog', sets: '1/side', reps: '8-6-4 × 10 s', cue: 'Keep the sweep. Speed never matters, the level pelvis does.' },
  ],
};

const STRENGTH = {
  A: [ // anti-rotation / carry / hinge
    { name: 'Pallof press (band or cable)', sets: { 1: 2, 2: 3, 3: 3 }, reps: '10/side', cue: 'Stand side-on to the anchor, press straight out and hold 2 s. Don\'t let the trunk rotate.' },
    { name: 'Suitcase carry (one hand)', sets: { 1: 2, 2: 3, 3: 4 }, reps: '30 m/side', cue: 'Walk tall, don\'t lean. Pick the weight up from a bench or rack, never from the floor.' },
    { name: 'Glute bridge', sets: { 1: 2, 2: 3, 3: 3 }, reps: '10 × 3 s', cue: 'Brace first, then drive hips up only to a straight line. Don\'t arch at the top.' },
    { name: 'Hip hinge drill (dowel on back)', sets: { 1: 2, 2: 2, 3: 2 }, reps: '10', cue: 'Dowel touches head, upper back and sacrum the whole time. Practise for putting on shoes and socks.' },
  ],
  B: [ // legs / upper back / anti-extension
    { name: 'Sit-to-stand to a high box', sets: { 1: 2, 2: 3, 3: 3 }, reps: '8', cue: 'Box at knee height or higher. Hinge to sit, stand without rocking forward. Hold a dumbbell at the chest later.' },
    { name: 'Standing cable/band row', sets: { 1: 2, 2: 3, 3: 3 }, reps: '12', cue: 'Upright, split stance, no forward lean or twist. Upper-back endurance for the lead apron.' },
    { name: 'Front plank (knees, then feet)', sets: { 1: 1, 2: 1, 3: 1 }, reps: '5-3-1 × 10 s', cue: 'Squeeze glutes and fists. Stop before the back sags.' },
    { name: 'Farmer carry (both hands)', sets: { 1: 2, 2: 3, 3: 4 }, reps: '30 m', cue: 'Heavy enough to feel it in the trunk. Lift from a bench, not the floor.' },
  ],
};
const STRENGTH_P3_EXTRA = { name: 'Stir the pot (Swiss ball)', sets: { 3: 2 }, reps: '5 circles each way', cue: 'Forearms on the ball, plank position, small circles. Only if the plank is solid.' };

// Cardio by phase: [minutes, treadmill speed/incline text, elliptical text]
const CARDIO = {
  1: { tm: 25, tmText: 'Treadmill: 4.5–5.5 km/h, 3–5% incline, RPE 4–5 (can talk in full sentences).', el: 25, elText: 'Elliptical: steady, low–moderate resistance, stand tall, light hands on the fixed handles.', long: 30 },
  2: { tm: 30, tmText: 'Treadmill: 5–5.5 km/h, 5–8% incline, RPE 5–6.', el: 30, elText: 'Elliptical: steady, moderate resistance, RPE 5–6.', long: 40 },
  3: { tm: 35, tmText: 'Treadmill: 5–6 km/h, up to 8–10% incline if hip and knee are happy, RPE 6.', el: 35, elText: 'Elliptical intervals: 2 min easy / 1 min harder, repeated, RPE up to 7.', long: 45 },
};

const SESSIONS = ['A', 'B', 'C', 'D', 'E'];
function sessionDef(key, phase) {
  const c = CARDIO[phase];
  const strength = (set) => STRENGTH[set].concat(phase === 3 && set === 'B' ? [STRENGTH_P3_EXTRA] : []).map(x => ({ ...x, sets: String(x.sets[phase] ?? x.sets[3]) }));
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
  big3: [
    { name: 'McGill curl-up', sets: '1', reps: '3-2-1 × 10 s', cue: 'Only if it doesn\'t increase pain. Small lift.' },
    { name: 'Side bridge (from knees)', sets: '1/side', reps: '3-2-1 × 10 s', cue: 'Knees only.' },
    { name: 'Bird dog', sets: '1/side', reps: '3-2-1 × 10 s', cue: 'Can do arm-only or leg-only if full is too much.' },
  ], strength: [] };

// ----- state
const phase = () => +(settings.planPhase || 1);
const flareMode = () => !!settings.planFlare;
function weekStart(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function weekDone() {
  const ws = isoDay(weekStart());
  return entries.filter(e => e.type === 'workout' && e.date >= ws && e.planSession);
}
function nextKey() { const done = new Set(weekDone().map(e => e.planSession)); return SESSIONS.find(k => !done.has(k)) || null; }
function tensionWarning() {
  const since = isoDay(new Date(Date.now() - 3 * 864e5));
  const recent = entries.filter(e => e.date >= since);
  const tense = recent.find(e => e.type === 'daily' && ['Moderate', 'Strong'].includes(e.tension));
  const ep = recent.find(e => e.type === 'episode');
  return ep ? `Spasm episode logged on ${ep.date}.` : tense ? `Tension logged as ${tense.tension.toLowerCase()} on ${tense.date}.` : '';
}

// ----- rendering
const exHtml = list => list.map(x => `<div class="pex"><div><b>${esc(x.name)}</b> <span class="hint">${esc(x.sets)} × ${esc(x.reps)}</span></div><div class="hint">${esc(x.cue)}</div></div>`).join('');
function sessionHtml(s) {
  const big3 = s.big3 || BIG3[phase()];
  return `<div class="hint" style="margin-top:6px"><b>1. Cardio, ${s.minutes} min.</b> ${esc(s.cardio)}</div>
    <div class="rgroup">2. McGill Big 3 (descending pyramid, rest 20–30 s between)</div>${exHtml(big3)}
    ${s.strength.length ? `<div class="rgroup">3. Core strength</div>${exHtml(s.strength)}` : ''}`;
}
let shownKey = null;
function renderPlan() {
  const p = phase(), flare = flareMode();
  $('#plan-phase').value = String(p); $('#plan-flare').checked = flare;
  const done = weekDone(), doneKeys = new Set(done.map(e => e.planSession));
  const doneToday = done.find(e => e.date === isoDay(new Date()));
  $('#plan-week').innerHTML = SESSIONS.map(k => `<button type="button" class="dot ${doneKeys.has(k) ? 'done' : ''} ${shownKey === k ? 'sel' : ''}" data-k="${k}">${k}</button>`).join('') +
    `<span class="hint" style="margin-left:6px">${doneKeys.size}/5 this week${done.some(e => e.planSession === 'F') ? ' · flare sessions logged' : ''}</span>`;
  $$('#plan-week .dot').forEach(b => b.onclick = () => { shownKey = b.dataset.k; renderPlan(); });
  const warn = tensionWarning();
  $('#plan-warn').innerHTML = warn && !flare ? `<div class="warnbox">${esc(warn)} Consider switching on flare mode for a couple of days.</div>` : '';
  let s;
  if (flare) s = FLARE;
  else { const k = shownKey || nextKey(); s = k ? sessionDef(k, p) : null; }
  $('#plan-title').textContent = flare ? 'Flare mode' : s ? `${shownKey ? 'Session' : (doneToday ? 'Done today. Next up:' : 'Today:')} ${s.key}, ${s.title}` : 'All 5 sessions done this week. Rest or take an easy walk.';
  $('#plan-body').innerHTML = s ? sessionHtml(s) : '';
  $('#plan-start').style.display = s ? '' : 'none';
  $('#plan-start').onclick = () => startSession(s);
}
function startSession(s) {
  const r = $('#v-workout');
  resetWorkout(); setSeg(r, 'activity', s.activity);
  $('#w-min').value = s.minutes; $('#w-plan').value = s.key;
  [...(s.big3 || BIG3[phase()]), ...s.strength].forEach(x => exRow({ name: x.name, sets: x.sets.replace('/side', ''), reps: x.reps }));
  $('#w-notes').value = `Plan session ${s.key}${s.key === 'F' ? '' : `, phase ${phase()}`}`;
  syncGym(); $('#save-workout').textContent = `Save session ${s.key}`;
  document.querySelector('#workout-form').scrollIntoView({ behavior: 'smooth' });
  toast('Session loaded. Adjust anything, then save.');
}
$('#plan-phase').onchange = () => { settings.planPhase = $('#plan-phase').value; saveSettings(); renderPlan(); };
$('#plan-flare').onchange = () => { settings.planFlare = $('#plan-flare').checked; saveSettings(); shownKey = null; renderPlan(); };
$('#plan-next').onclick = () => { shownKey = null; renderPlan(); };
renderPlan();
