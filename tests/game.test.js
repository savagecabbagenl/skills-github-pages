// Run with: node --test tests/*.test.js
// Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');

const STRETCH = ['Cat-camel', 'Standing hip flexor stretch', 'Calf stretch at the wall', 'Knees to chest (lying)', 'Doorway chest stretch'];
const TG = { kcal: 2400, p: 130, c: 250, f: 75, fib: 34 };
const day = (d, n) => G.iso(G.dayNum(d) + n);
let seq = 0;
const E = (type, date, o = {}) => ({ id: 'x' + ++seq, type, date, savedAt: date + 'T12:00:00Z', ...o });
const daily = (d, o = {}) => E('daily', d, { function: '7', pain: '2', painMax: '3', ...o });
const wo = (d, o = {}) => E('workout', d, { when: d + 'T17:00', activity: 'Elliptical', activityOther: '', minutes: '30', exercises: [], backNext: '', planSession: '', ...o });
const ep = (d, t = '20:00', o = {}) => E('episode', d, { when: `${d}T${t}`, severity: '5', recoveryDays: '', ...o });
const flare = (d, end = '', t = '00:00') => E('flare', d, { when: `${d}T${t}`, end });
const trk = (d, key, value) => ({ ...E('tracker', d, { key, value }), id: `trk:${d}:${key}` });
const food = (d, meal, o = {}) => E('food', d, { meal, foodId: 'usda:' + meal, kcal: 700, p: 45, c: 80, f: 20, fib: 12, ...o });
const hold = (name, sets = 3) => ({ name, kind: 'hold', perSide: false, sets: Array.from({ length: sets }, () => ({ reps: '3', sec: '10' })) });
const B3 = [hold('McGill curl-up'), hold('Side bridge (from knees)'), hold('Bird dog')];
const ST = STRETCH.slice(0, 3).map(n => hold(n, 1));
const full = (d, k) => wo(d, { planSession: k, exercises: [...B3, ...ST], backNext: 'Same' }); // the best possible training day
const run = (entries, today, o = {}) => G.compute({ entries, today, targetsFor: () => TG, stretchNames: STRETCH, ...o });
const dayXp = (s, d, rule) => (s.xpByDay[d] || []).filter(l => !rule || l.rule === rule).reduce((a, l) => a + l.xp, 0);
const rules = (s, d) => (s.xpByDay[d] || []).map(l => l.rule);
const BASE = ['move', 'plan', 'curl', 'side', 'bird', 'stretch', 'next', 'recover', 'rest'];
const base = (s, d) => (s.xpByDay[d] || []).filter(l => BASE.includes(l.rule)).reduce((a, l) => a + l.xp, 0);
const weekBase = (s, mon) => [0, 1, 2, 3, 4, 5, 6].reduce((a, i) => a + base(s, day(mon, i)), 0);
const plain = s => JSON.parse(JSON.stringify(s));
const M = '2026-03-02'; // a Monday before quests start, so quests stay out of the arithmetic
const QM = '2027-01-04'; // a Monday after quests start
const END = '2026-03-31';

// Deterministic random numbers
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function randomLog(r, start, n) {
  const out = [], pick = (...a) => a[Math.floor(r() * a.length)];
  for (let i = 0; i < n; i++) {
    const d = day(start, i);
    if (r() < 0.6) out.push(daily(d, { tension: pick('', 'None', 'Strong'), mood: pick('', '5'), sleepHours: pick('', '7') }));
    while (r() < 0.45) out.push(pick(
      () => full(d, pick('A', 'B', 'C', 'D', 'E')), () => wo(d, { planSession: pick('A', 'B', 'S', 'F', ''), activity: pick('Walk', 'Stretching / mobility', 'Elliptical'), minutes: pick('5', '12', '40'), when: `${d}T${pick('07:00', '18:30', '21:00')}`, backNext: pick('', 'Same') }))());
    if (r() < 0.06) out.push(ep(d, pick('06:30', '20:00')));
    if (r() < 0.05) out.push(flare(d, day(d, Math.floor(r() * 5)), pick('08:00', '19:00')));
    if (r() < 0.3) out.push(trk(d, 'move', 'rest'));
    if (r() < 0.5) out.push(trk(d, 'junk', pick('kept', 'slip', '')));
    if (r() < 0.5) out.push(trk(d, 'alcohol', pick('kept', 'slip')));
    if (r() < 0.4) MEALS.forEach(m => r() < 0.8 && out.push(food(d, m)));
    if (r() < 0.3) out.push(E('weight', d, { kg: 80 - i * 0.03 + r() }));
  }
  return out;
}
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];

