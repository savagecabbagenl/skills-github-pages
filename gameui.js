// ---------- Game screens ----------
// Today hero and quests, Trophies, trophy detail, celebration, first-run recap, session receipt, game settings.
// All rules live in game.js. Nothing here is synced except settings.hideGame: `healthlog.game` only remembers what was already celebrated on this device.
// Uses globals from index.html / food.js / catalog.js: $, $$, esc, ic, medal, ring, entries, settings, saveSettings, today, addDays, show, view, toastTimer, normEx, CATALOG, targetsFor.
window.GameUI = (() => {
  'use strict';
  const STORE = 'healthlog.game';
  const SENTENCE = { goalkg: 'Reached your goal weight steadily.' };
  const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
  const mem = { seeded: false, seen: {}, lastLevel: 0, recap: '', ...load() };
  const remember = () => { try { localStorage.setItem(STORE, JSON.stringify(mem)); } catch { /* full storage: the shell already warns */ } };
  const hidden = () => !!settings.hideGame;
  const fmt = n => Math.round(n).toLocaleString('en-CA');
  const kgText = n => String(Math.round(n * 10) / 10);
  const plural = (n, unit) => unit === '%' ? `+${fmt(n)}%` : `${fmt(n)}${unit ? ' ' + (n === 1 ? unit.replace(/s$/, '') : unit) : ''}`;
  const shortDate = d => `${+d.slice(8)} ${new Date(d + 'T12:00').toLocaleDateString('en-CA', { month: 'long' })}`;
  const RANK = { p: 3, g: 2, s: 1, b: 0 };
  const bar = p => `<div class="bar"><div style="width:${Math.round(Math.max(0, Math.min(1, p)) * 100)}%"></div></div>`;

  // ----- State, computed once per change
  let cache = null, cacheKey = '';
  const stretchNames = CATALOG.filter(c => c.group === 'Stretch' || c.group === 'Mobility').map(c => c.name);
  function state() {
    const key = [dataVer, today(), settings._ts].join('|');
    if (!cache || key !== cacheKey) { cache = Game.compute({ entries, today: today(), targetsFor, stretchNames, settings }); cacheKey = key; }
    return cache;
  }
  const invalidate = () => { cache = null; };

  // ----- One dialog for everything here: focus moves in, stays in, and goes back. Escape and the background close it.
  let dlg = null;
  function open(cls, html, { label, focus, onClose } = {}) {
    if (dlg) close(true);
    const from = document.activeElement, bg = document.createElement('div'), sheet = document.createElement('div');
    bg.className = 'sheet-bg on'; bg.style.zIndex = 34;
    sheet.className = 'sheet ' + cls; sheet.style.zIndex = 35; sheet.style.visibility = 'visible'; // from the start, so it can take focus at once
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', label || 'game-dlg'); sheet.tabIndex = -1;
    sheet.innerHTML = html; document.body.append(bg, sheet);
    dlg = { bg, sheet, from, key: from?.dataset?.k, onClose };
    bg.onclick = () => close(); $$('[data-close]', sheet).forEach(b => b.onclick = () => close());
    $('#toast').classList.remove('show'); // it would sit on top of the button
    sheet.getBoundingClientRect(); sheet.classList.add('on'); // reflow first, so the slide-up runs
    ($(focus || '[data-close]', sheet) || sheet).focus({ preventScroll: true });
    return sheet;
  }
  function close(silent) {
    if (!dlg) return; const { bg, sheet, from, key, onClose } = dlg; dlg = null; bg.remove(); sheet.remove();
    if (silent) return;
    const back = from?.isConnected && from !== document.body ? from : key ? document.querySelector(`[data-k="${key}"]`) : null;
    back?.focus({ preventScroll: true }); onClose?.();
  }
  document.addEventListener('keydown', ev => {
    if (!dlg) return;
    if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
    if (ev.key !== 'Tab') return;
    const f = $$('button, summary, a[href]', dlg.sheet), i = f.indexOf(document.activeElement);
    if (!f.length) return ev.preventDefault();
    if (ev.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { ev.preventDefault(); f[ev.shiftKey ? f.length - 1 : 0].focus(); }
  });

  // ----- Shared pieces
  const RAYS = '<svg class="cheer-rays" viewBox="-100 -100 200 200" aria-hidden="true">' + Array.from({ length: 12 }, (_, i) => `<path d="M0 0L-9 -100H9z" transform="rotate(${i * 30})"/>`).join('') + '</svg>';
  const RINGVARS = '--ring-bg:var(--hero);--ring-fill:var(--xp-fill);--ring-track:var(--hero-track)';
  const levelRing = l => ring(l.n, l.into, l.need);
  function nextTitle(n) {
    const t = Game.TITLES.find(([L]) => L > n); if (!t) return '';
    const k = t[0] - n; return `${k === 1 ? 'One more level' : `${k} more levels`} to ${t[1]}`;
  }
  const isTitle = n => Game.TITLES.some(([L]) => L === n);
  const baseOf = b => Game.BASES.find(x => x.base === b);
  const earnedText = a => a.text || SENTENCE[a.base] || `${plural(a.need, baseOf(a.base).unit)}. ${baseOf(a.base).what}`;
  const trophyLi = a => a.extra ? `<li>${medal(a.base, a.tier)}<div><b>${esc(a.kind)}: ${esc(a.name)}</b><div class="hint">${esc(a.text)}</div></div></li>` : `<li>${medal(a.base, a.tier)}<div><b>${esc(a.name)}, ${Game.TIER_NAMES[a.tier].toLowerCase()}</b><div class="hint">${esc(a.base === 'goalkg' ? SENTENCE.goalkg : plural(a.need, baseOf(a.base).unit))}</div></div></li>`;
  const levelLi = st => `<li><span class="lvchip">${st.level.n}</span><div><b>Level ${st.level.n}${isTitle(st.level.n) ? `, ${st.level.title}` : ''}</b><div class="hint">${nextTitle(st.level.n) || 'The top title'}</div></div></li>`;

  function heroHtml(st, tag) {
    const s = st.streaks.log, fl = st.dayState(st.today).flare, l = st.level;
    const facts = `<span class="fact">${ic('flame')}${s.cur ? `${s.cur} day streak` : 'No streak yet'}</span>${s.freezes ? `<span class="fact cold">${ic('snow')}${s.freezes} freeze${s.freezes === 1 ? '' : 's'}</span>` : ''}`;
    let more = '';
    if (tag === 'div') {
      const at = Game.TITLES.reduce((a, [L], i) => (l.n >= L ? i : a), 0), from = Math.max(0, Math.min(at - 2, Game.TITLES.length - 5));
      more = `<div class="hero-more"><ol class="ladder" aria-label="Titles">${Game.TITLES.slice(from, from + 5).map(([L, name], i) => `<li class="${from + i < at ? 'done' : from + i === at ? 'now' : ''}"${from + i === at ? ' aria-current="true"' : ''}>${name}<br>${L}</li>`).join('')}</ol></div>`;
    }
    return `<${tag}${tag === 'button' ? ' type="button" data-k="hero"' : ''} class="hero ${fl ? 'flare' : ''}">${levelRing(l)}<span><span class="hero-title" style="display:block">${l.title}</span>
      <span class="hero-next"><b>${fmt(l.need - l.into)} XP</b> to level ${l.n + 1}</span><span class="hero-facts">${facts}</span></span>${more}</${tag}>`;
  }

  // ----- Today
  const SUB = { checkin: 'About 20 seconds, below' };
  let weeklyOpen = false;
  function questHtml(q, week) {
    const showBar = !q.done && q.need > 1, sub = q.done ? '' : showBar ? `${q.value} of ${q.need}` : (!week && SUB[q.id]) || '';
    return `<button type="button" class="quest ${q.done ? 'done' : ''}" data-k="q-${q.id}" data-q="${q.id}"><span class="tick">${ic('tick', 'sm')}</span><span>${esc(q.text)}${sub ? `<span class="hint">${sub}</span>` : ''}</span>
      <span class="xp">${q.done ? `${q.xp} earned` : `+${q.xp} XP`}</span>${showBar && week ? bar(q.value / q.need) : ''}</button>`;
  }
  const scrollTo = (sel, focusSel) => { const el = $(sel); if (!el) return; el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $(focusSel || 'button, input', el)?.focus({ preventScroll: true }); };
  const onToday = (sel, other) => { if ($(sel)?.innerHTML.trim()) { if (view === 'today' || show('today') !== false) scrollTo(sel); } else other(); };
  const fieldIn = f => { if (show('daily') !== false) scrollTo(`#v-daily .seg[data-f="${f}"]`); };
  const train = stretch => { if (show('workout') !== false && stretch) $('#plan-stretch')?.click(); };
  // Each quest opens the place where it gets done.
  const GO = {
    checkin: () => onToday('#today-checkin', () => show('daily')), wcheckin: () => onToday('#today-checkin', () => show('daily')),
    move: () => train(), wtrain: () => train(), wbig3: () => train(), stretch: () => train(!state().dayState(today()).flare), wstretch: () => train(!state().dayState(today()).flare),
    meals3: () => show('food', { date: today() }), meals2: () => show('food', { date: today() }), protein: () => show('food', { date: today() }), fibre: () => show('food', { date: today() }), wfood: () => show('food', { date: today() }),
    trackers: () => onToday('#today-trackers', () => show('progress', { seg: 'calendar' })), wtrack: () => onToday('#today-trackers', () => show('progress', { seg: 'calendar' })),
    mood: () => fieldIn('mood'), sleepstiff: () => fieldIn('amStiff'),
    wweigh: () => {
      const mon = state().week.date, weighs = new Set(entries.filter(e => e.date >= mon && (e.type === 'weight' || (e.type === 'healthday' && e.weightKg != null))).map(e => e.date)).size;
      if (weighs < 2) { if (show('food', { date: today() }) !== false) { $('#wt-kg').scrollIntoView({ block: 'center' }); $('#wt-kg').focus({ preventScroll: true }); } }
      else if (show('daily') !== false) { $('#weekly-check').open = true; scrollTo('#weekly-check'); }
    },
    wnext: () => onToday('#today-loose', () => show('progress', { seg: 'entries' })),
  };

  function weekRecap(st) {
    const mon = st.week.date, last = st.weekState(addDays(mon, -7));
    if (today() !== mon || mem.recap === mon || !last || !last.xp) return '';
    return `<section class="card" data-recap><div class="cardhead"><h2>Last week</h2><span class="xp">${fmt(last.xp)} XP</span></div>
      <div>${plural(last.moves, 'movement days')}, ${plural(last.checkins, 'check-ins')}.${last.status === 'met' ? ' Training week met.' : last.status === 'protected' ? ' Training week protected while you recovered.' : ''}</div>
      <div class="row"><button type="button" class="link" data-k="recap-ok">Hide</button></div></section>`;
  }
  // Redraw without losing the control that has focus.
  function paint(el, html) {
    const a = document.activeElement, k = a && el.contains(a) ? a.dataset.k : null;
    el.innerHTML = html; if (k) el.querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true });
  }
  function renderToday(st) {
    const el = $('#today-game'); if (!el) return;
    const note = st.weightNote ? `<div class="banner">${ic('alert')}<p>${esc(st.weightNote)}</p></div>` : '';
    if (hidden()) { el.innerHTML = note; return; }
    const { daily, weekly } = st.quests, got = (st.xpByDay[st.today] || []).reduce((s, l) => s + l.xp, 0), all = daily.every(q => q.done);
    const quests = daily.length ? `<section class="card"><div class="cardhead"><h2>Quests</h2><span class="hint">${fmt(got)} XP so far today</span></div>
      <div>${daily.map(q => questHtml(q)).join('')}</div>
      <div class="questbonus"><span>${all ? 'All three done' : 'Finish all three for a bonus'}</span><span class="xp">${all ? `${st.quests.bonus} earned` : `+${st.quests.bonus} XP`}</span></div>
      <details ${weeklyOpen ? 'open' : ''}><summary data-k="weekly">Weekly quests, ${weekly.filter(q => q.done).length} of ${weekly.length} done</summary>${weekly.map(q => questHtml(q, true)).join('')}</details></section>` : '';
    paint(el, heroHtml(st, 'button') + note + quests + JourneyUI.todayHtml(st) + weekRecap(st));
    $$('[data-journey]', el).forEach(b => b.onclick = () => { tab = 'journey'; show('trophies'); });
    $('.hero', el).onclick = () => { tab = 'trophies'; show('trophies'); };
    $$('[data-q]', el).forEach(b => b.onclick = () => GO[b.dataset.q]?.());
    const d = $('details:not([data-keep])', el); if (d) d.ontoggle = () => { weeklyOpen = d.open; };
    const r = $('[data-k="recap-ok"]', el); if (r) r.onclick = () => { mem.recap = st.week.date; remember(); $('[data-recap]', el).remove(); };
  }

  // ----- Trophies
  let filter = 'All', tab = 'trophies', keepOpen = {};
  const tabs = () => `<div class="segctl" role="group" aria-label="View" style="margin-bottom:12px">${[['trophies', 'Trophies'], ['journey', 'Journey']].map(([k, n]) => `<button type="button" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}" data-k="tab-${k}" data-tab="${k}">${n}</button>`).join('')}</div>`;
  const bindTabs = el => $$('[data-tab]', el).forEach(b => b.onclick = () => { tab = b.dataset.tab; renderTrophies(state()); window.scrollTo(0, 0); });
  function progress(b, st) {
    if (b.base === 'goalkg') return b.next ? (st.hasGoalKg ? 'Not there yet' : 'Set a goal weight in Settings') : 'Reached';
    if (baseOf(b.base).hidden) return plural(b.value, b.unit); // more flares are never a goal
    if (b.lift) { const l = st.lifts[b.base]; if (!l) return 'Log a set of 10 to start'; if (b.next) return `${kgText(l.best)} of ${kgText(l.targets[b.count])} kg`; }
    if (!b.next) return `${plural(b.value, b.unit)}, top tier`;
    if (b.needs === 'targets' && !st.hasTargets) return 'Needs your profile and targets';
    if (b.needs === 'weighins' && !b.value) return 'Needs 2 weigh-ins a week, two weeks running';
    return `${fmt(b.value)} of ${fmt(b.next.need)}`;
  }
  function tile(b, st) {
    const text = progress(b, st), t = b.best?.tier || b.tiers[0], bare = !/ of /.test(text);
    return `<button type="button" class="trophy t-${t} ${b.best ? '' : 'locked'}" data-k="t-${b.base}" data-b="${b.base}">${medal(b.base, t, b.best ? '' : 'locked')}
      <span class="trophy-n">${esc(b.name)}</span><span class="trophy-t">${b.best ? Game.TIER_NAMES[t] : 'Locked'}</span>${bare ? '' : bar(b.pct)}<span class="trophy-p">${text}</span></button>`;
  }
  const streakBox = (icon, name, n, unit, hint) => `<div class="streak"><div class="k">${ic(icon)}${name}</div><div class="v">${n} <small>${n === 1 ? unit.slice(0, -1) : unit}</small></div><div class="hint">${hint}</div></div>`;
  function trackerHint(s) { return s.known30 ? `Last ${s.kept30 + s.slip30 + s.blank30} days: kept ${s.kept30}, had some ${s.slip30}, not recorded ${s.blank30}` : 'Not recorded yet'; }
  function renderTrophies(st) {
    const el = $('#v-trophies'); if (!el) return;
    if (hidden()) { el.innerHTML = '<section class="card"><h2>Game elements are hidden</h2><div class="hint">Your points and trophies are still counted.</div><button type="button" class="primary" data-k="unhide">Show them</button></section>'; $('[data-k="unhide"]', el).onclick = () => setHidden(false); return; }
    if (tab === 'journey') {
      paint(el, tabs() + JourneyUI.html(st)); bindTabs(el); JourneyUI.bind(el, () => renderTrophies(state()));
      $$('details[data-keep]', el).forEach(d => { d.open = !!keepOpen[d.dataset.keep]; d.ontoggle = () => { keepOpen[d.dataset.keep] = d.open; }; });
      return;
    }
    const shelf = Game.shelf(st).filter(b => !b.hidden), near = Game.closest(st), S = st.streaks, c = Game.counts(st);
    const cats = Game.CATS.map(cat => {
      const list = shelf.filter(b => b.cat === cat); if (!list.length || (filter !== 'All' && filter !== cat)) return '';
      const open = list.filter(b => !baseOf(b.base).hidden), n = open.reduce((s, b) => s + b.count, 0), of = open.reduce((s, b) => s + b.tierList.length, 0);
      return `<div class="cathead"><h2>${cat}</h2><span>${n} of ${of}</span></div><div class="trophygrid">${list.map(b => tile(b, st)).join('')}</div>`;
    }).join('');
    const scroll = $('.filters', el)?.scrollLeft || 0;
    paint(el, `${tabs()}${heroHtml(st, 'div')}
      ${near.length ? `<section class="card"><h2>Closest to unlocking</h2>${near.map(b => `<button type="button" class="near" data-k="n-${b.base}" data-b="${b.base}" style="width:100%;border-width:${b === near[0] ? 0 : '1px 0 0'};background:none;color:var(--ink);font-size:16px;text-align:left">${medal(b.base, b.next.tier, 'locked')}<span><b>${esc(b.name)}, ${Game.TIER_NAMES[b.next.tier].toLowerCase()}</b>${bar(b.pct)}</span><span class="num">${b.lift ? progress(b, st) : `${fmt(b.value)}/${fmt(b.next.need)}`}</span></button>`).join('')}</section>` : ''}
      <section class="card"><h2>Streaks</h2><div class="streaks">
        ${streakBox('flame', 'Logging', S.log.cur, 'days', `Best ${S.log.best}, ${plural(S.log.freezes, 'freezes')}`)}
        ${streakBox('train', 'Training', S.week.cur, 'weeks', `${st.week.status === 'protected' ? 'Protected this week' : `${st.week.done} of ${st.week.target} this week`}. Best ${S.week.best}${S.week.freezes ? `, ${plural(S.week.freezes, 'freezes')}` : ''}`)}
        ${streakBox('burger', 'No junk food', S.junk.cur, 'days', trackerHint(S.junk))}${streakBox('glass', 'No alcohol', S.alcohol.cur, 'days', trackerHint(S.alcohol))}</div></section>
      <div class="cathead"><h2>All trophies</h2><span>${c.got} of ${c.total}</span></div>
      <div class="filters" role="group" aria-label="Show">${['All', ...Game.CATS].map(f => `<button type="button" class="filter ${f === filter ? 'on' : ''}" aria-pressed="${f === filter}" data-k="f-${f}" data-f="${f}">${f}</button>`).join('')}</div>${cats}`);
    bindTabs(el); $('.filters', el).scrollLeft = scroll;
    $$('[data-f]', el).forEach(b => b.onclick = () => { filter = b.dataset.f; renderTrophies(state()); });
    $$('[data-b]', el).forEach(b => b.onclick = () => detail(b.dataset.b));
  }
  function detail(base) {
    const st = state(), b = Game.shelf(st).find(x => x.base === base), unit = b.unit;
    const l = b.lift ? st.lifts[base] : null;
    const now = l ? `${esc(l.name)}: started at ${kgText(l.start)} kg, best ${kgText(l.best)} kg.` : b.lift ? 'Log a set of 10 or more to set your starting weight.' : b.max ? `Best so far: ${plural(b.value, unit)}.` : b.run ? `Now ${plural(b.tierList[0].cur, unit)}, best ${b.bestRun}.` : base === 'goalkg' ? (b.next ? progress(b, st) + '.' : '') : /^Needs/.test(progress(b, st)) ? progress(b, st) + '.' : `${plural(b.value, unit)} so far.`;
    open('', `<h3 id="game-dlg">${esc(b.name)}</h3><div>${esc(b.what)}</div><div class="hint">${now}</div>
      <div class="tiers">${b.tierList.filter(t => !t.hidden).map((t, i) => `<div class="t-${t.tier} ${t.unlocked ? '' : 'locked'}">${medal(base, t.tier, t.unlocked ? '' : 'locked')}<b>${Game.TIER_NAMES[t.tier]}</b>${base === 'goalkg' ? '' : l ? `${kgText(l.targets[i])} kg` : plural(t.need, unit)}<div class="hint" style="margin:0">${t.unlocked ? shortDate(t.unlocked) : 'Locked'}</div></div>`).join('')}</div>
      <button type="button" class="primary" data-close>Close</button>`);
  }

  // ----- What was already celebrated on this device
  const earned = st => st.achievements.concat(st.journey.awards);
  const unseen = st => earned(st).filter(a => a.unlocked && !mem.seen[a.id]);
  function markSeen(st) {
    earned(st).forEach(a => { if (a.unlocked) mem.seen[a.id] = 1; });
    mem.lastLevel = Math.max(mem.lastLevel, st.level.n); mem.seeded = true; remember(); badge(st);
  }
  // New trophies from the last 7 days and a new level. Older ones (from sync or back-filling) are marked seen quietly.
  function takeNews(st) {
    const since = addDays(st.today, -6), list = unseen(st).filter(a => a.unlocked >= since).sort((a, b) => RANK[b.tier] - RANK[a.tier] || (a.id < b.id ? -1 : 1));
    const level = st.level.n > mem.lastLevel; markSeen(st); return { list, level };
  }
  function badge(st) {
    const nav = $('nav button[data-v="trophies"]'); if (!nav) return;
    nav.hidden = hidden(); $('.badge', nav)?.remove(); $('.vh', nav)?.remove();
    if (!hidden() && mem.seeded && unseen(st).some(a => a.unlocked >= addDays(st.today, -6))) { const i = document.createElement('i'); i.className = 'badge'; $('b', nav)?.append(i); nav.setAttribute('aria-label', 'Trophies, new'); }
    else nav.removeAttribute('aria-label');
  }
  function stage(st, top) {
    return top ? `<div class="cheer-stage">${RAYS}${medal(top.base, top.tier)}</div><p class="cheer-kind">${top.extra ? esc(top.kind) : `${Game.TIER_NAMES[top.tier]} trophy`}</p><h3 id="game-dlg">${esc(top.name)}</h3><p>${esc(earnedText(top))}</p>`
      : `<div class="cheer-stage" style="height:176px;${RINGVARS}">${RAYS}${levelRing(st.level)}</div><p class="cheer-kind">Level up</p><h3 id="game-dlg">Level ${st.level.n}</h3><p>${isTitle(st.level.n) ? st.level.title : nextTitle(st.level.n)}</p>`;
  }
  const moreList = (st, list, level) => { const more = list.slice(0, 4), left = list.length - more.length;
    const li = (level ? levelLi(st) : '') + more.map(trophyLi).join('') + (left > 0 ? `<li style="grid-template-columns:1fr"><span class="hint">And ${left} more under Trophies and Journey</span></li>` : '');
    return li ? `<ul class="cheer-more">${li}</ul>` : ''; };
  function celebrate(st, { list, level }) {
    const [top, ...rest] = list;
    open('cheer', stage(st, top) + moreList(st, rest, level && !!top) + '<button type="button" class="primary" data-close>Continue</button>');
  }

  // First run on a device with a log already in it: one summary instead of a pile of pop-ups.
  function firstRun(st) {
    if (mem.seeded || !entries.length) return;
    markSeen(st);
    const days = st.achievements.find(a => a.base === 'logdays').value;
    if (hidden() || days < 3 || dlg) return;
    const got = st.achievements.filter(a => a.unlocked).sort((a, b) => RANK[b.tier] - RANK[a.tier] || (a.unlocked < b.unlocked ? 1 : -1)), pick = [], seen = {};
    for (const a of got) if (!baseOf(a.base).hidden && !seen[a.cat] && pick.length < 3) { seen[a.cat] = 1; pick.push(a); }
    const c = Game.counts(st);
    open('cheer', `<div class="cheer-stage" style="height:176px;${RINGVARS}">${RAYS}${levelRing(st.level)}</div><p class="cheer-kind">Your log so far</p><h3 id="game-dlg">Level ${st.level.n}, ${st.level.title}</h3>
      <p>Everything you already logged counts: ${plural(days, 'days')} and ${plural(c.got, 'trophies').replace(/trophie$/, 'trophy')}. On a flare day, resting and checking in earns as much as your best session.</p>
      ${pick.length ? `<ul class="cheer-more">${pick.map(trophyLi).join('')}</ul>` : ''}<button type="button" class="primary" data-close>Continue</button>`);
  }

  // ----- After a save
  function xpToast(xp) {
    const t = $('#toast'), chip = document.createElement('span'); chip.className = 'xp'; chip.textContent = `+${fmt(xp)} XP`;
    if (!t.classList.contains('show') || t.classList.contains('undo')) { t.className = 'toast'; t.textContent = ''; chip.style.marginLeft = 0; }
    t.append(chip); t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }
  const storageFull = () => typeof saveFailed !== 'undefined' && saveFailed.size > 0;
  function afterSave({ quiet, before } = {}) {
    const st = state(); if (quiet || hidden() || storageFull()) return markSeen(st);
    const news = takeNews(st);
    if (news.list.length || news.level) return celebrate(st, news);
    const gain = before ? Game.diff(before, st).xp : 0; if (gain > 0) xpToast(gain);
  }

  // A new best in one of the progression trophies, compared with before this save.
  function newBest(before, st) {
    for (const b of Game.BASES.filter(x => x.lift)) { const a = before.lifts[b.base], l = st.lifts[b.base]; if (a && l && a.name === l.name && a.start === l.start && l.best > a.best) return `New best: ${esc(l.name)}, ${kgText(l.best)} kg`; }
    for (const b of Game.BASES.filter(x => x.max && !x.lift)) {
      const at = s => s.achievements.find(x => x.base === b.base).value, was = at(before), is = at(st);
      if (was > 0 && is > was) return `New best: ${{ walklong: 'longest walk', elliplong: 'longest elliptical session', sideplank: 'side plank', plank: 'front plank' }[b.base]}, ${plural(is, b.unit)}`;
    }
    return '';
  }
  // One line about the session itself.
  function sessionLine(w, st, before) {
    const best = newBest(before, st); if (best) return best;
    const did = x => normEx(x).sets.some(t => t.reps || t.sec || t.m), key = x => String(x.name || '').trim().toLowerCase();
    const known = new Set(entries.filter(e => e.type === 'workout' && e.id !== w.id).flatMap(e => (e.exercises || []).map(key)));
    const fresh = known.size ? (w.exercises || []).find(x => x.name && did(x) && !known.has(key(x))) : null;
    if (fresh) return `First time: ${esc(fresh.name)}`;
    const t = Game.shelf(st).find(b => b.base === 'train'), left = t.next ? t.next.need - t.value : 99;
    if (left > 0 && left <= 3) return `Movement day ${t.value}. ${['', 'One', 'Two', 'Three'][left]} more for ${t.name} ${Game.TIER_NAMES[t.next.tier].toLowerCase()}.`;
    const wk = st.weekState(w.date); return wk.status === 'protected' ? 'This training week is protected.' : `${wk.done} of ${wk.target} this week`;
  }
  function afterWorkout(id, before) {
    const st = state(), w = entries.find(e => e.id === id);
    if (!w || hidden() || !before || storageFull()) return markSeen(st);
    const day = st.dayState(w.date), isToday = w.date === st.today, that = isToday ? 'today' : 'that day', That = isToday ? 'Today' : 'That day';
    if (st.blocked[id]) {
      markSeen(st); const full = day.recovered >= 85;
      const s = open('', `<h3 id="game-dlg">Logged</h3><p>${full ? `${That} already counts in full as recovery.` : `Add a quick check-in and ${that} counts in full as recovery.`}</p>${full ? '' : '<button type="button" class="primary" data-check>Check in</button>'}<button type="button" class="${full ? 'primary' : 'ghost'}" data-close style="width:100%;margin-top:10px">${full ? 'Continue' : 'Not now'}</button>`, { focus: full ? '' : '[data-check]' });
      const c = $('[data-check]', s); if (c) c.onclick = () => { close(true); isToday ? GO.checkin() : show('daily', { date: w.date }); };
      return;
    }
    const d = Game.diff(before, st), news = takeNews(st), [top, ...rest] = news.list;
    const row = (a, b, cls = '') => `<li style="grid-template-columns:minmax(0,1fr) auto;min-height:44px;padding:6px 14px">${a}<b class="num ${cls}">${b}</b></li>`;
    const quests = d.lines.filter(l => l.rule.startsWith('quest')), lines = d.lines.filter(l => !l.rule.startsWith('quest'));
    const empty = day.recovered ? `${That} already counts as recovery.` : !day.trained ? 'Under 10 minutes and 3 sets, so it does not count as a movement day.' : `${isToday ? "Today's" : "That day's"} points were already in.`;
    const receipt = d.xp > 0 ? `<ul class="cheer-more">${lines.map(l => row(esc(l.label), `+${l.xp}`)).join('')}${quests.map(l => row(`<span style="display:flex;gap:8px;align-items:center">${ic('tick', 'sm')}${esc(l.label)}</span>`, `+${l.xp}`)).join('')}</ul>` : '';
    const pct = st.level.into / st.level.need, t0 = before.journey.trail, t1 = st.journey.trail, moved = Math.round((t1.total - t0.total) * 10) / 10;
    const trail = moved > 0 ? `<p style="margin-top:12px">Trail: +${kgText(moved)} km. ${esc(JourneyUI.nextText(t1))}.</p>` : '';
    const lvl = `<div style="margin-top:14px;text-align:left"><div style="display:flex;justify-content:space-between;font-size:14px"><b>Level ${st.level.n}</b><span style="color:var(--hero-muted)">${fmt(st.level.need - st.level.into)} XP to level ${st.level.n + 1}</span></div>
      <div class="bar" style="margin-top:6px;background:var(--hero-track)"><div style="width:${Math.round(pct * 100)}%;background:var(--xp-fill)"></div></div></div>`;
    const ask = isToday && !w.backNext ? `<p style="margin-top:14px">Tomorrow: how was your back?${day.recovered ? '' : ' +5'}</p>` : '';
    const head = top || news.level ? stage(st, top) + `<p class="cheer-kind" style="margin-top:14px">${d.xp > 0 ? `This session: +${fmt(d.xp)} XP` : 'Session saved'}</p>`
      : `<p class="cheer-kind" style="margin-top:12px">${w.planSession ? `Session ${esc(w.planSession)} saved` : 'Workout saved'}</p><h3 id="game-dlg">${d.xp > 0 ? `+${fmt(d.xp)} XP` : 'Logged'}</h3>`;
    open('cheer', `${head}<p>${d.xp > 0 ? sessionLine(w, st, before) : newBest(before, st) || empty}</p>${receipt}${top ? moreList(st, rest, news.level) : ''}${trail}${lvl}${ask}<button type="button" class="primary" data-close>Continue</button>`);
  }

  // ----- Settings
  function setHidden(on) { settings.hideGame = on; saveSettings(); if (!on) markSeen(state()); refreshAll(); }
  function renderSettings() {
    const el = $('#set-game'); if (!el) return;
    if (!$('#game-hide', el)) {
      el.innerHTML = `<section class="card"><h2>Game</h2><label class="setrowline" style="border-top:0">Hide game elements<input type="checkbox" class="switch" id="game-hide"></label>
        <div class="hint">Hides levels, quests and trophies. Your log and trackers stay the same.</div>
        <details><summary>How points work</summary><ul class="hint" style="font-size:14px;padding-left:20px;color:var(--ink)">
          <li>You earn points for logging, moving, recovering, eating enough and recording the trackers. What you answer on pain, mood or tension never changes them.</li>
          <li>A flare day with a check-in earns 85, the same as your best training day. Workouts done against a flare earn nothing extra.</li>
          <li>Five days a week count in full. Extra days earn up to 40, and so do up to two planned rest days.</li>
          <li>A freeze covers a day you did not log. You get one for every 7 days logged, and hold up to 3.</li>
          <li>Eating more than your target earns nothing more and costs nothing. Lifting heavier earns trophies, not points.</li></ul></details></section>`;
      $('#game-hide', el).onchange = ev => setHidden(ev.target.checked);
    }
    $('#game-hide', el).checked = hidden();
  }

  function render() {
    const st = state();
    renderToday(st); renderSettings();
    if (view === 'trophies') { renderTrophies(st); if (mem.seeded) markSeen(st); }
    firstRun(st); badge(st);
  }
  return { open, state, invalidate, render, afterSave, afterWorkout, hidden, maybeCelebrate: () => afterSave({}) };
})();
