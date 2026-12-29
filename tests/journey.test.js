// Run with: node --test tests/*.test.js
// Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js'), J = require('../journey.js');
const day = (d, n) => G.iso(G.dayNum(d) + n);
let seq = 0;
const E = (type, date, o = {}) => ({ id: 'j' + ++seq, type, date, savedAt: date + 'T12:00:00Z', ...o });
const daily = d => E('daily', d, { function: '7', pain: '2', painMax: '3' });
const wo = (d, o = {}) => E('workout', d, { when: d + 'T17:00', activity: 'Treadmill (incline)', minutes: '30', exercises: [], ...o });
const trk = (d, key, value) => E('tracker', d, { key, value });
const flare = (d, end) => E('flare', d, { when: d + 'T00:00', end });
const pick = (m, level, d) => ({ ...E('challenge', d, { month: m, level }), id: 'chal:' + m });
const hold = (name, sec = '10') => ({ name, kind: 'hold', sets: [{ reps: '3', sec }] });
const B3 = [hold('McGill curl-up'), hold('Side bridge (from knees)'), hold('Bird dog')];
const wt = (name, kg) => ({ name, kind: 'wt', sets: [{ reps: '10', kg: String(kg) }] });
const TG = () => ({ kcal: 2400, p: 130, fib: 34 });
const run = (entries, today, o = {}) => G.compute({ entries, today, targetsFor: TG, stretchNames: ['s1', 's2', 's3'], ...o });
const jr = (...a) => run(...a).journey;
const M = '2027-01-01';

test('empty log', () => { const j = jr([], M); assert.equal(j.trail.km, 0); assert.equal(j.trail.next.name, 'Portugal Cove'); assert.equal(j.comeback, null); assert.equal(j.versus.now, null); assert.deepEqual(j.awards, []); });

test('routes run in order and end at their published lengths', () => {
  for (const r of J.ROUTES) r.stops.forEach((s, i) => assert.ok(!i || s.km > r.stops[i - 1].km, s.name));
  assert.deepEqual(J.ROUTES.map(r => r.km), [336, 883]);
});

test('trail: logged km first, else 5 km an hour; other activities and typing slips are held back', () => {
  const km = o => jr([wo(M, o)], M).trail.km;
  assert.equal(km({ km: '3.2' }), 3.2); assert.equal(km({}), 2.5); assert.equal(km({ activity: 'Elliptical', minutes: '60' }), 5);
  assert.equal(km({ activity: 'Swimming', km: '2' }), 0); assert.equal(km({ km: '3200' }), 6); assert.equal(km({ minutes: '', km: '900' }), 15); assert.equal(km({ km: '-4', minutes: '0' }), 0);
  assert.equal(jr([wo(M, { km: '3' }), wo(M, { km: '3.1', source: 'health' })], M).trail.km, 3.1, 'the same walk from Health is not added twice');
});

test('trail: stamps, then on to the second route', () => {
  let log = Array.from({ length: 23 }, (_, i) => wo(day(M, i), { minutes: '180', km: '15' })), j = jr(log, day(M, 30));
  assert.equal(j.trail.route, 'rail'); assert.equal(j.trail.km, 9); assert.deepEqual(j.trail.finished, ['ect']); assert.equal(j.trail.stamps.length, 28);
  assert.equal(j.trail.stamps[0].date, day(M, 1)); assert.equal(new Set(j.awards.map(a => a.id)).size, j.awards.length);
  log = Array.from({ length: 90 }, (_, i) => wo(day(M, i), { minutes: '180', km: '15' })); j = jr(log, day(M, 90));
  assert.ok(j.trail.done); assert.equal(j.trail.km, 883); assert.equal(j.trail.next, null);
});

test('flare: blocked workouts move nothing, a recovery walk moves 2 km at most', () => {
  const f = flare(M, day(M, 3));
  assert.equal(jr([f, wo(day(M, 1), { km: '5', minutes: '60' })], day(M, 5)).trail.km, 0);
  assert.equal(jr([f, wo(day(M, 1), { km: '5', minutes: '60', activity: 'Walk' })], day(M, 5)).trail.km, 2);
});