// ---------- XP rules ----------
test('empty log', () => {
  const s = run([], '2027-01-04');
  assert.equal(s.xp, 0); assert.equal(s.level.n, 1); assert.equal(s.streaks.log.cur, 0);
  assert.equal(s.quests.daily.length, 3); assert.equal(s.quests.weekly.length, 3); assert.equal(s.first, null);
});

test('check-in rules at the threshold and just below', () => {
  const at = o => run([E('daily', M, o)], M);
  assert.equal(at({ function: '0', pain: '0' }).xp, 0);
  assert.equal(at({ function: '0', pain: '0', painMax: '0' }).xp, 20, 'zero is an answer');
  assert.equal(at({ amStiff: '0', pain: '1', tension: 'None' }).xp, 20, 'three symptoms: check-in only');
  assert.equal(at({ amStiff: '0', pain: '1', tension: 'None', neck: 'No' }).xp, 30);
  assert.equal(at({ mood: '5', energy: '5', stress: '5' }).xp, 0);
  assert.equal(at({ mood: '5', energy: '5', stress: '5', anxiety: '5' }).xp, 10);
  assert.equal(at({ sleepHours: '6' }).xp, 5);
  assert.equal(at({ phq1: 'Not at all', phq2: 'Not at all', gad1: 'Not at all' }).xp, 0);
});

test('weekly check pays once a week', () => {
  const q = { phq1: 'Not at all', phq2: 'Not at all', gad1: 'Not at all', gad2: 'Not at all' };
  assert.equal(run([E('daily', M, q), E('daily', day(M, 3), q)], END).xp, 25);
  assert.equal(run([E('daily', M, q), E('daily', day(M, 7), q)], END).xp, 50);
});

test('movement day: 10 minutes, or 3 done sets, or 30 Health minutes', () => {
  const x = o => run([wo(M, { minutes: '', ...o })], M).xp;
  assert.equal(x({ minutes: '9' }), 0); assert.equal(x({ minutes: '10' }), 40);
  assert.equal(x({ planSession: 'A' }), 0, 'an empty plan session is not a workout');
  const row = n => [{ name: 'Lat pulldown', kind: 'wt', sets: [...Array(n).fill({ reps: '10', kg: '' }), { reps: '', kg: '20' }] }];
  assert.equal(x({ exercises: row(2) }), 0); assert.equal(x({ exercises: row(3) }), 40);
  assert.equal(run([E('healthday', M, { exerciseMin: 29 })], M).xp, 0);
  assert.equal(run([E('healthday', M, { exerciseMin: 30 })], M).xp, 40);
});

test('the best training day is 85, itemised', () => {
  const s = run([full(M, 'A')], M);
  assert.deepEqual(s.xpByDay[M], [
    { rule: 'move', label: 'Movement', xp: 40 }, { rule: 'curl', label: 'Curl-up', xp: 3 }, { rule: 'side', label: 'Side bridge', xp: 3 },
    { rule: 'bird', label: 'Bird dog', xp: 4 }, { rule: 'stretch', label: 'Stretching', xp: 10 }, { rule: 'next', label: 'Next morning', xp: 5 },
    { rule: 'plan', label: 'Session A, first this week', xp: 20 }]);
  assert.equal(s.xp, 85);
});

test('old-format exercises and phase names still count', () => {
  const ex = [{ name: 'McGill curl-up', sets: '3', reps: '8', kg: '' }, { name: 'Side plank (from feet)', sets: '3', reps: '6' }, { name: 'bird dog', sets: '', reps: '5' }];
  const s = run([wo(M, { minutes: '', exercises: ex })], M);
  assert.equal(s.xp, 50); assert.ok(s.dayState(M).big3);
});

test('stretching: three different stretches, or the stretch activity', () => {
  const ex = n => STRETCH.slice(0, n).map(x => hold(x, 1));
  assert.ok(!rules(run([wo(M, { exercises: ex(2) })], M), M).includes('stretch'));
  assert.ok(rules(run([wo(M, { exercises: ex(3) })], M), M).includes('stretch'));
  assert.equal(run([wo(M, { activity: 'Stretching / mobility', minutes: '5' })], M).xp, 10, 'on its own it is a base of 10');
});

test('each plan session pays once a week', () => {
  const s = run([wo(M, { planSession: 'A' }), wo(day(M, 2), { planSession: 'A' }), wo(day(M, 7), { planSession: 'A' })], END);
  assert.equal(dayXp(s, M), 60); assert.equal(dayXp(s, day(M, 2)), 40); assert.equal(dayXp(s, day(M, 7)), 60);
});

