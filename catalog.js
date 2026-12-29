// Exercise and stretch library for type-ahead. kind: wt = reps × kg, hold = reps × seconds, carry = metres × kg.
// Names match the workout plan exactly, so plan sessions and free logging share one history per exercise.
const CATALOG = [
  // McGill / core
  ['McGill curl-up', 'hold', 0, 'Core'], ['Side bridge (from knees)', 'hold', 1, 'Core', 'side plank'], ['Side bridge (from feet)', 'hold', 1, 'Core', 'side plank'],
  ['Bird dog', 'hold', 1, 'Core'], ['Front plank (from knees)', 'hold', 0, 'Core'], ['Front plank', 'hold', 0, 'Core'],
  ['Stir the pot (Swiss ball)', 'wt', 0, 'Core'], ['Dead bug', 'wt', 1, 'Core'], ['Pallof press', 'wt', 1, 'Core'],
  ['Pallof press (half-kneeling)', 'wt', 1, 'Core'], ['Suitcase carry', 'carry', 1, 'Core'], ['Farmer carry', 'carry', 0, 'Core'],
  ['Waiter carry (overhead)', 'carry', 1, 'Core'], ['Rack carry', 'carry', 0, 'Core'], ['Cable chop (high to low)', 'wt', 1, 'Core'],
  ['Cable lift (low to high)', 'wt', 1, 'Core'], ['Plank walkout', 'wt', 0, 'Core'],
  // Hips and legs
  ['Glute bridge', 'wt', 0, 'Legs/hips'], ['Glute bridge (single leg)', 'wt', 1, 'Legs/hips'], ['Hip thrust (bench)', 'wt', 0, 'Legs/hips'],
  ['Hip hinge drill (dowel)', 'wt', 0, 'Legs/hips'], ['Sit-to-stand to high box', 'wt', 0, 'Legs/hips'], ['Goblet box squat', 'wt', 0, 'Legs/hips'],
  ['Romanian deadlift (from rack)', 'wt', 0, 'Legs/hips'], ['Trap bar deadlift (high handles)', 'wt', 0, 'Legs/hips'],
  ['Step-up (low box)', 'wt', 1, 'Legs/hips'], ['Lateral band walk', 'wt', 1, 'Legs/hips'], ['Clamshell', 'wt', 1, 'Legs/hips'],
  ['Side-lying hip abduction', 'wt', 1, 'Legs/hips'], ['Cable hip abduction (standing)', 'wt', 1, 'Legs/hips'], ['Cable hip extension (standing)', 'wt', 1, 'Legs/hips'],
  ['Leg extension (short range)', 'wt', 0, 'Legs/hips', 'knee machine'], ['Hamstring curl (machine)', 'wt', 0, 'Legs/hips'], ['Calf raise', 'wt', 0, 'Legs/hips'],
  ['Wall sit (high)', 'hold', 0, 'Legs/hips'], ['Terminal knee extension (band)', 'wt', 1, 'Legs/hips'],
  // Upper body (neutral spine, supported)
  ['Standing cable row', 'wt', 0, 'Upper'], ['Single-arm cable row (standing)', 'wt', 1, 'Upper'], ['Chest-supported row', 'wt', 0, 'Upper'], ['Seated cable row', 'wt', 0, 'Upper'],
  ['Lat pulldown', 'wt', 0, 'Upper', 'pull down'], ['Band pull-apart', 'wt', 0, 'Upper'], ['Face pull', 'wt', 0, 'Upper'],
  ['Push-up (incline)', 'wt', 0, 'Upper'], ['Push-up', 'wt', 0, 'Upper'], ['Dumbbell bench press', 'wt', 0, 'Upper'],
  ['Chest press (machine)', 'wt', 0, 'Upper', 'bench'], ['Shoulder press (machine)', 'wt', 0, 'Upper', 'overhead'], ['Landmine press (standing)', 'wt', 1, 'Upper'], ['Dumbbell shoulder press (seated, back supported)', 'wt', 0, 'Upper'],
  ['Lateral raise', 'wt', 0, 'Upper'], ['Biceps curl', 'wt', 0, 'Upper'], ['Triceps pushdown', 'wt', 0, 'Upper'],
  // Mobility and stretches
  ['Cat-camel', 'wt', 0, 'Mobility'], ['Open book (side-lying)', 'wt', 1, 'Mobility'], ['Standing hip flexor stretch', 'hold', 1, 'Stretch'],
  ['Half-kneeling hip flexor stretch', 'hold', 1, 'Stretch'], ['Hamstring stretch with strap (lying)', 'hold', 1, 'Stretch'],
  ['Figure-4 glute stretch (lying)', 'hold', 1, 'Stretch'], ['Knees to chest (lying)', 'hold', 0, 'Stretch'], ['Single knee to chest (lying)', 'hold', 1, 'Stretch'],
  ['Calf stretch at the wall', 'hold', 1, 'Stretch'], ['Doorway chest stretch', 'hold', 0, 'Stretch'], ['Quad stretch (side-lying)', 'hold', 1, 'Stretch'],
  ['Adductor stretch (standing)', 'hold', 1, 'Stretch'], ['Upper trap stretch', 'hold', 1, 'Stretch'], ['Levator scapulae stretch', 'hold', 1, 'Stretch'],
  ['Thoracic extension over foam roller', 'wt', 0, 'Mobility'], ['Foam roll quads', 'hold', 1, 'Mobility'], ['Foam roll calves', 'hold', 1, 'Mobility'],
  ['Foam roll upper back', 'hold', 0, 'Mobility'], ['Wrist flexor stretch', 'hold', 1, 'Stretch'],
].map(([name, kind, perSide, group, alias = '']) => ({ name, kind, perSide: !!perSide, group, alias })); // alias: other words that find it