test('challenge: level, target, earned day, and the next month opens a week ahead', () => {
  const dry = n => Array.from({ length: n }, (_, i) => trk(day(M, i), 'alcohol', 'kept'));
  let c = jr([daily(M), ...dry(16)], day(M, 20)).challenge; assert.equal(c.now.name, 'Dry January'); assert.equal(c.now.level, null); assert.equal(c.now.earned, null); assert.equal(c.next, null);
  let j = jr([daily(M), ...dry(16), pick('2027-01', 0, M)], day(M, 20)); assert.equal(j.challenge.now.earned, day(M, 14)); assert.equal(j.awards.find(a => a.id === 'chal-2027-01').tier, 'b');
  assert.equal(jr([daily(M), ...dry(16), pick('2027-01', 1, M)], day(M, 20)).challenge.now.earned, null);
  j = jr([daily('2026-12-28'), pick('2027-01', 1, '2026-12-28')], '2026-12-28'); assert.equal(j.challenge.now, null); assert.equal(j.challenge.next.level, 1); assert.equal(j.challenge.next.value, 0);
  j = jr([daily(M), ...dry(28), pick('2027-01', 2, M)], '2027-02-10'); assert.equal(j.challenge.past.length, 1); assert.ok(j.challenge.past[0].earned);
});
test('a challenge pick is not a logged day and a broken one is ignored', () => {
  const p = pick('2027-01', 1, M), s = run([p], M); assert.equal(s.xp, 0); assert.equal(s.streaks.log.cur, 0); assert.equal(s.first, null);
  for (const bad of [{ month: '<img>' }, { level: 7 }, { level: '1' }, { month: '2027-13' }]) assert.equal(jr([{ ...p, ...bad }], M).challenge.now.level, null);
});
test('challenge: a flare lowers a movement target', () => {
  const at = '2027-02-20', a = jr([daily('2027-02-01')], at).challenge.now, b = jr([daily('2027-02-01'), flare('2027-02-03', '2027-02-09')], at).challenge.now;
  assert.deepEqual(a.targets, [200, 350, 500]); assert.deepEqual(b.targets, [150, 263, 375]); assert.ok(b.eased);
});
test('every month has a challenge that computes, with or without food targets', () => {
  for (let i = 1; i <= 12; i++) for (const t of [TG, () => null]) { const c = jr([daily('2027-01-01')], `2027-${String(i).padStart(2, '0')}-15`, { targetsFor: t }).challenge.now; assert.ok(c.name && c.what && c.targets.length === 3 && c.value >= 0); }
});

test('comeback: steps, the full session waits a day, and a new flare starts it over', () => {
  const f = flare(M, day(M, 2)), full = d => wo(d, { planSession: 'A', exercises: B3 });
  assert.equal(jr([f], day(M, 2)).comeback, null, 'not during the flare'); assert.equal(jr([flare(M, M)], day(M, 2)).comeback, null, 'one recovery day is not a flare');
  let j = jr([f, daily(day(M, 3)), full(day(M, 3))], day(M, 3)); assert.deepEqual(j.comeback.steps.map(s => !!s.done), [true, true, true, false]);
  j = jr([f, daily(day(M, 3)), full(day(M, 3)), full(day(M, 5))], day(M, 6)); assert.equal(j.comeback.done, day(M, 5)); assert.equal(j.comebacks, 1);
  j = jr([f, daily(day(M, 3)), flare(day(M, 4), day(M, 6))], day(M, 9)); assert.ok(j.comeback.steps.every(s => !s.done)); assert.equal(j.comebacks, 0);
  assert.equal(jr([f], day(M, 300)).comeback.done, null, 'no deadline');
});

test('you vs last month compares the same number of days', () => {
  const log = [...[0, 1, 2, 20].map(i => wo(day('2027-01-01', i))), ...[0, 1].map(i => wo(day('2027-02-01', i)))], v = jr(log, '2027-02-05').versus;
  assert.deepEqual(v.now.rows.find(r => r.id === 'move'), { id: 'move', name: 'Movement days', unit: 'days', now: 2, then: 3 }); assert.equal(v.last, null);
  assert.equal(jr(log, '2027-02-02').versus.last, null, 'nothing before January'); assert.equal(jr(log, '2027-03-02').versus.last.rows[0].then, 4);
  assert.equal(jr([wo('2027-02-10')], '2027-03-31').versus.now.rows[0].then, 1, 'a shorter month is compared whole');
});

test('skill steps open in order', () => {
  const b = Array.from({ length: 15 }, (_, i) => wo(day(M, i), { exercises: [...B3, hold('Front plank', '20')] })), core = l => jr(l, day(M, 60)).skills.find(s => s.id === 'core');
  let s = core(b); assert.equal(s.count, 2); assert.ok(!s.steps[2].locked && s.steps[3].locked); assert.equal(s.steps[1].done, day(M, 14));
  s = core([...b, ...[20, 21, 22, 23, 24].map(i => wo(day(M, i), { exercises: [hold('Side bridge (from feet)')] }))]); assert.equal(s.count, 4); assert.equal(s.steps[3].done, day(M, 24), 'an early plank counts from the day the step opens');
  const up = jr([0, 2, 4, 6, 8].map((d, i) => wo(day(M, d), { exercises: [wt('Lat pulldown', 40 + i), wt('Seated cable row', 40), wt('Chest press (machine)', 30)] })), day(M, 20)).skills.find(x => x.id === 'upper'); assert.equal(up.count, 4);
});

test('nothing in Journey pays XP', () => {
  const log = [daily(M), wo(M, { exercises: B3 })], a = run(log, day(M, 3)), b = run([...log, pick('2027-01', 0, M)], day(M, 3)); assert.equal(a.xp, b.xp);
  assert.equal(run([wo(M, { km: '2' })], M).xp, run([wo(M, { km: '6' })], M).xp);
});