test('food: meals, macros, and enough energy with no upper limit', () => {
  const at = (list, tf = () => TG) => run(list, M, { targetsFor: tf });
  assert.equal(at([food(M, 'Snacks', { p: 0, fib: 0 })]).xp, 0);
  assert.equal(at([food(M, 'Lunch', { p: 0, fib: 0 })]).xp, 5);
  assert.equal(at([food(M, 'Lunch', { p: 0, fib: 0 }), food(M, 'Dinner', { p: 0, fib: 0 })]).xp, 10);
  const three = (kcal, tf) => at(['Breakfast', 'Lunch', 'Dinner'].map(m => food(M, m, { kcal, p: 0, fib: 0 })), tf);
  assert.equal(three(679).xp, 20); assert.equal(three(680).xp, 30); assert.equal(three(3000).xp, 30, 'eating over costs nothing');
  const low = () => ({ kcal: 900 });
  assert.equal(three(499, low).xp, 20, 'a low override does not lower the floor'); assert.equal(three(500, low).xp, 30);
  const p = v => dayXp(at([food(M, 'Snacks', { p: v, fib: 0 })]), M);
  assert.equal(p(116.9), 0); assert.equal(p(117), 10);
  assert.equal(at([food(M, 'Snacks')], () => null).xp, 0);
});

test('trackers: honesty pays, silence does not, and no bulk back-fill', () => {
  const s = run([daily(M), trk(M, 'junk', 'slip'), trk(M, 'alcohol', 'kept'), trk(day(M, 1), 'junk', ''), trk(day(M, -5), 'junk', 'kept')], day(M, 1));
  assert.equal(dayXp(s, M), 20 + 10 + 15); assert.equal(dayXp(s, day(M, 1)), 0); assert.equal(dayXp(s, day(M, -5)), 0);
});

test('weigh-ins: first three days a week', () => {
  assert.equal(run([0, 1, 2, 3].map(i => E('weight', day(M, i), { kg: 80 })), day(M, 4)).xp, 30);
});

test('weight trend bands', () => {
  const pay = (goal, pct, o = {}) => { const g = E('goals', M, { goal, ...o });
    const s = run([g, ...[0, 2].map(i => E('weight', day(M, i), { kg: 80 })), ...[7, 9].map(i => E('weight', day(M, i), { kg: 80 * (1 + pct / 100) }))], day(M, 14));
    return dayXp(s, day(M, 13), 'trend'); };
  for (const [g, p, want] of [['-500', -1, 30], ['-500', -1.05, 0], ['-500', 0.2, 30], ['-500', 0.3, 0], ['0', -0.5, 30], ['0', 0.6, 0], ['250', 0, 0], ['250', 0.3, 30], ['250', 0.6, 0]]) assert.equal(pay(g, p), want, `${g} ${p}`);
  assert.equal(pay('-500', -0.9, { goalKg: 82 }), 0, 'already below goal weight: holding steady pays, more loss does not');
  assert.equal(pay('-500', 0.4, { goalKg: 82 }), 30);
  const s = run([...[0, 2].map(i => E('weight', day(M, i), { kg: 80 })), ...[7, 9].map(i => E('weight', day(M, i), { kg: 78 })), ...[14, 16].map(i => E('weight', day(M, i), { kg: 76 }))], day(M, 21));
  assert.match(s.weightNote, /Eat a little more.*get it checked/);
});

test('rest days: 40, at most two a week', () => {
  const s = run([daily(M), ...[0, 1, 2].map(i => trk(day(M, i), 'move', 'rest'))], day(M, 3));
  assert.equal(weekBase(s, M), 80);
});

test('changing goals today leaves past XP alone', () => {
  const a = [E('goals', M, { goal: '0' }), ...[0, 2, 7, 9].map(i => E('weight', day(M, i), { kg: 80 }))];
  assert.equal(run(a, day(M, 16)).xp, run([...a, E('goals', day(M, 16), { goal: '-500' })], day(M, 16)).xp);
});

test('levels', () => {
  for (const [L, xp] of [[1, 0], [2, 100], [3, 275], [5, 850], [10, 3600], [15, 8225], [20, 14725], [30, 33350], [40, 59475], [50, 93100]]) { assert.equal(G.xpFor(L), xp); assert.equal(G.levelFor(xp).n, L); if (L > 1) assert.equal(G.levelFor(xp - 1).n, L - 1); }
  assert.equal(G.titleFor(4), 'On Your Feet'); assert.equal(G.titleFor(99), 'Legend');
});

