// ---------- Game engine ----------
// Pure and deterministic: everything is recomputed from the log on each change, and nothing here is stored.
// No DOM, no storage, no clock. The caller passes `today`. Runs in the browser (window.Game) and in Node (module.exports).
//
// Safety rules that must survive any edit (tests/game.test.js checks them):
// - Symptom, mood and PHQ/GAD values never change XP. Only "was it filled in" counts.
// - A flare day with a check-in pays as much as the best training day, and workouts done against a flare pay nothing.
// - Logging a spasm never lowers the week's total when the affected days have a check-in.
// - Adding a workout never lowers the total.
(function (root) {
  'use strict';
  const Journey = typeof module !== 'undefined' && module.exports ? require('./journey.js') : root.Journey;

  const QUESTS_FROM = '2026-12-28'; // Monday of release week. Quests are never retroactive.
  const FULL = 85, CAPPED = 40, FULL_DAYS = 5, REST_MAX = 2;
  const Q_DAILY = 10, Q_BONUS = 10, Q_WEEKLY = 40;
  const KEYS = ['A', 'B', 'C', 'D', 'E'];
  const MAIN = ['Breakfast', 'Lunch', 'Dinner'];
  const TITLES = [[1, 'Warm-Up'], [3, 'On Your Feet'], [5, 'Regular'], [10, 'Braced'], [15, 'Hill Walker'], [20, 'Load Carrier'],
    [25, 'Neutral Spine'], [30, 'Hard to Tip'], [35, 'Seasoned'], [40, 'Ironclad'], [50, 'Legend']];
  const TIERS = ['b', 's', 'g', 'p'];
  const TIER_NAMES = { b: 'Bronze', s: 'Silver', g: 'Gold', p: 'Platinum' };
  const CATS = ['Logging', 'Joints', 'Workouts', 'Strength', 'Recovery', 'Meals', 'Weight', 'Mood', 'Trackers', 'Quests'];

  // Lifts are measured against your own first logged weight, so any machine works and nobody has to know a "good" number.
  const LIFT_TIERS = [10, 25, 50, 75], LIFT_REPS = 10;
  const LIFT_WHAT = `weight gained since you first logged it. Only sets of ${LIFT_REPS} reps or more count, so there is no reason to max out.`;
  // base, name, category, thresholds, unit, what it takes, options {hidden, run, max, lift, needs}
  const BASES = [
    ['logdays', 'On the Record', 'Logging', [3, 30, 100, 365], 'days', 'Days with anything logged.'],
    ['logstreak', 'Unbroken', 'Logging', [7, 21, 60, 180], 'days', 'Longest logging streak. Freezes and flares hold it.', { run: 1 }],
    ['allround', 'Full Spectrum', 'Logging', [3, 15, 50, 150], 'days', 'Days with a check-in, movement or rest, two main meals and both trackers.'],
    ['comeback', 'Back at It', 'Logging', [1, 2, 3], 'times', 'Return after a week or more away, then log 3 days within 7.'],
    ['checkin', 'Systems Check', 'Joints', [5, 25, 90, 300], 'days', 'Days with a check-in.'],
    ['joints', 'Squeaky Hinges', 'Joints', [10, 40, 120, 250], 'days', 'Days with four or more back and joint answers. Any answer counts.'],
    ['episode', 'Good Historian', 'Joints', [1], 'spasms', 'A spasm logged in full: side, trigger, severity and days to recover.', { hidden: 1 }],
    ['train', 'Showing Up', 'Workouts', [5, 25, 100, 250], 'days', 'Days of movement.'],
    ['planweek', 'Week on Plan', 'Workouts', [1, 4, 12, 40], 'weeks', 'Weeks where you met your training target, or a flare protected it.'],
    ['weekstreak', 'Creature of Habit', 'Workouts', [2, 6, 12, 26], 'weeks', 'Training weeks met in a row.', { run: 1 }],
    ['fullset', 'A to E', 'Workouts', [2, 6, 15, 30], 'weeks', 'Weeks with sessions A, B, C, D and E all done.'],
    ['big3', "McGill's Student", 'Workouts', [8, 35, 120, 300], 'days', 'Days with curl-up, side bridge and bird dog all done.'],
    ['cardio', 'Uphill Hours', 'Workouts', [300, 1500, 5000, 12000], 'min', 'Cardio minutes, up to 60 a day.'],
    ['carry', 'Pack Mule', 'Workouts', [500, 2500, 10000, 25000], 'm', 'Metres carried, up to 400 a day. Weight does not matter.'],
    ['walk', 'Long Haul', 'Workouts', [200, 1000, 3000, 8000], 'min', 'Total minutes walking or hiking, treadmill included, up to 90 a day.'],
    ['walklong', 'Going the Distance', 'Workouts', [30, 45, 60, 90], 'min', 'Longest single walk. Flare days do not count.', { max: 1 }],
    ['ellip', 'Smooth Operator', 'Workouts', [150, 750, 2000, 5000], 'min', 'Total minutes on the elliptical, up to 90 a day.'],
    ['elliplong', 'In the Groove', 'Workouts', [25, 35, 45, 60], 'min', 'Longest single elliptical session. Flare days do not count.', { max: 1 }],
    ['shoulder', 'Overhead Bin', 'Strength', LIFT_TIERS, '%', 'Shoulder press: ' + LIFT_WHAT, { lift: 1 }],
    ['latpull', 'Pull Rank', 'Strength', LIFT_TIERS, '%', 'Lat pulldown: ' + LIFT_WHAT, { lift: 1 }],
    ['chest', 'Bench Strength', 'Strength', LIFT_TIERS, '%', 'Bench or chest press: ' + LIFT_WHAT, { lift: 1 }],
    ['kneeext', 'Quad Damage', 'Strength', LIFT_TIERS, '%', 'Knee extension: ' + LIFT_WHAT, { lift: 1 }],
    ['row', 'Row Model', 'Strength', LIFT_TIERS, '%', 'Cable row: ' + LIFT_WHAT, { lift: 1 }],
    ['sideplank', 'Edge Case', 'Strength', [15, 30, 45, 60], 'sec', 'Longest single side plank or side bridge hold. Stop when your hips drop.', { max: 1 }],
    ['plank', 'Plank You Very Much', 'Strength', [20, 45, 60, 90], 'sec', 'Longest single front plank hold. Stop before your back sags.', { max: 1 }],
    ['stretch', 'Limber', 'Workouts', [5, 25, 75, 200], 'days', 'Days with three or more stretches, or a stretch session.'],
    ['nextam', 'Morning After', 'Recovery', [5, 25, 75, 200], 'workouts', 'Workouts with "back next morning" filled in. Any answer counts.'],
    ['recover', 'Smart Rest', 'Recovery', [1, 7], 'days', 'Recovery days taken during a flare.', { hidden: 1 }],
    ['flaredone', 'Full Reset', 'Recovery', [1], 'flares', 'Took flare mode for two days or more, then came back.', { hidden: 1 }],
    ['rest', 'Off Switch', 'Recovery', [2, 12, 40], 'days', 'Planned rest days, up to two a week.'],
    ['meals', 'Receipts', 'Meals', [4, 20, 75, 250], 'days', 'Days with at least two main meals logged.'],
    ['fullfood', 'Three Squares', 'Meals', [5, 25, 80, 200], 'days', 'Days with breakfast, lunch and dinner logged.'],
    ['protein', 'Protein Shift', 'Meals', [5, 25, 75, 200], 'days', 'Days at 90% of your protein target or more.', { needs: 'targets' }],
    ['fibre', 'Roughage', 'Meals', [3, 15, 50, 150], 'days', 'Days at 90% of your fibre target or more.', { needs: 'targets' }],
    ['range', 'Well Fuelled', 'Meals', [3, 15, 50, 150], 'days', 'Full food days where you ate enough. There is no upper limit.', { needs: 'targets' }],
    ['variety', 'Wide Palate', 'Meals', [20, 60, 120, 250], 'foods', 'Different foods logged.'],
    ['photo', 'Food Photographer', 'Meals', [1, 10, 40], 'days', 'Days with a photo estimate.'],
    ['weigh', 'Scale Model', 'Weight', [2, 8, 26, 52], 'weeks', 'Weeks with two or more weigh-ins.'],
    ['pace', 'Sane Pace', 'Weight', [1, 4, 12, 26], 'weeks', 'Weeks where your weight moved at a sensible pace for your goal.', { needs: 'weighins' }],
    ['mood', 'Weather Report', 'Mood', [8, 35, 110, 250], 'days', 'Days with mood, energy, stress and anxiety filled in.'],
    ['sleep', 'Lights Out Log', 'Mood', [14, 50, 140, 300], 'days', 'Days with sleep hours filled in.'],
    ['weekly', 'Two-Minute Check', 'Mood', [2, 8, 26, 52], 'weeks', 'Weeks with the four-question check done. Any score counts.'],
    ['clean', 'No Thanks', 'Trackers', [5, 25, 100, 250], 'days', 'Days without junk food, in total.'],
    ['cleanrun', 'Drive-Thru Drought', 'Trackers', [3, 7, 21, 60], 'days', 'Days in a row without junk food.', { run: 1 }],
    ['dry', 'Dry Days', 'Trackers', [5, 30, 100, 300], 'days', 'Days without alcohol, in total.'],
    ['dryrun', 'Dry Run', 'Trackers', [7, 14, 30, 100], 'days', 'Days in a row without alcohol.', { run: 1 }],
    ['honest', 'Straight Answer', 'Trackers', [9, 45, 130, 300], 'days', 'Days with both trackers recorded, whatever the answer.'],
    ['questday', 'Hat Trick', 'Quests', [3, 15, 50, 150], 'days', 'Days with all three daily quests done.'],
    ['questweek', 'Full Marks', 'Quests', [2, 6, 16, 36], 'weeks', 'Weeks with all three weekly quests done.'],
    ['goalkg', 'Where I Wanted to Be', 'Weight', [1], '', 'Reach your goal weight steadily, at least four weeks after setting it.', { tiers: ['g'], needs: 'goalKg' }],
  ].map(([base, name, cat, need, unit, what, o = {}]) => ({ base, name, cat, need, unit, what, tiers: o.tiers || TIERS.slice(0, need.length), hidden: !!o.hidden, run: !!o.run, max: !!(o.max || o.lift), lift: !!o.lift, needs: o.needs || '' }));

  // ----- Dates as whole day numbers since 1970-01-01. No Date objects in local time, so daylight saving cannot shift anything.
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const numCache = new Map();
  function dayNum(s) {
    let n = numCache.get(s);
    if (n === undefined) { n = DATE_RE.test(s || '') ? Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5) : NaN; if (numCache.size > 20000) numCache.clear(); numCache.set(s, n); }
    return n;
  }
  const isoCache = new Map();
  function iso(n) { let s = isoCache.get(n); if (!s) { s = new Date(n * 864e5).toISOString().slice(0, 10); if (isoCache.size > 20000) isoCache.clear(); isoCache.set(n, s); } return s; }
  const dow = n => (n + 3) % 7;           // Monday = 0
  const monday = n => n - dow(n);
  const weekNum = n => (monday(n) - 4) / 7; // weeks since Monday 1970-01-05
  // Local clock time in minutes. Compared only with other local clock times.
  function minutes(e, fallback) {
    const w = e.when || ''; const d = dayNum(w.slice(0, 10)); const n = isNaN(d) ? dayNum(e.date) : d;
    const h = +w.slice(11, 13), m = +w.slice(14, 16);
    return n * 1440 + (w.length >= 16 && !isNaN(h + m) ? h * 60 + m : fallback);
  }
  const EPOCH_MIN = dayNum('2000-01-01'); // a mistyped year must not create centuries of empty days

  const filled = v => v !== '' && v != null && !(Array.isArray(v) && !v.length);
  const num = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };
  const nth = (list, k) => (k >= 1 && list.length >= k ? list[k - 1] : null); // k-th date of a sorted list
  // Total order, so entry order in the log never matters.
  const newer = (a, b) => (a.savedAt || '') !== (b.savedAt || '') ? (a.savedAt || '') > (b.savedAt || '') : String(a.id) > String(b.id);
  const keep = (cur, e) => (!cur || newer(e, cur) ? e : cur);

  // ----- Exercises, new format {kind, sets:[{reps,kg|sec|m}]} and old format {sets:'3', reps, kg}
  const has = v => filled(v) && String(v).trim() !== '' && String(v).trim() !== '0';
  function doneSets(x) {
    if (Array.isArray(x.sets)) return x.sets.filter(t => t && (x.kind === 'carry' ? has(t.m) : has(t.reps) || (x.kind === 'hold' && has(t.sec)))).length;
    const n = parseInt(x.sets, 10); return n > 0 ? n : has(x.reps) ? 1 : 0;
  }
  const big3Of = name => /^mcgill curl-up/.test(name) ? 'curl' : /^side (bridge|plank)/.test(name) ? 'side' : /^bird dog/.test(name) ? 'bird' : '';
  const CARDIO_RE = /^(treadmill|elliptical|walk|hik|swim|bik|cycl)/i;
  const WALK_RE = /^(treadmill|walk|hik|indoor walk|outdoor walk)/i, ELLIP_RE = /^elliptical/i;
  const liftOf = name => /shoulder press|overhead press|military press/.test(name) ? 'shoulder' : /\blat[\s-]*pull[\s-]*down/.test(name) ? 'latpull'
    : /(chest|bench)[\s-]*press|machine bench|bench \(?machine/.test(name) ? 'chest' : /(knee|leg) extension/.test(name) && !/terminal|band/.test(name) ? 'kneeext'
    : /cable row|seated row/.test(name) ? 'row' : '';
  const plankOf = name => /^side (bridge|plank)/.test(name) ? 'sideplank' : /\bplank\b/.test(name) && !/walkout/.test(name) ? 'plank' : '';
  // Heaviest weight moved for enough reps, or the longest hold.
  function bestSet(x, hold, reps = LIFT_REPS) {
    const list = Array.isArray(x.sets) ? x.sets : [x];
    return list.reduce((b, t) => Math.max(b, !t ? 0 : hold ? num(t.sec) : num(t.reps) >= reps ? num(t.kg) : 0), 0);
  }
  const RECOVERY_ACT = ['Walk', 'Physio exercises'];
  const STRETCH_ACT = 'Stretching / mobility';

  function readWorkout(e, stretchSet) {
    const act = e.activity || '', other = e.activityOther || '', ps = e.planSession || '';
    let sets = 0, metres = 0, feet = false, weights = false; const b3 = {}, st = new Set(), lifts = [], holds = {};
    for (const x of e.exercises || []) {
      if (!x) continue; const n = doneSets(x); if (!n) continue; sets += n;
      const name = String(x.name || '').trim().toLowerCase(), b = big3Of(name);
      if (b) b3[b] = true;
      if (b === 'side' && /feet/.test(name)) feet = true;
      if (x.kind === 'carry' || (x.kind !== 'hold' && bestSet(x, false, 1) > 0)) weights = true;
      const lift = liftOf(name), pl = plankOf(name);
      if (lift && x.kind !== 'hold' && x.kind !== 'carry') { const kg = bestSet(x); if (kg > 0) lifts.push({ lift, name, label: String(x.name).trim(), kg }); }
      if (pl && x.kind === 'hold') holds[pl] = Math.max(holds[pl] || 0, bestSet(x, true));
      if (stretchSet.has(name)) st.add(name);
      if (x.kind === 'carry' && Array.isArray(x.sets)) metres += x.sets.reduce((s, t) => s + Math.max(0, num(t && t.m)), 0) * (x.perSide ? 2 : 1);
    }
    const min = num(e.minutes);
    return { e, ps, sets, metres, b3, min, lifts, holds, feet, weights, foot: WALK_RE.test(act || other) || ELLIP_RE.test(act || other), walk: WALK_RE.test(act || other) ? min : 0, ellip: ELLIP_RE.test(act || other) ? min : 0, moves: min >= 10 || sets >= 3,
      recovery: ps === 'F' || (ps !== 'S' && (act === STRETCH_ACT || RECOVERY_ACT.includes(act) || (!act && /^walk/i.test(other)))),
      stretch: st.size >= 3 || ((ps === 'S' || act === STRETCH_ACT) && (min > 0 || sets > 0)),
      cardio: CARDIO_RE.test(act || other) ? min : 0, blocked: false };
  }

  // ----- Levels
  const xpFor = L => 100 * (L - 1) + 37.5 * (L - 1) * (L - 2);
  const titleFor = L => TITLES.reduce((t, [n, name]) => (L >= n ? name : t), TITLES[0][1]);
  function levelFor(xp) {
    let n = 1; while (xpFor(n + 1) <= xp) n++;
    return { n, title: titleFor(n), into: xp - xpFor(n), need: xpFor(n + 1) - xpFor(n) };
  }

  // ----- One week of movement / recovery / rest XP.
  // Each day pays max(training, recovery, rest). The five best days pay in full, the others at most 40.
  // Each of A-E pays its +20 once a week. If one was repeated it goes where it helps most, so another workout can never cost XP.
  function payWeek(days) {
    const val = (d, plan) => Math.max(d.stack + (plan ? 20 : 0), d.rec, d.rest);
    const seen = {}; let repeat = false;
    days.forEach(d => d.keys.forEach(k => { if (seen[k]) repeat = true; seen[k] = true; }));
    const plan = new Array(days.length).fill('');
    if (!repeat) days.forEach((d, i) => { plan[i] = d.keys[0] || ''; });
    else {
      // state: which sessions are used (bitmask) and how many full-value days are used
      let states = new Map([['0,0', { score: 0, path: [] }]]);
      days.forEach((d, i) => {
        const next = new Map();
        for (const [id, s] of states) {
          const [mask, full] = id.split(',').map(Number);
          for (const k of ['', ...d.keys]) {
            const bit = k ? 1 << KEYS.indexOf(k) : 0; if (mask & bit) continue;
            for (const f of full < FULL_DAYS ? [1, 0] : [0]) {
              const v = val(d, k), score = s.score + (f ? v : Math.min(v, CAPPED)) * 1000 + (k ? 7 - i : 0); // earliest wins a tie
              const nid = (mask | bit) + ',' + (full + f), old = next.get(nid);
              if (!old || score > old.score) next.set(nid, { score, path: [...s.path, k] });
            }
          }
        }
        states = next;
      });
      let best = null; for (const s of states.values()) if (!best || s.score > best.score) best = s;
      best.path.forEach((k, i) => { plan[i] = k; });
    }
    const vals = days.map((d, i) => val(d, plan[i]));
    const order = vals.map((v, i) => i).sort((a, b) => vals[b] - vals[a] || a - b).slice(0, FULL_DAYS);
    return days.map((d, i) => {
      const v = vals[i], full = order.includes(i); let left = full ? v : Math.min(v, CAPPED);
      let lines;
      if (!v) lines = [];
      else if (d.rec === v) lines = [['recover', 'Recovery day', v]];
      else if (d.rest === v && d.rest > d.stack) lines = [['rest', 'Rest day', v]];
      else lines = d.lines.concat(plan[i] ? [['plan', `Session ${plan[i]}, first this week`, 20]] : []);
      return lines.map(([rule, label, xp]) => { const x = Math.min(xp, left); left -= x; return { rule, label, xp: x }; }).filter(l => l.xp > 0);
    });
  }

  function emptyDay(n) {
    return { n, date: iso(n), daily: null, weight: null, hd: null, workouts: [], episodes: [], meals: new Set(), kcal: 0, p: 0, fib: 0, est: false, foodN: 0, foods: new Set(), push: [],
      trk: { junk: null, alcohol: null, move: null }, flare: false, flareNo: 0 };
  }

  function compute(input) {
    const { entries = [], today, targetsFor, stretchNames = [], settings = {} } = input;
    const T = dayNum(today);
    const stretchSet = new Set([...stretchNames].map(s => String(s).trim().toLowerCase()));

    // ----- 1. Sort entries into days
    const byDay = new Map(), goals = new Map(), picks = new Map(), flares = [], foodFirst = new Map();
    let firstReal = Infinity, first = Infinity;
    const at = n => { let d = byDay.get(n); if (!d) byDay.set(n, d = emptyDay(n)); return d; };
    const seenIds = new Map();
    for (const e of entries) if (e && e.id != null) seenIds.set(e.id, keep(seenIds.get(e.id), e));
    for (const e of seenIds.values()) {
      const n = dayNum(e.date); if (isNaN(n) || n > T || n < EPOCH_MIN) continue;
      if (e.type === 'goals') { goals.set(n, keep(goals.get(n), e)); continue; }
      if (e.type === 'challenge') { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.month) && e.id === 'chal:' + e.month && [0, 1, 2].includes(e.level)) picks.set(e.month, e.level); continue; }
      const d = at(n);
      if (e.type !== 'tracker') firstReal = Math.min(firstReal, n);
      first = Math.min(first, n);
      switch (e.type) {
        case 'daily': d.daily = keep(d.daily, e); break;
        case 'workout': d.workouts.push(readWorkout(e, stretchSet)); break;
        case 'episode': d.episodes.push(e); break;
        case 'weight': d.weight = keep(d.weight, e); break;
        case 'healthday': d.hd = keep(d.hd, e); break;
        case 'tracker': if (e.key in d.trk) d.trk[e.key] = keep(d.trk[e.key], e); break;
        case 'flare': { const end = filled(e.end) ? Math.min(dayNum(e.end), T) : T; if (end >= n) flares.push({ from: n, to: end, at: minutes(e, 0), closed: filled(e.end) && dayNum(e.end) <= T }); break; }
        case 'food':
          if (e.foodId && !String(e.foodId).startsWith('est:')) d.foods.add(e.foodId);
          d.foodN++; if (MAIN.includes(e.meal)) d.meals.add(e.meal);
          d.kcal += num(e.kcal); d.p += num(e.p); d.fib += num(e.fib); if (e.est) d.est = true;
          if (e.foodId && !String(e.foodId).startsWith('est:')) foodFirst.set(e.foodId, Math.min(foodFirst.get(e.foodId) ?? Infinity, n));
          break;
      }
    }
    if (first === Infinity) first = T;
    const goalList = [...goals.entries()].sort((a, b) => a[0] - b[0]);
    const goalsOn = n => { let g = goalList.length ? goalList[0][1] : settings; for (const [d, e] of goalList) { if (d > n) break; g = e; } return g; };

    const d0 = monday(first), days = [];
    for (let n = d0; n <= Math.max(T, d0); n++) days.push(byDay.get(n) || emptyDay(n));
    const day = n => days[n - d0];

    // ----- 2. Flare days and blocked workouts
    const epTimes = [];
    for (const f of flares) for (let n = f.from; n <= f.to; n++) { const d = day(n); d.flare = true; d.flareNo = Math.max(d.flareNo, n - f.from + 1); }
    for (const d of days) for (const e of d.episodes) { epTimes.push(minutes(e, 720)); for (let k = 0; k <= 2; k++) if (d.n + k <= T) day(d.n + k).flare = true; }
    const blockedIds = {};
    for (const d of days) if (d.flare) for (const w of d.workouts) {
      if (w.recovery) continue; const t = minutes(w.e, 720);
      w.blocked = epTimes.some(x => x < t && t - x <= 2880) || flares.some(f => d.n >= f.from && d.n <= f.to && f.at < t);
      if (w.blocked) blockedIds[w.e.id] = true;
    }

    // ----- 3. Facts for each day
    const weights = []; // [n, kg], one per day
    for (const d of days) {
      const c = d.daily || {}, free = d.workouts.filter(w => !w.blocked), F = f => filled(c[f]);
      d.checkin = ['function', 'pain', 'painMax', 'tension', 'mood', 'sleepHours', 'amStiff'].filter(F).length >= 3;
      d.symptoms = ['amStiff', 'night', 'pain', 'painMax', 'tension', 'neck'].filter(F).length >= 4;
      d.moodSet = ['mood', 'energy', 'stress', 'anxiety'].every(F);
      d.sleep = F('sleepHours'); d.stiff = F('amStiff');
      d.phq = ['phq1', 'phq2', 'gad1', 'gad2'].every(F);
      d.free = free;
      d.move = free.some(w => w.moves) || (!d.flare && !!d.hd && num(d.hd.exerciseMin) >= 30);
      d.keys = KEYS.filter(k => free.some(w => w.moves && w.ps === k));
      d.b3 = { curl: free.some(w => w.b3.curl), side: free.some(w => w.b3.side), bird: free.some(w => w.b3.bird) };
      d.big3 = d.b3.curl && d.b3.side && d.b3.bird;
      d.stretch = free.some(w => w.stretch);
      d.nextam = d.workouts.filter(w => filled(w.e.backNext)).length;
      const trk = k => (d.n >= firstReal && d.trk[k] && d.trk[k].value) || '';
      d.junk = trk('junk'); d.alcohol = trk('alcohol'); d.restTap = trk('move') === 'rest';
      d.recovered = !d.flare ? 0 : d.checkin || d.episodes.length ? FULL : d.workouts.some(w => w.recovery) || d.restTap ? CAPPED : 0;
      d.logged = !!(d.daily || d.workouts.length || d.episodes.length || d.foodN || d.weight || d.junk || d.alcohol || d.restTap);
      const kg = num(d.weight && d.weight.kg) || num(d.hd && d.hd.weightKg);
      d.kg = kg; if (kg) weights.push([d.n, kg]);
      d.tg = d.foodN && targetsFor ? targetsFor(d.date) : null;
      const tg = d.tg || {};
      d.protein = !!tg.p && d.p >= 0.9 * tg.p; d.fibre = !!tg.fib && d.fib >= 0.9 * tg.fib;
      d.energy = d.meals.size === 3 && !!tg.kcal && d.kcal >= Math.max(0.85 * tg.kcal, goalsOn(d.n).sex === 'f' ? 1200 : 1500);
      d.xp = [];
    }

    // ----- 4. Weeks
    const weeks = [], hits = {}, runs = {}; // hits: base -> [n, amount][]; runs: base -> [n, value][]
    const hit = (b, n, v = 1) => { if (v) (hits[b] = hits[b] || []).push([n, v]); };
    const lifts = new Map(); // exercise name -> starting and best weight
    const reach = (b, n, v) => (runs[b] = runs[b] || []).push([n, v]);
    const add = (d, rule, label, xp) => d.xp.push({ rule, label, xp });
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    let prevMean = null, prevFast = false, weightNote = '';
    const lossByWeek = [];
    for (let m = d0; m <= T; m += 7) {
      const w = days.slice(m - d0, m - d0 + 7), done = m + 6 < T;
      const g = goalsOn(Math.min(m + 6, T));
      // base XP
      let rests = 0;
      w.forEach(d => {
        d.restPaid = d.restTap && !d.flare && !d.move && rests < REST_MAX; if (d.restPaid) rests++;
        d.lines = [];
        if (d.move) d.lines.push(['move', 'Movement', 40]);
        if (d.b3.curl) d.lines.push(['curl', 'Curl-up', 3]);
        if (d.b3.side) d.lines.push(['side', 'Side bridge', 3]);
        if (d.b3.bird) d.lines.push(['bird', 'Bird dog', 4]);
        if (d.stretch) d.lines.push(['stretch', 'Stretching', 10]);
        if (d.free.some(x => filled(x.e.backNext))) d.lines.push(['next', 'Next morning', 5]);
      });
      payWeek(w.map(d => ({ keys: d.keys, stack: d.lines.reduce((s, l) => s + l[2], 0), rec: d.recovered, rest: d.restPaid ? CAPPED : 0, lines: d.lines })))
        .forEach((lines, i) => { w[i].xp.push(...lines); w[i].base = lines.reduce((s, l) => s + l.xp, 0); });

      // Training target. A flare day with recovery earned counts as a day done; one without lowers the target instead.
      const flareDays = w.filter(d => d.flare), counted = w.filter(d => d.move || d.recovered).map(d => d.n);
      const sessions = Math.min(7, Math.max(1, Math.round(num(g.weeklySessions)) || 5));
      const target = Math.round(sessions * (7 - flareDays.filter(d => !d.recovered && !d.move).length) / 7);
      const isMet = target > 0 && counted.length >= target, prot = flareDays.length >= 4 || target === 0;
      const status = prot ? 'protected' : isMet ? 'met' : done ? 'missed' : 'open';
      const protAt = prot ? nth(flareDays.map(d => d.n), 4) ?? flareDays[flareDays.length - 1].n : null;
      const metAt = isMet ? nth(counted, target) : null;
      const W = { m, date: iso(m), target, done: counted.length, flareDays: flareDays.length, status };
      weeks.push(W);
      if (prot || isMet) hit('planweek', prot && isMet ? Math.min(protAt, metAt) : protAt ?? metAt);
      const keyDay = KEYS.map(k => w.find(d => d.keys.includes(k)));
      if (keyDay.every(Boolean)) hit('fullset', Math.max(...keyDay.map(d => d.n)));

      // Weight
      const wi = w.filter(d => d.kg);
      wi.slice(0, 3).forEach(d => add(d, 'weigh', 'Weigh-in', 10));
      if (wi.length >= 2) hit('weigh', wi[1].n);
      const mn = wi.length >= 2 ? mean(wi.map(d => d.kg)) : null;
      const pct = mn && prevMean ? (mn - prevMean) / prevMean * 100 : null, fast = pct != null && pct < -1.0001;
      lossByWeek.push({ m, fast });
      if (done) {
        if (pct != null) {
          let dir = num(g.goal); const gk = goalKgOf(g);
          if (gk && ((dir < 0 && mn <= gk) || (dir > 0 && mn >= gk))) dir = 0; // arrived: hold steady
          const [lo, hi] = dir < 0 ? [-1, 0.2] : dir > 0 ? [0.1, 0.5] : [-0.5, 0.5];
          if (pct >= lo - 1e-9 && pct <= hi + 1e-9) { const d = w[6]; add(d, 'trend', 'Weight on plan', 30); hit('pace', d.n); }
        }
        weightNote = fast ? 'Quicker than planned. Eat a little more this week.' + (prevFast ? ' If you did not intend this, get it checked.' : '') : '';
        prevFast = fast;
      }
      prevMean = mn;

      const pq = w.find(d => d.phq);
      if (pq) { add(pq, 'weekly', 'Weekly check', 25); hit('weekly', pq.n); }
      W.phq = pq ? pq.n : null; W.wi = wi.map(d => d.n); W.days = w; W.protAt = protAt; W.metAt = metAt; W.sessions = sessions;
    }

    // ----- 5. The rest of each day
    for (const d of days) {
      if (d.checkin) { add(d, 'checkin', 'Check-in', 20); hit('checkin', d.n); }
      if (d.symptoms) { add(d, 'symptoms', 'Back and joints', 10); hit('joints', d.n); }
      if (d.moodSet) { add(d, 'mood', 'Mood', 10); hit('mood', d.n); }
      if (d.sleep) { add(d, 'sleep', 'Sleep hours', 5); hit('sleep', d.n); }
      if (d.episodes.length) add(d, 'episode', 'Spasm logged', 15);
      const fu = d.episodes.filter(e => filled(e.recoveryDays)).length; if (fu) add(d, 'followup', 'Days to recover filled in', 5 * fu);
      if (d.meals.size) add(d, 'meals', 'Meals logged', [0, 5, 10, 20][d.meals.size]);
      if (d.protein) { add(d, 'protein', 'Protein target', 10); hit('protein', d.n); }
      if (d.fibre) { add(d, 'fibre', 'Fibre target', 10); hit('fibre', d.n); }
      if (d.energy) { add(d, 'energy', 'Ate enough', 10); hit('range', d.n); }
      for (const [k, name, good, base] of [['junk', 'Junk food', 'No junk food', 'clean'], ['alcohol', 'Alcohol', 'No alcohol', 'dry']]) {
        if (d[k]) add(d, k, `${name} recorded`, 10);
        if (d[k] === 'kept') { add(d, k + 'kept', good, 5); hit(base, d.n); }
      }
      if (d.logged) hit('logdays', d.n);
      if (d.move) hit('train', d.n);
      if (d.big3) hit('big3', d.n);
      if (d.stretch) hit('stretch', d.n);
      hit('cardio', d.n, Math.min(60, d.free.reduce((s, w) => s + w.cardio, 0)));
      hit('carry', d.n, Math.min(400, Math.round(d.free.reduce((s, w) => s + w.metres, 0))));
      hit('walk', d.n, Math.min(90, d.free.reduce((s, w) => s + w.walk, 0)));
      hit('ellip', d.n, Math.min(90, d.free.reduce((s, w) => s + w.ellip, 0)));
      // Personal bests. Nothing done as recovery in a flare counts, so a flare is never a reason to push.
      const push = d.push = d.free.filter(w => !(d.flare && w.recovery));
      for (const w of push) {
        reach('walklong', d.n, w.walk); reach('elliplong', d.n, w.ellip);
        for (const k in w.holds) reach(k, d.n, w.holds[k]);
      }
      const bestToday = new Map(); // best per exercise name today; the first day sets the starting weight
      for (const l of push.flatMap(w => w.lifts)) if (l.kg > (bestToday.get(l.name)?.kg || 0)) bestToday.set(l.name, l);
      for (const [name, l] of bestToday) {
        const o = lifts.get(name); if (!o) { lifts.set(name, { lift: l.lift, name: l.label, start: l.kg, best: l.kg, n: d.n }); continue; }
        if (l.kg > o.best) { o.best = l.kg; o.n = d.n; reach(l.lift, d.n, Math.round((l.kg / o.start - 1) * 1e8) / 1e6); }
      }
      hit('nextam', d.n, d.nextam);
      if (d.recovered) hit('recover', d.n);
      if (d.restPaid) hit('rest', d.n);
      if (d.meals.size >= 2) hit('meals', d.n);
      if (d.meals.size === 3) hit('fullfood', d.n);
      if (d.est) hit('photo', d.n);
      if (d.junk && d.alcohol) hit('honest', d.n);
      if (d.checkin && (d.move || d.recovered || d.restPaid) && d.meals.size >= 2 && d.junk && d.alcohol) hit('allround', d.n);
      for (const e of d.episodes) if (['side', 'trigger', 'severity', 'recoveryDays'].every(f => filled(e[f]))) hit('episode', d.n);
    }
    for (const n of foodFirst.values()) hit('variety', n);
    for (const f of flares) if (f.closed && f.to - f.from >= 1) hit('flaredone', f.to);

    // ----- 6. Streaks
    const log = { cur: 0, best: 0, freezes: 1 };
    { let total = 0, gap = 0, back = [];
      for (let n = first; n <= T; n++) {
        const d = day(n);
        if (d.logged) {
          log.cur++; total++; if (total % 7 === 0) log.freezes = Math.min(3, log.freezes + 1);
          if (gap >= 7 && total > 1) back = [n]; else if (back.length) { back.push(n); if (n - back[0] > 6) back = []; else if (back.length === 3) { hit('comeback', n); back = []; } }
          gap = 0;
        } else if (n < T) {
          gap++;
          if (!d.flare && log.cur) { if (log.freezes) { log.freezes--; d.frozen = true; } else log.cur = 0; }
        }
        log.best = Math.max(log.best, log.cur); reach('logstreak', n, log.cur);
      }
    }
    const week = { cur: 0, best: 0, freezes: 0 };
    { let met = 0;
      for (const w of weeks) {
        if (w.status === 'met') { week.cur++; met++; if (met % 4 === 0) week.freezes = Math.min(2, week.freezes + 1); }
        else if (w.status === 'missed' && week.cur) { if (week.freezes) { week.freezes--; w.frozen = true; } else week.cur = 0; }
        week.best = Math.max(week.best, week.cur); reach('weekstreak', w.metAt ?? w.m, week.cur);
      }
    }
    const tracker = (k, base) => {
      const r = { cur: 0, best: 0, kept30: 0, slip30: 0, blank30: 0, known30: 0 };
      for (let n = first; n <= T; n++) {
        const v = day(n)[k];
        if (v === 'kept') r.cur++; else if (v || n < T - 2) r.cur = 0; // a blank ends a run once it is older than two days
        r.best = Math.max(r.best, r.cur); reach(base, n, r.cur);
        if (n > T - 30) { if (v === 'kept') r.kept30++; else if (v) r.slip30++; else r.blank30++; }
      }
      r.known30 = r.kept30 + r.slip30; return r;
    };
    const streaks = { log, week, junk: tracker('junk', 'cleanrun'), alcohol: tracker('alcohol', 'dryrun') };

    // ----- 7. Quests
    const qFrom = dayNum(QUESTS_FROM);
    const dailyQuests = d => {
      const noTarget = f => { const t = d.tg || (targetsFor ? targetsFor(d.date) : null); return !(t && t[f]); };
      const two = d.meals.size >= 2, r = (d.n + Math.floor(d.n / 7)) % 7, m2 = [Math.min(2, d.meals.size), 2];
      const third = [
        () => ['meals3', 'Log all three main meals', d.meals.size === 3, [d.meals.size, 3]],
        () => ['trackers', 'Record both trackers', !!(d.junk && d.alcohol), [(d.junk ? 1 : 0) + (d.alcohol ? 1 : 0), 2]],
        () => d.flare ? ['stretch', 'Check in, or do the easy stretches', d.checkin || d.recovered === FULL || d.stretch] : ['stretch', 'Do three stretches', d.stretch],
        () => noTarget('p') ? ['meals2', 'Log two main meals', two, m2] : ['protein', 'Reach your protein target', d.protein],
        () => ['mood', 'Log mood, energy, stress and anxiety', d.moodSet],
        () => noTarget('fib') ? ['meals2', 'Log two main meals', two, m2] : ['fibre', 'Reach your fibre target', d.fibre],
        () => ['sleepstiff', 'Fill in sleep and morning stiffness', d.sleep && d.stiff],
      ][r]();
      return [['checkin', 'Check in', d.checkin], ['move', d.flare ? 'Recover, or move gently' : 'Move, or take a rest day', d.move || !!d.recovered || d.restTap], third]
        .map(([id, text, ok, prog]) => ({ id, text, done: !!ok, xp: Q_DAILY, ...(prog ? { value: prog[0], need: prog[1] } : {}) }));
    };
    const weeklyQuests = w => {
      const D = w.days, on = f => D.filter(f).map(d => d.n), P = w.protAt;
      const either = (a, b) => (a == null ? b : b == null ? a : Math.min(a, b));
      const count = (id, text, list, need, prot) => { const at = either(nth(list, need), prot ? P : null); return { id, text, at, value: Math.min(need, list.length), need }; };
      const nexts = D.flatMap(d => Array(d.nextam).fill(d.n));
      const weighAt = nth(w.wi, 2), r = ((weekNum(w.m) % 6) + 6) % 6;
      const third = [
        () => ({ id: 'wweigh', text: 'Two weigh-ins and the weekly check', at: weighAt != null && w.phq != null ? Math.max(weighAt, w.phq) : null, value: Math.min(2, w.wi.length) + (w.phq != null ? 1 : 0), need: 3 }),
        () => count('wfood', 'Two main meals logged on 5 days', on(d => d.meals.size >= 2), 5),
        () => count('wtrack', 'Both trackers on 6 days', on(d => d.junk && d.alcohol), 6),
        () => count('wnext', 'Next-morning back check for 3 workouts', nexts, 3, true),
        () => count('wbig3', 'Big 3 on 4 days. Recovery days count', on(d => d.big3 || d.recovered === FULL), 4, true),
        () => count('wstretch', 'Stretch on 4 days. Recovery days count', on(d => d.stretch || d.recovered === FULL), 4, true),
      ][r]();
      return [
        { id: 'wtrain', text: w.status === 'protected' ? 'Training week, protected by your flare' : 'Meet your training week', at: either(w.metAt, P), value: Math.min(w.done, w.target), need: w.target },
        count('wcheckin', 'Five check-ins', on(d => d.checkin), 5), third,
      ].map(q => ({ id: q.id, text: q.text, done: q.at != null, xp: Q_WEEKLY, value: q.at != null && w.status === 'protected' && q.value < q.need ? q.need : q.value, need: q.need, at: q.at }));
    };
    for (let n = Math.max(qFrom, d0); n <= T; n++) {
      const d = day(n), q = dailyQuests(d);
      q.forEach(x => { if (x.done) add(d, 'quest:' + x.id, `Quest: ${x.text}`, Q_DAILY); });
      if (q.every(x => x.done)) { add(d, 'quest:all', 'All three daily quests', Q_BONUS); hit('questday', n); }
      if (n === T) d.quests = q;
    }
    for (const w of weeks) if (w.m >= qFrom) {
      const q = weeklyQuests(w);
      q.forEach(x => { if (x.done) add(day(x.at), 'quest:' + x.id, `Weekly quest: ${x.text}`, Q_WEEKLY); });
      if (q.every(x => x.done)) hit('questweek', Math.max(...q.map(x => x.at)));
    }
    const curWeek = weeks[weeks.length - 1], live = T >= qFrom;
    const strip = q => { const { at, ...x } = q; return x; };
    const quests = { daily: live ? day(T).quests : [], weekly: live ? weeklyQuests(curWeek).map(strip) : [], bonus: Q_BONUS };

    // ----- 8. Goal weight
    function goalKgOf(g) { const kg = num(g && g.goalKg), cm = num(g && g.height); return kg > 0 && !(cm > 0 && kg / Math.pow(cm / 100, 2) < 18.5) ? kg : 0; }
    for (let i = 0; i < goalList.length && !hits.goalkg; i++) {
      const kg = goalKgOf(goalList[i][1]); if (!kg || (i && num(goalList[i - 1][1].goalKg) === kg)) continue;
      const set = goalList[i][0], before = weights.filter(x => x[0] <= set), ref = before.length ? before[before.length - 1] : weights[0];
      if (!ref || Math.abs(ref[1] - kg) < 2) continue;
      let until = T; for (let j = i + 1; j < goalList.length; j++) if (num(goalList[j][1].goalKg) !== kg) { until = goalList[j][0] - 1; break; }
      for (let n = set + 28; n <= until; n++) {
        const near = weights.filter(x => x[0] > n - 7 && x[0] <= n); if (near.length < 3 || Math.abs(mean(near.map(x => x[1])) - kg) > 0.5) continue;
        if (lossByWeek.some(l => l.fast && l.m <= n && l.m > n - 35)) continue;
        hit('goalkg', n); break;
      }
    }

    // ----- 9. Trophies
    const now = { logstreak: log.cur, weekstreak: week.cur, cleanrun: streaks.junk.cur, dryrun: streaks.alcohol.cur };
    const achievements = [];
    for (const B of BASES) {
      const at = B.need.map(() => null); let value = 0;
      const list = B.run || B.max ? runs[B.base] || [] : (hits[B.base] || []).sort((a, b) => a[0] - b[0]);
      for (const [n, v] of list) { value = B.run || B.max ? Math.max(value, v) : value + v; for (let i = 0; i < at.length; i++) if (at[i] == null && value >= B.need[i]) at[i] = n; }
      B.need.forEach((need, i) => achievements.push({ id: B.base === 'goalkg' ? 'goalkg' : `${B.base}-${B.tiers[i]}`, base: B.base, name: B.name, cat: B.cat, tier: B.tiers[i],
        need, value, cur: B.run ? now[B.base] : value, unlocked: at[i] == null ? null : iso(at[i]), hidden: B.hidden && at[i] == null }));
    }

    const journey = Journey.compute({ days, T, iso, dayNum, runs, picks, firstReal, hasTargets: !!(targetsFor && targetsFor(today)) });

    // ----- 10. Totals
    let xp = 0; const xpByDay = {};
    for (const d of days) if (d.xp.length) { xpByDay[d.date] = d.xp; for (const l of d.xp) xp += l.xp; }
    const weekXp = {}; for (const w of weeks) weekXp[w.date] = w.days.reduce((s, d) => s + d.xp.reduce((a, l) => a + l.xp, 0), 0);
    const weekOut = w => w && { date: w.date, target: w.target, done: w.done, flareDays: w.flareDays, status: w.status, xp: weekXp[w.date], checkins: w.days.filter(d => d.checkin).length, moves: w.days.filter(d => d.move).length };
    const get = s => { const n = dayNum(s); return n >= d0 && n <= T ? day(n) : null; };
    const goalNow = goalsOn(T);
    return {
      lifts: BASES.filter(B => B.lift).reduce((o, B) => { // the variant that is furthest along speaks for the lift
        const l = [...lifts.values()].filter(x => x.lift === B.base).sort((a, b) => b.best / b.start - a.best / a.start || b.n - a.n || (a.name < b.name ? -1 : 1))[0];
        if (l) o[B.base] = { name: l.name, start: l.start, best: l.best, targets: B.need.map(p => Math.ceil(l.start * (1 + p / 100) * 2 - 1e-9) / 2) }; return o; }, {}),
      today, xp, level: levelFor(xp), xpByDay, streaks, week: weekOut(curWeek), quests, achievements, journey, blocked: blockedIds, weightNote,
      first: first === Infinity || !byDay.size ? null : iso(first),
      hasTargets: !!(targetsFor && targetsFor(today)), hasGoalKg: !!goalKgOf(goalNow),
      weekState: s => { const n = dayNum(s); return isNaN(n) ? null : weekOut(weeks[(monday(n) - d0) / 7]) || null; },
      dayState: s => { const d = get(s); return !d ? { move: '', junk: '', alcohol: '', flare: false, rest: false, checkin: false, recovered: 0, logged: false }
        : { move: d.recovered ? 'recover' : d.move ? 'done' : d.restTap ? 'rest' : '', junk: d.junk, alcohol: d.alcohol, flare: d.flare, flareNo: d.flareNo, rest: d.restTap,
          checkin: d.checkin, recovered: d.recovered, logged: d.logged, trained: d.move, big3: d.big3, stretch: d.stretch }; },
    };
  }

  // What one save changed. Lines always add up to `xp`: when one credit replaces another (a workout on a rest day), only the gain is shown.
  function diff(before, after) {
    const tot = st => { const m = new Map(); for (const d in st.xpByDay) for (const l of st.xpByDay[d]) { const k = l.rule === 'plan' ? l.label : l.rule; const o = m.get(k) || { rule: l.rule, label: l.label, xp: 0 }; o.xp += l.xp; m.set(k, o); } return m; };
    const a = tot(before), b = tot(after), lines = []; let owed = 0;
    for (const [k, l] of b) { const x = l.xp - (a.get(k)?.xp || 0); if (x > 0) lines.push({ rule: l.rule, label: l.label, xp: x }); else owed -= x; }
    for (const [k, l] of a) if (!b.has(k)) owed += l.xp;
    for (const l of lines) { const x = Math.min(owed, l.xp); l.xp -= x; owed -= x; }
    const had = new Set(before.achievements.filter(x => x.unlocked).map(x => x.id));
    const qd = new Set([...before.quests.daily, ...before.quests.weekly].filter(q => q.done).map(q => q.id));
    return { xp: after.xp - before.xp, lines: lines.filter(l => l.xp > 0), unlocked: after.achievements.filter(x => x.unlocked && !had.has(x.id)),
      level: after.level.n > before.level.n ? { from: before.level.n, to: after.level.n } : null,
      quests: [...after.quests.daily, ...after.quests.weekly].filter(q => q.done && !qd.has(q.id)) };
  }

  // One row per base for the Trophies screen: best tier earned and progress to the next.
  function shelf(st) {
    return BASES.map(B => {
      const tiers = st.achievements.filter(a => a.base === B.base), got = tiers.filter(t => t.unlocked), next = tiers.find(t => !t.unlocked) || null;
      const value = next && B.run ? tiers[0].cur : tiers[0].value;
      return { ...B, tierList: tiers, best: got[got.length - 1] || null, next, value, bestRun: tiers[0].value, hidden: B.hidden && !got.length,
        pct: next ? Math.min(1, value / next.need) : 1, count: got.length };
    });
  }
  // Up to n nearest trophies. Flare and spasm ones are never suggested as a goal.
  const closest = (st, n = 3) => shelf(st).filter(b => b.next && b.value > 0 && !BASES.find(x => x.base === b.base).hidden).sort((a, b) => b.pct - a.pct || (a.base < b.base ? -1 : 1)).slice(0, n);
  function counts(st) {
    const v = st.achievements.filter(a => !BASES.find(x => x.base === a.base).hidden);
    return { got: v.filter(a => a.unlocked).length, total: v.length };
  }

  const Game = { compute, diff, shelf, closest, counts, xpFor, levelFor, titleFor, TITLES, BASES, CATS, TIER_NAMES, QUESTS_FROM, dayNum, iso };
  if (typeof module !== 'undefined' && module.exports) module.exports = Game;
  else root.Game = Game;
})(typeof window !== 'undefined' ? window : globalThis);
