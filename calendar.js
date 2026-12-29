// ---------- Trackers and month calendar ----------
// Draws the calendar (Progress > Calendar), the day sheet, and the tracker rows on Today.
// What a day counts as, runs and weekly targets all come from the game engine through GameUI.state().
// This file only shows them and saves `tracker` entries (id trk:<date>:<key>). A blank day is never called missed.
(function (root) {
  'use strict';
  const TR = {
    move: { name: 'Movement', icon: 'train' },
    junk: { name: 'Junk food', icon: 'burger', kept: 'Kept it' },
    alcohol: { name: 'Alcohol', icon: 'glass', kept: 'None' },
  };
  const KEYS = ['move', 'junk', 'alcohol'];
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // state: [css class, glyph icon, words, class of the mark in the All view]
  const LOOK = {
    done: ['s-done', 'tick', 'done', 'd'], recover: ['s-recover', 'R', 'flare day, recovery counts', 'v'], rest: ['s-rest', 'dash', 'rest day', 'r'],
    kept: ['s-done', 'tick', 'kept', 'd'], slip: ['s-slip', 'dot', 'had some', 's'], '': ['', '', 'not recorded', 'o'],
  };
  let tracker = 'move', month = '', sheetDate = '', lastFocus = null, oldOverflow = '';

  // ----- Dates, as local YYYY-MM-DD strings
  const noon = d => new Date(d + 'T12:00');
  const weekday = d => (noon(d).getDay() + 6) % 7; // Monday = 0
  const monday = d => addDays(d, -weekday(d));
  const longDay = d => `${DAYS[weekday(d)]} ${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;
  const shortDay = d => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;
  const shiftMonth = (m, n) => { const x = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1, 12); return isoDay(x).slice(0, 7); };

  // ----- State
  const game = () => typeof GameUI !== 'undefined' && GameUI.state ? GameUI.state() : null;
  const recorded = (date, key) => entries.find(e => e.type === 'tracker' && e.date === date && e.key === key)?.value || '';
  // Junk food and alcohol read the entry itself, so a back-filled day shows even where the engine gives no credit for it.
  function stateOf(st, date, key) {
    if (key !== 'move') return recorded(date, key);
    const m = st && date <= today() ? st.dayState(date).move : '';
    return m || (recorded(date, 'move') === 'rest' ? 'rest' : '');
  }
  const words = (key, s) => key === 'alcohol' && s === 'kept' ? 'none' : LOOK[s][2];
  const glyph = s => { const g = LOOK[s][1]; return !g ? '' : g === 'R' ? '<span class="r">R</span>' : ic(g); };
  const workoutsOn = d => entries.filter(e => e.type === 'workout' && e.date === d);
  const workoutName = w => w.planSession ? `session ${w.planSession}` : w.activityOther || w.activity || 'workout';
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  function save(date, key, value) {
    if (date > today()) return;
    const before = gameBefore(), slip = value === 'slip';
    putEntry({ id: `trk:${date}:${key}`, type: 'tracker', date, key, value });
    savedToast(slip ? 'Recorded.' : value ? 'Saved' : 'Cleared');
    if (value) gameAfter(before, slip); // after a slip nothing more is said
  }
  const log = date => { closeSheet(); show('workout', { date }); };

  // Keep keyboard and screen-reader focus on the same control across a redraw.
  function redraw(el, fn) {
    const a = document.activeElement, id = a && el.contains(a) ? a.dataset.k : null;
    fn();
    if (id) el.querySelector(`[data-k="${id}"]`)?.focus({ preventScroll: true });
  }

  // ----- Tracker rows, shared by Today and the day sheet
  function beads(st, date, key) {
    const mon = monday(date), t = today(), said = [];
    const html = DAYS.map((name, i) => {
      const d = addDays(mon, i), s = d <= t ? stateOf(st, d, key) : '';
      if (d <= t) said.push(`${name} ${s ? words(key, s) : d === t ? 'open' : 'not recorded'}`);
      return `<i class="bead ${LOOK[s][0]} ${d === t && !s ? 's-today' : ''}">${s === 'recover' ? 'R' : glyph(s)}</i>`;
    }).join('');
    return `<span class="beads" role="img" aria-label="This week: ${said.join(', ')}">${html}</span>`;
  }
  function rowHtml(st, date, key, inSheet) {
    const t = TR[key], s = stateOf(st, date, key), rec = recorded(date, key);
    const btn = (cls, value, label, icon) => `<button type="button" class="${cls} ${rec === value ? 'on' : ''}" aria-pressed="${rec === value}" data-k="${key}-${value}" data-set="${value}">${rec === value ? ic(icon, 'sm') : ''}${label}</button>`;
    let body;
    if (key !== 'move') body = `<div class="trk-b" role="group" aria-label="${t.name}">${btn('kept', 'kept', t.kept, 'tick')}${btn('slip', 'slip', 'Had some', 'dot')}</div>`;
    else {
      const ws = workoutsOn(date), ds = st ? st.dayState(date) : {}, flare = !!ds.flare, day = date === today() ? 'today' : 'this day';
      if (s === 'done') body = `<div class="trk-auto">Done${date === today() ? ' today' : ''}${ws.length ? `, from ${esc(ws.map(workoutName).join(' and '))}` : ', from Health'}</div>`;
      else if (s === 'recover' && ds.recovered >= 85) body = `<div class="trk-auto">Flare day. Recovery counts in full ${day}.</div>`;
      else if (flare) body = `<div class="trk-auto">${s === 'recover' ? 'Flare day. Recovery is counted. A check-in makes it count in full.' : 'Flare day. A check-in counts in full as recovery.'}</div><div class="trk-b">${btn('rest', 'rest', 'Rest day', 'dash')}<button type="button" data-k="move-check" data-check>Check in</button></div>`;
      else body = `${ws.length ? '<div class="trk-auto">Logged, but too short to count as a movement day.</div>' : ''}<div class="trk-b">${btn('rest', 'rest', 'Rest day', 'dash')}<button type="button" data-k="move-log" data-log>Log a workout</button></div>`;
    }
    const right = inSheet ? (rec && s !== 'done' ? `<button type="button" class="link" data-k="${key}-clear" data-set="" aria-label="Clear ${t.name.toLowerCase()}">Clear</button>` : '') : beads(st, date, key);
    return `<div class="trk" data-key="${key}"><div class="trk-h" ${inSheet ? 'style="min-height:var(--tap)"' : ''}>${ic(t.icon)}<b>${t.name}</b>${right}</div>${body}</div>`;
  }
  function bindRows(el, date) {
    el.querySelectorAll('.trk').forEach(r => {
      const key = r.dataset.key;
      // Tapping the chosen answer again clears it.
      r.querySelectorAll('[data-set]').forEach(b => b.onclick = () => save(date, key, b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.set));
      r.querySelectorAll('[data-log]').forEach(b => b.onclick = () => log(date));
      r.querySelectorAll('[data-check]').forEach(b => b.onclick = () => { closeSheet(); show('daily', { date }); });
    });
  }
  function trackerRow(el, date) {
    if (!el) return;
    const st = game();
    redraw(el, () => { el.innerHTML = ['junk', 'alcohol', 'move'].map(k => rowHtml(st, date, k, false)).join(''); bindRows(el, date); });
  }

  // ----- Today
  function renderToday() {
    const el = document.getElementById('today-trackers'); if (!el) return;
    const t = today(), y = addDays(t, -1), first = logStart();
    const open = first && first <= y ? ['junk', 'alcohol'].filter(k => !recorded(y, k)) : [];
    redraw(el, () => {
      el.innerHTML = `<section class="card"><h2>Trackers</h2><div id="trk-rows"></div>
        ${open.length ? `<div class="trk" style="margin-top:12px;padding-top:4px"><div class="trk-h"><span class="trk-auto" style="flex:1;margin:0">Yesterday: ${open.map(k => TR[k].name.toLowerCase()).join(' and ')} still open</span><button type="button" class="link" data-k="yesterday">Fill in</button></div></div>` : ''}</section>`;
      const rows = el.querySelector('#trk-rows'), st = game();
      rows.innerHTML = ['junk', 'alcohol', 'move'].map(k => rowHtml(st, t, k, false)).join(''); bindRows(rows, t);
      const b = el.querySelector('[data-k=yesterday]'); if (b) b.onclick = () => openDay(y);
    });
  }
  const logStart = () => entries.reduce((m, e) => e.type !== 'tracker' && e.type !== 'goals' && e.type !== 'challenge' && e.date && (!m || e.date < m) ? e.date : m, '');

  // ----- Month
  function render() {
    if (sheetDate) paintSheet();
    const el = document.getElementById('prog-calendar'); if (!el) return;
    const t = today(); if (!month) month = t.slice(0, 7);
    const st = game(), all = tracker === 'all', now = t.slice(0, 7), prev = shiftMonth(month, -1), next = shiftMonth(month, 1);
    const mName = m => MONTHS[+m.slice(5) - 1];
    const cell = d => {
      if (d.slice(0, 7) !== month) return '<span class="cal-d out"></span>';
      const n = +d.slice(8);
      if (d > t) return `<button type="button" class="cal-d" disabled>${n}</button>`;
      const cur = d === t ? ' aria-current="date"' : '';
      if (all) {
        const ss = KEYS.map(k => stateOf(st, d, k));
        return `<button type="button" class="cal-d ${d === t ? 's-today' : ''}" data-k="d${d}" data-d="${d}"${cur} aria-label="${shortDay(d)}, ${KEYS.map((k, i) => `${TR[k].name.toLowerCase()} ${words(k, ss[i])}`).join(', ')}">${n}<span class="tri">${ss.map(s => `<i class="${LOOK[s][3]}"></i>`).join('')}</span></button>`;
      }
      const s = stateOf(st, d, tracker);
      return `<button type="button" class="cal-d ${LOOK[s][0]} ${d === t && !s ? 's-today' : ''}" data-k="d${d}" data-d="${d}"${cur} aria-label="${shortDay(d)}, ${TR[tracker].name.toLowerCase()}, ${words(tracker, s)}">${n}${glyph(s)}</button>`;
    };
    let weeks = '', anyMet = false;
    for (let mon = monday(month + '-01'); mon.slice(0, 7) <= month; mon = addDays(mon, 7)) {
      const met = tracker === 'move' && mon <= t && weekMet(st, mon); anyMet = anyMet || met;
      weeks += `<div class="cal-w ${met ? 'met' : ''}">${DAYS.map((_, i) => cell(addDays(mon, i))).join('')}</div>`;
    }
    const bead = (s, txt) => `<span><i class="bead ${LOOK[s][0]}">${s === 'recover' ? 'R' : glyph(s)}</i>${txt}</span>`, mark = (c, txt) => `<span class="tri"><i class="${c}"></i>${txt}</span>`;
    const keys = all ? `<span>In each day, left to right: movement, junk food, alcohol</span>${mark('d', 'Done or kept')}${mark('v', 'Recovery')}${mark('r', 'Rest day')}${mark('s', 'Had some')}${mark('o', 'Not recorded')}`
      : tracker === 'move' ? `${bead('done', 'Moved')}${bead('recover', 'Recovery on a flare day')}${bead('rest', 'Rest day')}<span><i class="weekkey"></i>Training week met</span>`
      : `${bead('kept', tracker === 'alcohol' ? 'None' : 'Kept it')}${bead('slip', 'Had some')}<span><i class="bead"></i>Not recorded</span>`;
    redraw(el, () => {
      el.innerHTML = `<div class="filters" style="padding-top:12px" role="group" aria-label="Tracker">${[...KEYS, 'all'].map(k => `<button type="button" class="filter ${k === tracker ? 'on' : ''}" aria-pressed="${k === tracker}" data-k="f-${k}" data-f="${k}">${k === 'all' ? 'All' : TR[k].name}</button>`).join('')}</div>
        <section class="card cal"><div class="calnav"><button type="button" class="iconbtn" data-k="prev" aria-label="${mName(prev)}">${ic('prev')}</button><h2 aria-live="polite">${mName(month)} ${month.slice(0, 4)}</h2><button type="button" class="iconbtn" data-k="next" aria-label="${mName(next)}" ${month >= now ? 'disabled' : ''}>${ic('next')}</button></div>
          <div class="cal-w dow">${DAYS.map(d => `<span>${d.slice(0, 3)}</span>`).join('')}</div>${weeks}<div class="keys">${keys}</div></section>
        ${stats(st, t)}`;
      el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { tracker = b.dataset.f; render(); });
      el.querySelector('[data-k=prev]').onclick = () => { month = prev; render(); };
      el.querySelector('[data-k=next]').onclick = () => { if (month < now) { month = next; render(); } };
      el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => openDay(b.dataset.d));
    });
  }
  const weekMet = (st, mon) => st?.weekState(mon)?.status === 'met'; // null before the log starts

  function stats(st, t) {
    const box = (v, k) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`;
    const one = k => {
      const s = st && st.streaks[k], days = Array.from({ length: 30 }, (_, i) => recorded(addDays(t, -i), k));
      const kept = days.filter(v => v === 'kept').length, some = days.filter(v => v === 'slip').length;
      const n = v => `${v} <small>day${v === 1 ? '' : 's'}</small>`;
      return `<section class="card"><h2>${TR[k].name}</h2><p style="margin:0 0 10px">Last 30 days: ${k === 'alcohol' ? 'none on' : 'kept'} ${kept}, had some ${some}, not recorded ${30 - kept - some}.</p>
        ${s ? `<div class="calstats" style="grid-template-columns:1fr 1fr">${box(n(s.cur), 'current run')}${box(n(s.best), 'best run')}</div>` : ''}
        <div class="hint">${k === 'junk' ? 'Junk food is whatever you would call junk.' : 'None means zero drinks.'} ${tracker === 'all' ? '' : 'Tap any past day to fill it in.'}</div></section>`;
    };
    const move = () => !st ? '' : `<section class="card">${tracker === 'all' ? '<h2>Movement</h2>' : ''}<div class="calstats">${st.week.target ? box(`${st.week.done} of ${st.week.target}`, 'this week') : box(st.week.done, 'this week, protected by your flare')}${box(st.streaks.week.cur, st.streaks.week.cur === 1 ? 'week in a row' : 'weeks in a row')}${box(st.streaks.week.best, 'best run, weeks')}</div></section>`;
    return tracker === 'move' ? move() : tracker === 'all' ? move() + one('junk') + one('alcohol') : one(tracker);
  }

  // ----- Day sheet
  function sheetEl() {
    let el = document.getElementById('cal-sheet');
    if (el) return el;
    const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'cal-sheet-bg'; bg.onclick = closeSheet;
    el = document.createElement('div'); el.className = 'sheet'; el.id = 'cal-sheet';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'cal-sheet-t');
    el.onkeydown = ev => {
      if (ev.key === 'Escape') return closeSheet();
      if (ev.key !== 'Tab') return;
      const f = [...el.querySelectorAll('button')].filter(b => !b.disabled), a = document.activeElement;
      if (ev.shiftKey && (a === f[0] || !f.includes(a))) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && a === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
    };
    document.body.append(bg, el);
    return el;
  }
  function openDay(date) {
    if (date > today()) return;
    const a = document.activeElement;
    lastFocus = a && a.dataset ? a.dataset.k : null; sheetDate = date;
    const el = sheetEl(); paintSheet(); el.scrollTop = 0;
    oldOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    document.getElementById('cal-sheet-bg').classList.add('on'); el.classList.add('on');
    document.getElementById('cal-sheet-t').focus({ preventScroll: true });
  }
  function closeSheet() {
    if (!sheetDate) return;
    sheetDate = ''; document.body.style.overflow = oldOverflow;
    sheetEl().classList.remove('on'); document.getElementById('cal-sheet-bg').classList.remove('on');
    if (lastFocus) [...document.querySelectorAll(`[data-k="${lastFocus}"]`)].find(x => x.offsetParent)?.focus({ preventScroll: true });
  }
  function paintSheet() {
    const el = sheetEl(), d = sheetDate, st = game(), ws = workoutsOn(d);
    redraw(el, () => {
      el.innerHTML = `<div class="cardhead"><h3 id="cal-sheet-t" tabindex="-1" style="outline:none">${longDay(d)}</h3><button type="button" class="iconbtn" data-k="close" aria-label="Close">${ic('x')}</button></div>
        <div>${['junk', 'alcohol', 'move'].map(k => rowHtml(st, d, k, true)).join('')}</div>
        <div class="row" style="border-top:1px solid var(--line);margin-top:12px;padding-top:12px">${ws.map((w, i) => `<button type="button" class="ghost" data-k="w${i}">${esc(cap(workoutName(w)))}${w.minutes ? `, ${esc(w.minutes)} min` : ''}</button>`).join('')}<button type="button" class="ghost" data-k="check">Check-in</button><button type="button" class="ghost" data-k="food">Food</button></div>`;
      bindRows(el, d);
      const on = (k, fn) => { el.querySelector(`[data-k=${k}]`).onclick = fn; };
      on('close', closeSheet);
      ws.forEach((w, i) => on('w' + i, () => { closeSheet(); edit(w.id); }));
      on('check', () => { closeSheet(); show('daily', { date: d }); });
      on('food', () => { closeSheet(); show('food', { date: d }); });
    });
  }

  root.Calendar = { render, renderToday, trackerRow, openDay };
})(window);