// ---------- Weekly parity ----------
test('perfect training week = seven flare days = seven training days = 505', () => {
  const T7 = day(M, 7), ks = 'ABCDE';
  const plan = run([...[0, 1, 2, 3, 4].map(i => full(day(M, i), ks[i])), trk(day(M, 5), 'move', 'rest'), trk(day(M, 6), 'move', 'rest')], T7);
  const fl = run([flare(M, day(M, 6)), ...[0, 1, 2, 3, 4, 5, 6].map(i => daily(day(M, i)))], T7);
  const seven = run([0, 1, 2, 3, 4, 5, 6].map(i => full(day(M, i), ks[i] || '')), T7);
  assert.deepEqual([plan, fl, seven].map(s => weekBase(s, M)), [505, 505, 505]);
});

test('no week can pay more than 505 for movement, recovery and rest', () => {
  const r = rng(11);
  for (let k = 0; k < 40; k++) { const s = run(randomLog(r, M, 28), day(M, 28)); for (let w = 0; w < 4; w++) assert.ok(weekBase(s, day(M, w * 7)) <= 505); }
});

test('recovery: 85 with a check-in or a spasm logged that day, 40 without', () => {
  const s = run([flare(M, day(M, 3)), daily(M), wo(day(M, 1), { activity: 'Walk' }), ep(day(M, 2)), full(day(M, 1), 'A')], day(M, 9));
  assert.equal(base(s, M), 85); assert.equal(base(s, day(M, 2)), 85); assert.equal(base(s, day(M, 3)), 0);
  assert.equal(base(run([flare(M), wo(M, { activity: 'Walk', planSession: 'F', minutes: '' })], M), M), 40);
});

// ---------- Safety properties ----------
test('a spasm on Monday evening blocks a Wednesday morning session, and Wednesday is still a recovery day', () => {
  const w = day(M, 2), late = day(M, 3), a = wo(w, { when: w + 'T10:00' }), b = wo(late);
  const s = run([ep(M), a, daily(w), b], late);
  assert.ok(s.blocked[a.id]); assert.equal(base(s, w), 85); assert.ok(!s.blocked[b.id]); assert.equal(base(s, late), 40);
});

test('a workout done before the evening spasm keeps its credit', () => {
  const a = full(M, 'A'); a.when = M + 'T10:00';
  const s = run([a, ep(M, '20:00')], M); assert.ok(!s.blocked[a.id]); assert.equal(base(s, M), 85);
  const f = run([a, flare(M, '', '19:00')], M); assert.ok(!f.blocked[a.id]);
});

test('a blocked workout never adds XP, however it is described', () => {
  const r = [flare(M), daily(day(M, 1))], t = day(M, 1);
  for (const d of [M, t]) assert.equal(run([...r, full(d, 'A')], t).xp, run(r, t).xp);
  assert.equal(run([...r, wo(M, { activity: 'Stretching / mobility', planSession: 'S' })], t).xp, run(r, t).xp, 'the full stretch session is not a recovery session');
});

test('symptom, mood, PHQ and effort values never change XP', () => {
  const r = rng(5);
  for (const start of [M, QM]) for (let k = 0; k < 12; k++) {
    const log = randomLog(r, start, 30), t = day(start, 30), a = run(log, t);
    const swap = log.map(e => { const o = { ...e };
      for (const f of ['function', 'pain', 'painMax', 'mood', 'energy', 'stress', 'anxiety', 'sleepHours', 'severity', 'rpe', 'amStiff', 'recoveryDays']) if (o[f] !== '' && o[f] != null) o[f] = String(Math.floor(r() * 11));
      if (o.tension) o.tension = 'Strong'; if (o.phq1) o.phq1 = 'Nearly every day'; if (o.backNext) o.backNext = 'Flare'; o.kcalBurned = 999; return o; });
    assert.deepEqual(plain(run(swap, t).xpByDay), plain(a.xpByDay));
  }
});