// Library = catalog + any names you've logged that aren't in it.
function exLibrary() {
  const lib = new Map(CATALOG.map(c => [c.name.toLowerCase(), c]));
  entries.forEach(e => (e.exercises || []).forEach(x => { const k = (x.name || '').trim().toLowerCase();
    if (k && !lib.has(k)) lib.set(k, { name: x.name.trim(), kind: Array.isArray(x.sets) ? (x.kind || 'wt') : 'wt', perSide: !!x.perSide, group: 'Mine' }); }));
  return [...lib.values()];
}
const canonName = n => { const k = (n || '').trim().toLowerCase(); return exLibrary().find(c => c.name.toLowerCase() === k)?.name || (n || '').trim(); };
function suggest(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return [];
  return exLibrary().filter(c => words.every(w => `${c.name} ${c.alias || ''}`.toLowerCase().includes(w)))
    .sort((a, b) => (b.name.toLowerCase().startsWith(words[0]) - a.name.toLowerCase().startsWith(words[0])) || a.name.localeCompare(b.name)).slice(0, 8);
}
// Attach a dropdown under an exercise name input. onPick(item) sets kind / each-side.
function attachSuggest(input, onPick) {
  const wrap = document.createElement('div'); wrap.className = 'sugg'; input.insertAdjacentElement('afterend', wrap);
  input.removeAttribute('list'); input.setAttribute('autocomplete', 'off'); input.setAttribute('autocorrect', 'off');
  const close = () => { wrap.innerHTML = ''; wrap.style.display = 'none'; };
  const open = () => {
    const list = suggest(input.value);
    if (!list.length || (list.length === 1 && list[0].name === input.value)) return close();
    wrap.innerHTML = list.map((c, i) => `<button type="button" data-i="${i}">${esc(c.name)}<span>${esc(c.group)}</span></button>`).join('');
    wrap.style.display = 'block';
    $$('button', wrap).forEach(b => b.onmousedown = b.ontouchstart = ev => { ev.preventDefault(); const c = list[+b.dataset.i]; input.value = c.name; close(); onPick(c); });
  };
  input.addEventListener('input', open); input.addEventListener('focus', open);
  input.addEventListener('blur', () => setTimeout(() => { close(); const c = canonName(input.value); if (c !== input.value) { input.value = c; } }, 150));
}
