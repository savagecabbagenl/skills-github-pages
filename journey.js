// ---------- Journey: trail map, monthly challenge, comeback quest, you vs last month, skill paths ----------
// Pure, like game.js, which calls Journey.compute with the day facts it has already worked out. Nothing here is stored except
// the level picked for a month: an entry {type:'challenge', id:'chal:YYYY-MM', month, level}.
//
// Rules that must survive any edit (tests/journey.test.js checks them):
// - Nothing here pays XP.
// - Workouts done against a flare count for nothing, and a flare day adds at most a short walk to the trail.
// - A flare lowers a movement challenge's target and never ends or fails anything.
(function (root) {
  'use strict';

  // [stop, km from the start, latitude, longitude]. Trail lengths plus road links, from offtracktravel.ca/east-coast-trail, with the
  // last stop set to the trail association's 336 km. Cape Spear is estimated. Positions are only for drawing the map.
  const COAST = [['Topsail Beach', 0, 47.54, -52.93], ['Portugal Cove', 17, 47.627, -52.857], ['Bauline', 33, 47.722, -52.833], ['Cape St. Francis', 51, 47.808, -52.787],
    ['Pouch Cove', 59, 47.767, -52.76], ['Flatrock', 76, 47.705, -52.71], ['Torbay', 87, 47.665, -52.735], ['Outer Cove', 92, 47.652, -52.69], ['Logy Bay', 98, 47.63, -52.672],
    ['Quidi Vidi', 111, 47.582, -52.675], ["St. John's", 114, 47.563, -52.705], ['Blackhead', 130, 47.533, -52.65], ['Cape Spear', 134, 47.523, -52.62], ['Maddox Cove', 145, 47.475, -52.695],
    ['Petty Harbour', 148, 47.463, -52.705], ['Bay Bulls', 178, 47.315, -52.81], ['Witless Bay', 190, 47.28, -52.83], ['Mobile', 202, 47.248, -52.845], ['Tors Cove', 208, 47.213, -52.845],
    ['La Manche', 216, 47.172, -52.875], ['Brigus South', 227, 47.112, -52.883], ['Admirals Cove', 234, 47.1, -52.91], ['Cape Broyle', 241, 47.095, -52.95], ['Calvert', 260, 47.05, -52.915],
    ['Ferryland', 271, 47.025, -52.885], ['Aquaforte', 277, 47.007, -52.96], ['Port Kirwan', 301, 46.97, -52.92], ['Renews', 320, 46.925, -52.935], ['Cappahayden', 336, 46.86, -52.945]];
  // Kilometres from St. John's, from trailway.ca/kilometre-guide.
  const RAIL = [["St. John's", 0, 47.56, -52.71], ['Holyrood', 49, 47.39, -53.13], ['Whitbourne', 88, 47.42, -53.53], ["Arnold's Cove", 160, 47.76, -53.99], ['Clarenville', 212, 48.16, -53.97],
    ['Port Blandford', 244, 48.35, -54.17], ['Terra Nova', 267, 48.5, -54.22], ['Gambo', 308, 48.78, -54.21], ['Gander', 350, 48.95, -54.61], ['Glenwood', 373, 48.99, -54.88], ['Norris Arm', 411, 49.08, -55.26],
    ["Bishop's Falls", 433, 49.02, -55.47], ['Grand Falls-Windsor', 447, 48.93, -55.66], ['Badger', 477, 48.98, -56.03], ['Millertown Junction', 502, 48.99, -56.35], ['Gaff Topsails', 539, 49.12, -56.65], ['Howley', 578, 49.17, -57.11],
    ['Deer Lake', 605, 49.17, -57.43], ['Corner Brook', 648, 48.95, -57.95], ['Gallants', 705, 48.7, -58.23], ['Stephenville Crossing', 733, 48.51, -58.43], ["Robinson's", 778, 48.26, -58.8], ['South Branch', 831, 47.92, -59.03], ["Doyle's", 846, 47.83, -59.2],
    ['Cape Ray', 873, 47.63, -59.28], ['Port aux Basques', 883, 47.57, -59.14]];
  const ROUTES = [{ id: 'ect', name: 'East Coast Trail', stops: COAST }, { id: 'rail', name: "The T'Railway", stops: RAIL }]
    .map(r => ({ ...r, km: r.stops[r.stops.length - 1][1], stops: r.stops.map(([name, km, lat, lon]) => ({ name, km, lat, lon })) }));
  const PACE = 5, DAY_KM = 15, FLARE_KM = 2, MAX_KMH = 12; // 5 km/h stands in when no distance was logged

  const LEVELS = ['Easy', 'Medium', 'Hard'], FIRST_MONTH = '2027-01';
  const cardio = d => Math.min(60, d.free.reduce((s, w) => s + w.cardio, 0));
  const meals2 = d => d.meals.size >= 2;
  // name, what counts, unit, [easy, medium, hard], value for one day, options {scale: a flare lowers the target, alt: used when there are no food targets}
  const PROTEIN = ['Protein April', 'Days at 90% of your protein target', 'days', [10, 15, 22], d => d.protein];
  const MONTHS = [
    ['Dry January', 'Days without alcohol', 'days', [15, 22, 28], d => d.alcohol === 'kept'],
    ['Heart Month', 'Cardio minutes, up to 60 a day', 'min', [200, 350, 500], cardio, 1],
    ['Big 3 March', 'Days with curl-up, side bridge and bird dog', 'days', [8, 14, 20], d => d.big3, 1],
    PROTEIN,
    ['Supple May', 'Days with three or more stretches', 'days', [8, 14, 20], d => d.stretch, 1],
    ['Junk-Free June', 'Days without junk food', 'days', [12, 18, 25], d => d.junk === 'kept'],
    ['Trail July', 'Kilometres on the trail map', 'km', [20, 35, 50], d => d.trailKm, 1],
    ['August Harvest', 'Different foods logged', 'foods', [25, 40, 60], null],
    ['Check-In September', 'Days with a check-in', 'days', [15, 20, 26], d => d.checkin],
    ['Sober October', 'Days without alcohol', 'days', [15, 22, 28], d => d.alcohol === 'kept'],
    ['Strong November', 'Days with weights or carries', 'days', [5, 8, 12], d => d.push.some(w => w.weights), 1],
    ['Moving December', 'Days of movement or flare recovery', 'days', [12, 16, 20], d => d.move || d.recovered, 1],
  ];
  const MEALS_ALT = ['Fuelled April', 'Days with two or more main meals logged', 'days', [12, 18, 25], meals2];

  // Skill paths. Each step opens once the one before it is done; anything already logged counts.
  const days = (need, f) => c => ({ need, unit: 'days', list: c.days.filter(f).map(d => d.n) });
  const hold = (k, sec, need) => days(need, d => d.push.some(w => (w.holds[k] || 0) >= sec));
  const cardioOf = (min, need) => c => ({ need, unit: 'sessions', list: c.days.flatMap(d => d.push.filter(w => w.cardio >= min).map(() => d.n)) });
  const UPPER = ['shoulder', 'latpull', 'chest', 'row'];
  const liftsOn = d => new Set(d.push.flatMap(w => w.lifts.map(l => l.lift)).filter(l => UPPER.includes(l)));
  const gained = (pct, need) => c => ({ need, unit: 'lifts', list: UPPER.map(b => (c.runs[b] || []).filter(x => x[1] >= pct).map(x => x[0])).filter(l => l.length).map(l => Math.min(...l)).sort((a, b) => a - b) });
  const stretchWeeks = need => c => { const by = new Map(), out = []; for (const d of c.days) if (d.stretch) { const w = Math.floor((d.n + 3) / 7), k = (by.get(w) || 0) + 1; by.set(w, k); if (k === 4) out.push(d.n); } return { need, unit: 'weeks', list: out }; };
  const SKILLS = [
    { id: 'core', name: 'Core', glyph: 'big3', steps: [['Big 3 on 5 days', days(5, d => d.big3)], ['Big 3 on 15 days', days(15, d => d.big3)], ['Side bridge from the feet on 5 days', days(5, d => d.push.some(w => w.feet))],
      ['Front plank for 20 seconds on 5 days', hold('plank', 20, 5)], ['Side plank for 20 seconds on 5 days', hold('sideplank', 20, 5)], ['Front plank for 45 seconds on 3 days', hold('plank', 45, 3)]] },
    { id: 'cardio', name: 'Cardio', glyph: 'cardio', steps: [['3 sessions of 20 minutes', cardioOf(20, 3)], ['6 sessions of 25 minutes', cardioOf(25, 6)], ['8 sessions of 30 minutes', cardioOf(30, 8)],
      ['5 sessions of 40 minutes', cardioOf(40, 5)], ['8 sessions of 45 minutes', cardioOf(45, 8)], ['3 sessions of an hour', cardioOf(60, 3)]] },
    { id: 'upper', name: 'Upper body', glyph: 'latpull', steps: [['Cable row on 4 days', days(4, d => liftsOn(d).has('row'))], ['A pull and a press on the same day, 4 times', days(4, d => { const l = liftsOn(d); return (l.has('row') || l.has('latpull')) && (l.has('chest') || l.has('shoulder')); })],
      ['Three of the four lifts in a day, 5 times', days(5, d => liftsOn(d).size >= 3)], ['One lift 10% above its starting weight', gained(10, 1)], ['Two lifts 10% above', gained(10, 2)], ['Two lifts 25% above', gained(25, 2)]] },
    { id: 'mobility', name: 'Mobility', glyph: 'stretch', steps: [['Stretch on 3 days', days(3, d => d.stretch)], ['Stretch on 10 days', days(10, d => d.stretch)], ['Stretch on 4 days in one week', stretchWeeks(1)],
      ['Stretch on 30 days', days(30, d => d.stretch)], ['4 stretch days a week, for 4 weeks', stretchWeeks(4)], ['Stretch on 75 days', days(75, d => d.stretch)]] },
  ];
  const STEP_TIER = ['b', 'b', 's', 's', 'g', 'p'];

  const num = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : 0; };
  // Hand-logged and Health copies of the same outing are not added together: the longer total wins.
  function trailKm(d) {
    let own = 0, health = 0;
    for (const w of d.free) if (w.foot) { const km = num(w.e.km) ? Math.min(num(w.e.km), w.min ? w.min / 60 * MAX_KMH : DAY_KM) : w.min / 60 * PACE; if (w.e.source === 'health') health += km; else own += km; }
    return Math.round(Math.min(d.flare ? FLARE_KM : DAY_KM, Math.max(own, health)) * 100) / 100;
  }

  function compute({ days: all, T, iso, dayNum, runs, picks, hasTargets, firstReal }) {
    const awards = [], round = x => Math.round(x * 10) / 10;
    const award = (id, n, kind, name, text, glyph, tier) => awards.push({ id, unlocked: iso(n), kind, name, text, base: glyph, tier, extra: true });
    for (const d of all) d.trailKm = trailKm(d);

    // ----- Trail. Past walks count, so the map starts where the log says you are.
    let ri = 0, at = 0; const stamps = [];
    for (const d of all) {
      if (!d.trailKm || ri >= ROUTES.length) continue;
      let from = at; at += d.trailKm;
      while (ri < ROUTES.length) {
        const r = ROUTES[ri];
        for (const s of r.stops) if (s.km > from + 1e-9 && s.km <= at + 1e-9) {
          const last = s.km === r.km; stamps.push({ route: r.id, stop: s.name, date: iso(d.n) });
          award(`stamp-${r.id}-${s.km}`, d.n, last ? 'Trail finished' : 'Trail stamp', last ? r.name : s.name, last ? `All ${r.km} km, ending in ${s.name}.` : `${s.km} km along the ${r.id === 'ect' ? r.name : "T'Railway"}.`, 'walklong', last ? 'p' : 's');
        }
        if (at < r.km - 1e-9) break;
        at -= r.km; from = 0; ri++;
      }
    }
    const done = ri >= ROUTES.length, route = ROUTES[Math.min(ri, ROUTES.length - 1)], km = done ? route.km : round(at);
    const next = done ? null : route.stops.find(s => s.km > at + 1e-9), here = route.stops.filter(s => s.km <= (done ? route.km : at) + 1e-9).pop();
    const total = round(all.reduce((s, d) => s + d.trailKm, 0));
    const trail = { route: route.id, name: route.name, km, of: route.km, total, done, here: here.name, next: next ? { name: next.name, left: Math.max(0.1, round(next.km - at)) } : null, stamps, finished: ROUTES.slice(0, ri).map(r => r.id) };

    // ----- Months
    const today = iso(T), mKey = today.slice(0, 7);
    const shift = (m, k) => { const i = +m.slice(0, 4) * 12 + +m.slice(5) - 1 + k; return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`; };
    const start = m => dayNum(m + '-01'), len = m => start(shift(m, 1)) - start(m);
    const between = (a, b) => all.length ? all.slice(Math.max(0, a - all[0].n), Math.max(0, b - all[0].n + 1)) : [];

    function month(m) {
      const i = +m.slice(5) - 1, def = MONTHS[i] === PROTEIN && !hasTargets ? MEALS_ALT : MONTHS[i], [name, what, unit, need, value, scale] = def;
      const span = between(start(m), Math.min(T, start(m) + len(m) - 1)), flareDays = span.filter(d => d.flare).length;
      const targets = need.map(x => scale ? Math.max(1, Math.round(x * (len(m) - flareDays) / len(m))) : x);
      const pick = picks.get(m), level = pick ?? null, seen = new Set(); let v = 0, on = null;
      for (const d of span) {
        if (value) v += +value(d) || 0; else for (const f of d.foods) { if (!seen.has(f)) { seen.add(f); v++; } }
        if (level != null && on == null && v >= targets[level] - 1e-9) on = d.n;
      }
      return { month: m, name, what, unit, targets, level, value: unit === 'km' ? round(v) : v, earned: on == null ? null : iso(on), eased: !!scale && flareDays > 0, daysLeft: Math.max(0, start(m) + len(m) - 1 - T) };
    }
    for (const m of [...picks.keys()].sort()) if (m <= mKey) { const c = month(m); if (c.earned) award(`chal-${m}`, dayNum(c.earned), 'Monthly badge', `${c.name} ${m.slice(0, 4)}`, `${LEVELS[c.level]}: ${c.targets[c.level]} ${c.unit}.`, 'planweek', ['b', 's', 'g'][c.level]); }
    const left = len(mKey) - +today.slice(8), upcoming = shift(mKey, 1);
    const challenge = {
      now: mKey >= FIRST_MONTH ? month(mKey) : null, next: left < 7 && upcoming >= FIRST_MONTH ? month(upcoming) : null,
      past: [...picks.keys()].filter(m => m < mKey).sort().reverse().map(month),
    };

    // ----- Comeback: only after a flare of two days or more, and it waits as long as it needs to
    const spans = []; for (const d of all) if (d.flare) { const l = spans[spans.length - 1]; if (l && l.to === d.n - 1) l.to = d.n; else spans.push({ from: d.n, to: d.n }); }
    let comeback = null, comebacks = 0;
    spans.forEach((s, i) => {
      comeback = null; if (s.to === s.from || s.to >= T) return;
      const win = between(s.to + 1, i + 1 < spans.length ? spans[i + 1].from - 1 : T), first = f => { const d = win.find(f); return d ? d.n : null; };
      const steps = [['checkin', 'Check in', first(d => d.checkin)], ['walk', 'Take a short walk or an easy elliptical', first(d => d.free.some(w => w.foot && (w.min >= 5 || num(w.e.km))))], ['big3', 'Do a gentle Big 3', first(d => d.big3)]];
      const ready = steps.every(x => x[2] != null) ? Math.max(...steps.map(x => x[2])) : null;
      steps.push(['full', 'First full session, on a later day', ready == null ? null : first(d => d.n > ready && (d.keys.length > 0 || d.free.some(w => w.min >= 20 && w.sets >= 3)))]);
      const end = steps[3][2];
      if (end != null) { comebacks++; award(`back-${iso(s.from)}`, end, 'Comeback', 'Paced it', 'Back to full sessions, one step at a time.', 'flaredone', 'g'); }
      comeback = { ended: iso(s.to), since: T - s.to, done: end == null ? null : iso(end), steps: steps.map(([id, text, n]) => ({ id, text, done: n == null ? null : iso(n) })) };
    });

    // ----- You vs last month, over the same number of days
    const METRICS = [['move', 'Movement days', 'days', d => d.move || d.recovered], ['cardio', 'Cardio', 'min', cardio],
      hasTargets ? ['protein', 'Protein days', 'days', d => d.protein] : ['meals', 'Days with two main meals', 'days', meals2], ['dry', 'Alcohol-free days', 'days', d => d.alcohol === 'kept']];
    function race(m, upto) {
      const p = shift(m, -1); if (!isFinite(firstReal) || firstReal > start(p) + len(p) - 1) return null;
      const a = between(start(m), start(m) + upto - 1), b = between(start(p), start(p) + Math.min(upto, len(p)) - 1), sum = (l, f) => l.reduce((s, d) => s + (+f(d) || 0), 0);
      const rows = METRICS.map(([id, name, unit, f]) => ({ id, name, unit, now: sum(a, f), then: sum(b, f) }));
      return { month: m, prev: p, days: upto, rows, ahead: rows.filter(r => r.now > r.then).length, level: rows.filter(r => r.now === r.then).length, flareDays: a.filter(d => d.flare).length, late: firstReal > start(p) ? iso(firstReal) : null };
    }
    const dom = +today.slice(8), versus = { now: race(mKey, dom), last: dom <= 3 ? race(shift(mKey, -1), len(shift(mKey, -1))) : null };

    // ----- Skill paths
    const ctx = { days: all, runs };
    const skills = SKILLS.map(p => {
      let open = -Infinity;
      const steps = p.steps.map(([text, f], i) => {
        const { need, unit, list } = f(ctx), hit = list.length >= need ? list[need - 1] : null;
        const n = hit == null || open == null ? null : Math.max(hit, open), locked = open == null;
        if (n != null) award(`skill-${p.id}-${i + 1}`, n, `${p.name} path`, `Step ${i + 1} of ${p.steps.length}`, `${text}.`, p.glyph, STEP_TIER[i]);
        open = n; return { text, need, unit, value: Math.min(need, list.length), done: n == null ? null : iso(n), locked };
      });
      return { id: p.id, name: p.name, glyph: p.glyph, steps, count: steps.filter(s => s.done).length };
    });

    return { trail, challenge, comeback, comebacks, versus, skills, awards };
  }

  const Journey = { compute, ROUTES, MONTHS, LEVELS, SKILLS, FIRST_MONTH };
  if (typeof module !== 'undefined' && module.exports) module.exports = Journey;
  else root.Journey = Journey;
})(typeof window !== 'undefined' ? window : globalThis);