test('logging a spasm or flare never lowers the week total when the affected days have a check-in', () => {
  const r = rng(77); let n = 0;
  for (const start of [M, QM]) for (let k = 0; k < 250; k++) {
    let log = randomLog(r, start, 21); const at = Math.floor(r() * 18), d = day(start, at), isEp = r() < 0.6, len = isEp ? 2 : Math.floor(r() * 3), t = day(start, 21);
    for (let i = 0; i <= len; i++) log.push(daily(day(d, i), { savedAt: '2099' }));
    const a = run(log, t), b = run([...log, isEp ? ep(d, r() < 0.5 ? '06:00' : '21:00') : flare(d, day(d, len))], t);
    for (let w = 0; w < 3; w++) assert.ok(b.weekState(day(start, w * 7)).xp >= a.weekState(day(start, w * 7)).xp, `case ${k} week ${w}: ${a.weekState(day(start, w * 7)).xp} -> ${b.weekState(day(start, w * 7)).xp}`);
    n++;
  }
  assert.equal(n, 500);
});

test('adding a workout never lowers XP, and the receipt adds up', () => {
  const r = rng(123);
  for (const start of [M, QM]) for (let k = 0; k < 250; k++) {
    const log = randomLog(r, start, 21), d = day(start, Math.floor(r() * 21)), t = day(start, 21);
    const w = r() < 0.6 ? full(d, 'ABCDE'[Math.floor(r() * 5)]) : wo(d, { minutes: r() < 0.5 ? '5' : '30', activity: r() < 0.5 ? 'Walk' : 'Elliptical', backNext: '' });
    const a = run(log, t), b = run([...log, w], t), x = G.diff(a, b);
    assert.ok(b.xp >= a.xp, `case ${k}: ${a.xp} -> ${b.xp}`); assert.equal(x.xp, b.xp - a.xp); assert.equal(x.lines.reduce((s, l) => s + l.xp, 0), x.xp);
  }
});

test('a repeated session earlier in a busy week cannot cost XP', () => {
  const log = [1, 2, 3, 4, 5].map((i, j) => full(day(M, i), 'ABCDE'[j])), t = day(M, 6);
  assert.ok(run([...log, wo(M, { planSession: 'E' })], t).xp >= run(log, t).xp + 40);
});

test('eating under 85% never earns Ate enough; losing over 1% never earns the trend', () => {
  const r = rng(9);
  for (let i = 0; i < 50; i++) {
    const s = run(['Breakfast', 'Lunch', 'Dinner'].map(m => food(M, m, { kcal: r() * 679 })), M); assert.ok(!rules(s, M).includes('energy'));
    const w = run([E('goals', M, { goal: ['-500', '0', '250'][i % 3] }), ...[0, 1].map(k => E('weight', day(M, k), { kg: 90 })), ...[7, 8].map(k => E('weight', day(M, k), { kg: 89 - r() * 5 }))], day(M, 14));
    assert.ok(!rules(w, day(M, 13)).includes('trend'));
  }
});

test('Health minutes in a flare do not count as training', () => {
  const s = run([flare(M), E('healthday', M, { exerciseMin: 45 })], M);
  assert.equal(s.xp, 0); assert.equal(s.week.done, 0);
});

// ---------- Determinism ----------
test('shuffled input, repeat runs, and delete then re-add give the same result', () => {
  const r = rng(3), log = randomLog(r, '2026-11-20', 70), t = '2027-01-28', a = plain(run(log, t));
  for (let i = 0; i < 5; i++) assert.deepEqual(plain(run(shuffle(log, r), t)), a);
  assert.deepEqual(plain(run(log, t)), a);
  const gone = log.filter(e => e.type !== 'episode'), back = log.filter(e => e.type === 'episode');
  assert.deepEqual(plain(run([...gone, ...back], t)), a);
  assert.deepEqual(log, JSON.parse(JSON.stringify(log)), 'input is not modified');
});

test('duplicates credit once', () => {
  const a = daily(M), b = { ...daily(M), savedAt: '2099', mood: '5', energy: '5', stress: '5', anxiety: '5' };
  assert.equal(run([a, b], M).xp, 30); assert.equal(run([b, a], M).xp, 30);
  assert.equal(run([wo(M), wo(M, { source: 'health', activity: '', activityOther: 'Elliptical' }), E('healthday', M, { exerciseMin: 30 })], M).xp, 40);
});

test('daylight saving, year end and leap day do not break weeks or streaks', () => {
  for (const [from, n] of [['2026-03-01', 15], ['2026-10-25', 15], ['2026-12-20', 20], ['2028-02-20', 15]]) {
    const s = run(Array.from({ length: n }, (_, i) => daily(day(from, i))), day(from, n - 1));
    assert.equal(s.streaks.log.cur, n); assert.equal(s.streaks.log.best, n); assert.equal(Object.keys(s.xpByDay).length, n);
  }
  const s = run(['2026-12-28', '2026-12-31', '2027-01-03'].map(d => wo(d)), '2027-01-03'); assert.equal(s.week.done, 3); assert.equal(s.week.date, '2026-12-28');
});

