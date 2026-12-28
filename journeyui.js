// ---------- Journey screens ----------
// The Journey half of the Trophies tab, and its two cards on Today. Rules live in journey.js.
// Uses globals from index.html: $, $$, esc, ic, medal, today, putEntry, show, gameBefore, gameAfter; and GameUI.open for the dialog.
window.JourneyUI = (() => {
  'use strict';
  const J = window.Journey, LV = J.LEVELS;
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const mName = m => MON[+m.slice(5) - 1];
  const dayText = d => `${+d.slice(8)} ${mName(d.slice(0, 7))}`;
  const fmt = n => (Math.round(n * 10) / 10).toLocaleString('en-CA');
  const unitOf = (n, u) => n === 1 ? u.replace(/s$/, '') : u;
  const bar = (p, cls = '') => `<div class="bar ${cls}"><div style="width:${Math.round(Math.max(0, Math.min(1, p)) * 100)}%"></div></div>`;
  const nextText = t => t.done ? 'Both routes finished' : `${fmt(t.next.left)} km to ${t.next.name}`;

  // ----- Map. Drawn from the stops themselves, stretched to fit, so it is a picture and not a chart.
  const LABELS = { ect: { 'Topsail Beach': 'b', 'Cape St. Francis': 'r', Flatrock: 'r', "St. John's": 'l', 'Cape Spear': 'r', 'Petty Harbour': 'l', 'Bay Bulls': 'r', 'La Manche': 'r', Ferryland: 'r', Cappahayden: 'r' },
    rail: { "St. John's": 'e', Clarenville: 'r', Gander: 'a', 'Deer Lake': 'a', 'Port aux Basques': 'r' } };
  function mapSvg(t) {
    const r = J.ROUTES.find(x => x.id === t.route), ect = r.id === 'ect', W = 340, H = ect ? 400 : 210;
    const box = ect ? [80, 235, 22, 380] : [24, 318, 34, 180], lats = r.stops.map(s => s.lat), lons = r.stops.map(s => s.lon);
    const sc = (v, a, b, p, q) => p + (v - a) / (b - a) * (q - p), [w, e] = [Math.min(...lons), Math.max(...lons)], [s0, n0] = [Math.min(...lats), Math.max(...lats)];
    const P = r.stops.map(s => ({ ...s, x: sc(s.lon, w, e, box[0], box[1]), y: sc(s.lat, n0, s0, box[2], box[3]) }));
    const pt = p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`, line = l => 'M' + l.map(pt).join('L');
    const walked = P.filter(p => p.km <= t.km), i = walked.length, a = P[i - 1], b = P[i], f = b ? (t.km - a.km) / (b.km - a.km) : 0;
    const me = b ? { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f } : a;
    const label = p => { const k = LABELS[r.id][p.name]; if (!k) return ''; const at = { l: [-9, 4, 'end'], r: [9, 4, 'start'], a: [0, -14, 'middle'], b: [0, 19, 'middle'], e: [6, -12, 'end'] }[k];
      return `<text x="${(p.x + at[0]).toFixed(1)}" y="${(p.y + at[1]).toFixed(1)}" text-anchor="${at[2]}">${esc(p.name)}</text>`; };
    return `<svg class="trailmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t.name)}: ${fmt(t.km)} of ${t.of} km, ${esc(nextText(t))}">
      ${ect ? `<path class="land" d="M0 60L${line(P).slice(1)}L${P[P.length - 1].x.toFixed(1)} ${H}L0 ${H}z"/>` : ''}
      <path class="way" d="${line(P)}"/><path class="walked" d="${line([...walked, me])}"/>
      ${P.map(p => `<circle class="${p.km <= t.km ? 'got' : ''}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4"/>`).join('')}${P.map(label).join('')}
      <circle class="me-halo" cx="${me.x.toFixed(1)}" cy="${me.y.toFixed(1)}" r="11"/><circle class="me" cx="${me.x.toFixed(1)}" cy="${me.y.toFixed(1)}" r="6.5"/></svg>`;
  }
  function trailHtml(t) {
    const r = J.ROUTES.find(x => x.id === t.route), when = new Map(t.stamps.filter(s => s.route === r.id).map(s => [s.stop, s.date]));
    return `<section class="card"><div class="cardhead"><h2>${esc(t.name)}</h2><span class="hint">${fmt(t.km)} of ${t.of} km</span></div>
      <p class="jlead">${t.done ? 'You finished both routes.' : `<b>${esc(nextText(t))}.</b> Last stop: ${esc(t.here)}.`}</p>${mapSvg(t)}
      <details data-keep="stops"><summary data-k="stops">Stops, ${when.size} of ${r.stops.length - 1} stamped</summary><ol class="stops">${r.stops.map(s => `<li class="${s.km <= t.km ? 'got' : ''}"><i>${s.km <= t.km ? ic('tick', 'sm') : ''}</i><span>${esc(s.name)}</span><span class="hint">${when.has(s.name) ? dayText(when.get(s.name)) : s.km ? `${s.km} km` : 'Start'}</span></li>`).join('')}</ol></details>
      <div class="hint">Walking and elliptical distance moves you along. With no distance logged, it counts 5 km an hour. ${r.id === 'ect' ? "After Cappahayden comes the T'Railway, 883 km across the island." : ''}</div></section>`;
  }

  // ----- Monthly challenge
  let changing = '';
  const pickHtml = c => `<div class="levels">${LV.map((l, i) => `<button type="button" class="ghost ${c.level === i ? 'on' : ''}" aria-pressed="${c.level === i}" data-k="pick-${c.month}-${i}" data-pick="${c.month}" data-level="${i}">${l}<small>${c.targets[i]} ${c.unit}</small></button>`).join('')}</div>`;
  function challengeCard(c, coming) {
    const T = c.level == null ? 0 : c.targets[c.level], pick = c.level == null || changing === c.month;
    const badge = c.earned ? `<p class="jlead"><b>Badge earned ${dayText(c.earned)}.</b></p>` : '';
    return `<section class="card"><div class="cardhead"><h2>${esc(c.name)}</h2><span class="hint">${coming ? `Starts 1 ${mName(c.month)}` : c.daysLeft ? `${c.daysLeft} ${unitOf(c.daysLeft, 'days')} left` : 'Last day'}</span></div>
      <p class="jlead">${esc(c.what)}.</p>${badge}
      ${pick ? `${pickHtml(c)}<div class="hint">Pick a level to go for the ${mName(c.month)} ${c.month.slice(0, 4)} badge.</div>`
        : `<div class="jrow"><b>${LV[c.level]}</b><span>${coming ? `${T} ${c.unit}` : `${fmt(c.value)} of ${T} ${c.unit}`}</span></div>${coming ? '' : bar(c.value / T, 'gold')}${c.earned ? '' : `<button type="button" class="link" data-k="change-${c.month}" data-change="${c.month}">Change level</button>`}`}
      ${c.eased && !coming ? '<div class="hint">Your flare days lowered the targets.</div>' : ''}</section>`;
  }
  const pastHtml = past => past.length ? `<section class="card"><h2>Monthly badges</h2><div class="months">${past.map(c => `<div class="${c.earned ? '' : 'locked'}">${medal('planweek', ['b', 's', 'g'][c.level], c.earned ? '' : 'locked')}<b>${esc(c.name)}</b><span class="hint">${c.month.slice(0, 4)}, ${LV[c.level].toLowerCase()}</span></div>`).join('')}</div></section>` : '';

  // ----- Comeback
  function comebackCard(c) {
    const n = c.steps.filter(s => s.done).length;
    return `<section class="card comeback"><div class="cardhead"><h2>Comeback</h2><span class="hint">${n} of ${c.steps.length}</span></div>
      <p class="jlead">${c.done ? 'Back to full sessions, at your own pace.' : 'Your flare is over. Take these when you are ready. There is no deadline.'}</p>
      <ol class="stops">${c.steps.map(s => `<li class="${s.done ? 'got' : ''}"><i>${s.done ? ic('tick', 'sm') : ''}</i><span>${esc(s.text)}</span><span class="hint">${s.done ? dayText(s.done) : ''}</span></li>`).join('')}</ol></section>`;
  }

  // ----- You vs last month
  function raceHtml(r, title) {
    const parts = [`Ahead on ${r.ahead} of ${r.rows.length}`]; if (r.level) parts.push(`level on ${r.level}`);
    return `<section class="card"><h2>${title}</h2><p class="jlead"><b>${parts.join(', ')}.</b> ${r.days >= 28 ? '' : `First ${r.days === 1 ? 'day' : `${r.days} days`} of each month.`}</p>
      ${r.rows.map(x => { const top = Math.max(x.now, x.then, 1); return `<div class="race"><b>${x.name}${x.unit === 'min' ? ', minutes' : ''}</b>
        <span>${mName(r.month).slice(0, 3)}</span>${bar(x.now / top, 'gold')}<span class="num">${fmt(x.now)}</span><span>${mName(r.prev).slice(0, 3)}</span>${bar(x.then / top, 'then')}<span class="num">${fmt(x.then)}</span></div>`; }).join('')}
      ${r.late ? `<div class="hint">Your log started on ${dayText(r.late)}, so ${mName(r.prev)} is a partial month.</div>` : ''}${r.flareDays ? `<div class="hint">${r.flareDays} flare ${unitOf(r.flareDays, 'days')} in ${mName(r.month)}. Recovery counts as movement, and fewer minutes is the right call.</div>` : ''}</section>`;
  }
  const versusHtml = v => v.last ? raceHtml(v.last, `How ${mName(v.last.month)} finished`) : v.now ? raceHtml(v.now, 'You vs last month') : '<section class="card"><h2>You vs last month</h2><div class="hint">Starts next month, once there is a month to race against.</div></section>';

  // ----- Skill paths
  const nextStep = p => p.steps.find(s => !s.done);
  const skillsHtml = list => `<section class="card"><h2>Skill paths</h2>${list.map(p => { const s = nextStep(p);
    return `<button type="button" class="skill" data-k="skill-${p.id}" data-skill="${p.id}"><span class="jrow"><b>${p.name}</b><span>${p.count} of ${p.steps.length}</span></span>
      <span class="nodes" aria-hidden="true">${p.steps.map((x, i) => `<i class="${x.done ? 'got' : x === s ? 'now' : ''}">${x.done ? ic('tick', 'sm') : i + 1}</i>`).join('')}</span>
      <span class="hint">${s ? `Next: ${esc(s.text)}${s.value ? `, ${s.value} so far` : ''}` : 'Path complete'}</span></button>`; }).join('')}</section>`;
  function skillDetail(id) {
    const p = GameUI.state().journey.skills.find(x => x.id === id), s = nextStep(p);
    GameUI.open('', `<h3 id="game-dlg">${p.name} path</h3><ol class="stops">${p.steps.map(x => `<li class="${x.done ? 'got' : ''}"><i>${x.done ? ic('tick', 'sm') : ''}</i><span>${esc(x.text)}</span><span class="hint">${x.done ? dayText(x.done) : x === s ? `${x.value} of ${x.need}` : 'Locked'}</span></li>`).join('')}</ol>
      <div class="hint">${{ core: 'Stop a hold when your form goes. Knees or shorter holds are fine.', cardio: 'Sessions on flare days do not count here, so there is nothing to push for.', upper: 'Lifts are cable row, lat pulldown, bench or chest press and shoulder press, in sets of 10 or more.', mobility: 'A stretch day has three or more stretches, or a stretch session.' }[id]}</div><button type="button" class="primary" data-close>Close</button>`);
  }

  // ----- Page and Today
  const openBack = c => c && !c.done;
  function html(st) {
    const j = st.journey, c = j.challenge;
    return (j.comeback ? comebackCard(j.comeback) : '') + trailHtml(j.trail) + (c.now ? challengeCard(c.now) : '') + (c.next ? challengeCard(c.next, true) : '') + versusHtml(j.versus) + skillsHtml(j.skills) + pastHtml(c.past);
  }
  function todayHtml(st) {
    const j = st.journey, t = j.trail, c = j.challenge.now && !j.challenge.now.earned ? j.challenge.now : j.challenge.next && j.challenge.next.level == null ? j.challenge.next : j.challenge.now;
    const row = (icon, k, title, sub, p) => `<button type="button" class="jline" data-k="j-${k}" data-journey><svg class="ic" aria-hidden="true"><use href="#${icon}"/></svg><span><b>${title}</b><span class="hint">${sub}</span>${p == null ? '' : bar(p, 'gold')}</span>${ic('next', 'sm')}</button>`;
    const from = J.ROUTES.find(r => r.id === t.route).stops.find(s => s.name === t.here), leg = t.next ? (t.km - from.km) / (t.km - from.km + t.next.left) : null;
    return (openBack(j.comeback) && j.comeback.since <= 21 ? comebackCard(j.comeback) : '')
      + `<section class="card"><h2>Journey</h2>${row('g-walk', 'trail', esc(nextText(t)), `${esc(t.name)}, ${fmt(t.km)} of ${t.of} km`, leg)}
      ${c ? c.level == null ? row('i-trophy', 'chal', `Pick your ${mName(c.month)} challenge`, esc(c.name)) : row('i-trophy', 'chal', esc(c.name), c.earned ? 'Badge earned' : `${LV[c.level]}, ${fmt(c.value)} of ${c.targets[c.level]} ${c.unit}`, c.value / c.targets[c.level]) : ''}</section>`;
  }
  function bind(el, redraw) {
    $$('[data-pick]', el).forEach(b => b.onclick = () => {
      const before = gameBefore(), m = b.dataset.pick; changing = '';
      putEntry({ id: 'chal:' + m, type: 'challenge', date: today(), month: m, level: +b.dataset.level }); gameAfter(before);
    });
    $$('[data-change]', el).forEach(b => b.onclick = () => { changing = b.dataset.change; redraw(); });
    $$('[data-skill]', el).forEach(b => b.onclick = () => skillDetail(b.dataset.skill));
  }
  return { html, todayHtml, bind, nextText };
})();