test('the result does not depend on the device time zone', () => {
  const { execFileSync } = require('node:child_process');
  const code = `const G=require(${JSON.stringify(require.resolve('../game.js'))});const e=Array.from({length:300},(_,i)=>({id:'a'+i,type:i%3?'daily':'workout',date:G.iso(20500+i),when:G.iso(20500+i)+'T23:30',function:1,pain:1,painMax:1,minutes:20,savedAt:''}));const s=G.compute({entries:e,today:G.iso(20800)});process.stdout.write(JSON.stringify(s))`;
  const outs = ['UTC', 'America/St_Johns', 'Pacific/Auckland'].map(TZ => execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ } }).toString());
  assert.equal(outs[0], outs[1]); assert.equal(outs[0], outs[2]);
});

test('future, malformed and ancient entries are ignored', () => {
  const s = run([daily(M), daily(day(M, 5)), daily(''), daily('0026-01-01'), { id: 'z', type: 'daily' }, null, wo(M, { exercises: [null, {}, { name: 'x', sets: [null] }] })], M);
  assert.equal(s.xp, 60);
});

// ---------- Streaks ----------
test('logging streak: freezes, reset, and today still open', () => {
  const on = (...i) => i.map(k => daily(day(M, k)));
  assert.deepEqual((({ cur, best, freezes }) => [cur, best, freezes])(run(on(0, 1, 2), day(M, 3)).streaks.log), [3, 3, 1]);
  assert.deepEqual((({ cur, freezes }) => [cur, freezes])(run(on(0, 1, 3), day(M, 3)).streaks.log), [3, 0], 'a freeze holds, it does not grow');
  assert.equal(run(on(0, 1, 4), day(M, 4)).streaks.log.cur, 1);
  const s = run([...on(0, 1, 6), flare(day(M, 2), day(M, 5))], day(M, 6)).streaks.log; assert.equal(s.cur, 3); assert.equal(s.freezes, 1, 'flares hold without a freeze');
});

test('tracker runs: a slip and an old blank both end the run; filling it in restores it', () => {
  const k = (...i) => [daily(M), ...i.map(n => trk(day(M, n), 'junk', 'kept'))], cur = (l, n) => run(l, day(M, n)).streaks.junk.cur;
  assert.equal(cur(k(0, 1, 2), 4), 3, 'today and the last two days are pending'); assert.equal(cur(k(0, 1, 2), 5), 3); assert.equal(cur(k(0, 1, 2), 6), 0);
  assert.equal(cur([...k(0, 1, 2, 4, 5, 6)], 6), 3); assert.equal(cur([...k(0, 1, 2, 3, 4, 5, 6)], 6), 7);
  assert.equal(cur([...k(0, 1, 2, 4, 5, 6), trk(day(M, 3), 'junk', 'slip')], 6), 3, 'leaving it blank is no better than saying so');
  const j = run([...k(0, 1), trk(day(M, 2), 'junk', 'slip')], day(M, 5)).streaks.junk; assert.deepEqual([j.kept30, j.slip30, j.blank30], [2, 1, 3]);
});

test('training week: met, protected and blocked', () => {
  const st = (l, n = 7) => run(l, day(M, n)).weekState(M).status;
  assert.equal(st([0, 1, 2, 3, 4].map(i => wo(day(M, i)))), 'met'); assert.equal(st([0, 1, 2, 3].map(i => wo(day(M, i)))), 'missed'); assert.equal(st([wo(M)], 3), 'open');
  assert.equal(st([flare(M, day(M, 3))]), 'protected');
  assert.equal(st([E('goals', M, { weeklySessions: '3' }), ...[0, 1, 2].map(i => wo(day(M, i)))]), 'met');
  assert.equal(st([ep(M), ...[0, 1, 2, 3, 4].map(i => daily(day(M, i))), ...[3, 4].map(i => wo(day(M, i)))]), 'met', 'three checked-in flare days plus two sessions');
});

// ---------- Quests ----------
test('quests start in release week and pay 10, 10 bonus, 40', () => {
  assert.equal(run([daily('2026-12-27')], '2026-12-27').quests.daily.length, 0);
  const s = run([daily(QM, { sleepHours: '7', mood: '1', energy: '1', stress: '1', anxiety: '1' }), wo(QM), ...MEALS.map(m => food(QM, m)), trk(QM, 'junk', 'slip'), trk(QM, 'alcohol', 'slip')], QM);
  assert.equal(dayXp(s, QM, 'quest:checkin'), 10); assert.equal(dayXp(s, QM, 'quest:move'), 10);
  const w = run([0, 1, 2, 3, 4].map(i => daily(day(QM, i))), day(QM, 4)); assert.equal(dayXp(w, day(QM, 4), 'quest:wcheckin'), 40);
  assert.ok(!Object.keys(run([daily('2026-12-20')], QM).xpByDay).some(d => d < '2026-12-28' && rules(run([daily('2026-12-20')], QM), d).some(r => r.startsWith('quest'))));
});

test('the third daily quest rotates and does not stick to a weekday', () => {
  const ids = Array.from({ length: 49 }, (_, i) => run([], day(QM, i)).quests.daily[2].id);
  assert.equal(new Set(ids.slice(3, 10)).size, 7, 'the rotation turns over on Thursdays'); assert.ok(new Set([0, 7, 14, 21].map(i => ids[i])).size > 1);
  assert.equal(new Set(Array.from({ length: 6 }, (_, i) => run([], day(QM, i * 7)).quests.weekly[2].id)).size, 6);
});

// ---------- Trophies ----------
test('49 bases, 185 tiers, plus the goal weight one', () => {
  const s = run([], M); assert.equal(G.BASES.length, 50); assert.equal(s.achievements.length, 186); assert.equal(new Set(s.achievements.map(a => a.id)).size, 186);
  assert.deepEqual(G.counts(s), { got: 0, total: 182 });
});

test('unlock dates are the first day the threshold is reached', () => {
  const s = run([0, 1, 2, 3, 4, 5].map(i => wo(day(M, i))), day(M, 9)), a = s.achievements.find(x => x.id === 'train-b');
  assert.equal(a.unlocked, day(M, 4)); assert.equal(s.achievements.find(x => x.id === 'train-s').unlocked, null);
});

test('flare trophies stay hidden until earned and are never suggested', () => {
  const s = run([daily(M)], M); assert.ok(s.achievements.filter(a => a.hidden).every(a => ['episode', 'recover', 'flaredone'].includes(a.base))); assert.equal(s.achievements.filter(a => a.hidden).length, 4);
  const f = run([flare(M, day(M, 1)), daily(M), daily(day(M, 1))], day(M, 1));
  assert.ok(f.achievements.find(a => a.id === 'flaredone-b').unlocked && f.achievements.find(a => a.id === 'recover-b').unlocked);
  assert.ok(!G.closest(f, 50).some(b => ['episode', 'recover', 'flaredone'].includes(b.base)));
});

test('comeback after a week away', () => {
  const s = run([0, 9, 10, 12].map(i => daily(day(M, i))), day(M, 12)); assert.equal(s.achievements.find(a => a.id === 'comeback-b').unlocked, day(M, 12));
  assert.equal(run([0, 7, 8, 9].map(i => daily(day(M, i))), day(M, 12)).achievements.find(a => a.id === 'comeback-b').unlocked, null);
});

test('carry and cardio are capped per day', () => {
  const c = { name: 'Suitcase carry', kind: 'carry', perSide: true, sets: Array(20).fill({ m: '30', kg: '99' }) }, s = run([wo(M, { minutes: '300', exercises: [c] })], M), v = b => s.achievements.find(a => a.base === b).value;
  assert.equal(v('carry'), 400); assert.equal(v('cardio'), 60);
});

test('goal weight: needs 2 kg to go, 28 days, and a steady pace', () => {
  const log = (from, g, wk) => [E('goals', M, { goal: '-500', goalKg: g }), ...Array.from({ length: wk * 7 }, (_, i) => E('weight', day(M, i), { kg: from + (g - from) * Math.min(1, i / (wk * 7 - 7)) }))];
  const got = (...a) => run(log(...a), day(M, a[2] * 7 - 1)).achievements.find(x => x.id === 'goalkg').unlocked;
  assert.ok(got(82, 80, 6)); assert.equal(got(81, 80, 6), null, 'too close to start'); assert.equal(got(82, 80, 4), null, 'too soon'); assert.equal(got(90, 80, 6), null, 'too fast');
});

// ---------- Speed ----------
test('5,000 entries in under 100 ms', () => {
  const r = rng(1); let log = []; for (let n = 0; log.length < 5000; n += 50) log = log.concat(randomLog(r, day('2027-06-01', -n - 50), 50));
  log = log.slice(0, 5000); run(log, '2027-06-01');
  const times = Array.from({ length: 7 }, () => { const t = performance.now(); run(log, '2027-06-01'); return performance.now() - t; }).sort((a, b) => a - b);
  assert.ok(times[3] < 100, `median ${times[3].toFixed(1)} ms`);
});

// ----- Progression trophies
const wt = (name, ...sets) => ({ name, kind: 'wt', perSide: false, sets: sets.map(([reps, kg]) => ({ reps: String(reps), kg: String(kg) })) });
const val = (s, b) => s.achievements.find(a => a.base === b).value;
const got = (s, b) => s.achievements.filter(a => a.base === b && a.unlocked).map(a => a.tier).join('');
test('lifts are measured from the first logged weight, in sets of 10 or more', () => {
  const at = (d, ...sets) => wo(day(M, d), { exercises: [wt('Lat pulldown', ...sets)] });
  const log = [at(0, [10, 40]), at(2, [9, 80]), at(4, [10, 42.5])];
  let s = run(log, END); assert.equal(val(s, 'latpull'), 6.25); assert.equal(got(s, 'latpull'), '');
  assert.deepEqual(s.lifts.latpull, { name: 'Lat pulldown', start: 40, best: 42.5, targets: [44, 50, 60, 70] });
  s = run([...log, at(7, [10, 44])], END); assert.equal(got(s, 'latpull'), 'b'); assert.equal(s.achievements.find(a => a.id === 'latpull-b').unlocked, day(M, 7));
  assert.equal(got(run([...log, at(7, [10, 70])], END), 'latpull'), 'bsgp');
});
test('each exercise name has its own starting weight', () => {
  const s = run([wo(M, { exercises: [wt('Dumbbell shoulder press (seated, back supported)', [10, 10])] }), wo(day(M, 2), { exercises: [wt('Shoulder press (machine)', [10, 40])] })], END);
  assert.equal(val(s, 'shoulder'), 0);
});
test('names are matched to the right trophy, old set format included', () => {
  for (const [name, b] of [['lat pull down', 'latpull'], ['Lat pull-down', 'latpull'], ['Machine bench', 'chest'], ['Dumbbell bench press', 'chest'], ['Machine knee extension', 'kneeext'], ['Leg extension (short range)', 'kneeext'], ['Seated cable row', 'row'], ['Shoulder press', 'shoulder']]) {
    const s = run([wo(M, { exercises: [{ name, sets: '3', reps: '10', kg: '20' }] }), wo(day(M, 2), { exercises: [wt(name, [10, 25])] })], END); assert.equal(val(s, b), 25, name);
  }
  const s = run([wo(M, { exercises: [wt('Terminal knee extension (band)', [10, 5]), wt('Hip thrust (bench)', [10, 5])] })], END); assert.deepEqual(s.lifts, {});
});
test('longest hold and longest session, side plank apart from front plank', () => {
  const h = (name, sec) => ({ name, kind: 'hold', perSide: false, sets: [{ reps: '5', sec: '10' }, { reps: '1', sec }] });
  const s = run([wo(M, { minutes: '40', exercises: [h('Side bridge (from knees)', '30'), h('Front plank', '45')] }), wo(day(M, 1), { activity: 'Treadmill (incline)', minutes: '60' }), wo(day(M, 2), { activity: '', activityOther: 'Walking', minutes: '20' })], END);
  assert.equal(got(s, 'sideplank'), 'bs'); assert.equal(got(s, 'plank'), 'bs'); assert.equal(got(s, 'elliplong'), 'bs'); assert.equal(got(s, 'walklong'), 'bsg'); assert.equal(val(s, 'walk'), 80); assert.equal(val(s, 'ellip'), 40);
});
test('pushing through a flare earns no progression, and heavier weights earn no XP', () => {
  const a = wo(M, { exercises: [wt('Lat pulldown', [10, 40])] }), b = kg => wo(day(M, 3), { when: day(M, 3) + 'T17:00', exercises: [wt('Lat pulldown', [10, kg])] });
  assert.equal(val(run([a, b(60), ep(day(M, 2))], END), 'latpull'), 0);
  assert.equal(val(run([a, { ...b(60), activity: 'Physio exercises' }, flare(day(M, 2), day(M, 4))], END), 'latpull'), 0);
  assert.equal(val(run([wo(day(M, 3), { activity: 'Walk', minutes: '90' }), flare(day(M, 2), day(M, 4))], END), 'walklong'), 0);
  assert.equal(run([a, b(40)], END).xp, run([a, b(80)], END).xp);
});
