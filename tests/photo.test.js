// node --test tests/photo.test.js   (synthetic data only, no network)
const test = require('node:test');
const assert = require('node:assert/strict');
const Photo = require('../photo.js');
const { prompt, SCHEMA, scale, toEntry, redact, requestBody, readResponse, httpError, toNum, mismatch } = Photo._;

const rice = { name: 'White rice', grams: 180, kcal: 235, protein_g: 4, carbs_g: 51, fat_g: 1, fibre_g: 1, kcal_low: 190, kcal_high: 290, confidence: 'medium' };
const wrap = (items, notes = '') => JSON.stringify({ items, notes });
const one = over => Photo.parse(wrap([{ ...rice, ...over }])).items[0];

test('reads a plain answer', () => {
  const r = Photo.parse(wrap([rice], 'Looks steamed'));
  assert.equal(r.error, ''); assert.equal(r.notes, 'Looks steamed'); assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.items, [{ name: 'White rice', grams: 180, kcal: 235, p: 4, c: 51, f: 1, fib: 1, low: 190, high: 290, conf: 'medium', flags: [] }]);
});
test('ignores code fences, prose and stray braces', () => {
  for (const t of ['```json\n' + wrap([rice]) + '\n```', 'Here you go {as asked}:\n' + wrap([rice]) + '\nEnjoy }', 'x {"a":1} ' + wrap([rice])])
    assert.equal(Photo.parse(t).items.length, 1, t);
});
test('braces and escaped quotes inside strings', () => {
  assert.equal(Photo.parse(wrap([{ ...rice, name: 'Rice } "x" {\\' }])).items[0].name, 'Rice } "x" {\\');
});
test('curly quotes from a chat app', () => {
  assert.equal(Photo.parse(wrap([rice]).replace(/"/g, '\u201d')).items.length, 1);
});
test('first of two answers wins', () => {
  assert.equal(Photo.parse(wrap([{ ...rice, name: 'A' }]) + wrap([{ ...rice, name: 'B' }])).items[0].name, 'A');
});
test('unreadable input gives an error, never a throw', () => {
  for (const t of ['', '  ', undefined, null, {}, 'hello', '{', wrap([rice]).slice(0, -5), '{"items":"no"}', '[1]', '{"items":null}', '{'.repeat(90000), '{"a":'.repeat(20000)]) {
    const r = Photo.parse(t); assert.ok(r.error, String(t).slice(0, 20)); assert.deepEqual(r.items, []);
  }
});
test('hostile braces stay fast', () => {
  const t = Date.now(); Photo.parse('{'.repeat(100000)); assert.ok(Date.now() - t < 1000);
});
test('over 100 KB is refused', () => { assert.match(Photo.parse(wrap([rice]) + ' '.repeat(100 * 1024)).error, /too long/); });
test('no food is not an error', () => { const r = Photo.parse(wrap([])); assert.equal(r.error, ''); assert.deepEqual(r.items, []); });
test('at most 20 items', () => {
  const r = Photo.parse(wrap(Array(25).fill(rice))); assert.equal(r.items.length, 20); assert.match(r.warnings[0], /first 20/);
});
test('coerces numbers', () => {
  assert.equal(toNum('150 g'), 150); assert.equal(toNum('1,200'), 1200); assert.equal(toNum('2,5'), 2.5); assert.equal(toNum('~90 kcal'), 90); assert.equal(toNum(0), 0);
  for (const v of ['', 'abc', '-5', -5, NaN, Infinity, null, undefined, true, [], {}, '1.2.3']) assert.equal(toNum(v), null, String(v));
});
test('drops items without usable grams or kcal and says so', () => {
  const r = Photo.parse(wrap([rice, { ...rice, grams: -1 }, { ...rice, kcal: 'lots' }, null, 'x', []]));
  assert.equal(r.items.length, 1); assert.match(r.warnings[0], /^5 items left out/);
});
test('missing or bad macros become 0 and are flagged', () => {
  const it = one({ protein_g: null, fibre_g: -2 }); assert.equal(it.p, 0); assert.equal(it.fib, 0); assert.match(it.flags[0], /protein, fibre/);
});
test('clamps to range', () => {
  const it = one({ grams: 99999, kcal: 99999, protein_g: 9999, kcal_high: 1e9 });
  assert.equal(it.grams, 3000); assert.equal(it.kcal, 5000); assert.equal(it.p, 500); assert.equal(it.high, 5000); assert.ok(it.flags.length);
  assert.equal(one({ grams: 0 }).grams, 1);
});
test('range always contains the estimate', () => {
  const it = one({ kcal_low: 300, kcal_high: 100 }); assert.equal(it.low, 235); assert.equal(it.high, 235);
});
test('unknown confidence is low', () => { assert.equal(one({ confidence: 'certain' }).conf, 'low'); assert.equal(one({ confidence: undefined }).conf, 'low'); });
test('macro check flags over 25%', () => {
  assert.equal(mismatch({ p: 25, c: 0, f: 0, kcal: 80 }), false);  // exactly 25%
  assert.equal(mismatch({ p: 25.5, c: 0, f: 0, kcal: 80 }), true);
  assert.equal(mismatch({ p: 1, c: 1, f: 0, kcal: 1 }), false);     // tiny difference
  assert.match(one({ kcal: 600, kcal_high: 700 }).flags[0], /do not match/);
});
test('names: control characters out, length capped, markup kept as inert text', () => {
  assert.equal(one({ name: '  a\n\u202eb\u0000 c ' }).name, 'a b c');
  assert.equal(one({ name: 'x'.repeat(500) }).name.length, 80);
  assert.equal(one({ name: { a: 1 } }).name, 'Unnamed food');
  assert.equal(one({ name: '<img src=x onerror=alert(1)>' }).name, '<img src=x onerror=alert(1)>'); // the screen escapes it
});
test('unknown and prototype keys are ignored', () => {
  const r = Photo.parse(wrap([rice]).replace('"name"', '"__proto__":{"evil":1},"id":"x","name"'));
  assert.equal(r.items[0].evil, undefined); assert.equal(r.items[0].id, undefined); assert.equal({}.evil, undefined);
});
test('scaling by weight', () => {
  const s = scale(one({}), 90); assert.equal(s.kcal, 117.5); assert.equal(s.c, 25.5); assert.equal(s.low, 95); assert.equal(s.high, 145); assert.equal(s.grams, 90);
});
test('saved entry shape', () => {
  let n = 0; const o = { date: '2026-01-05', meal: 'Dinner', via: 'api', uuid: () => 'u' + ++n, now: 'T' };
  const e = toEntry(one({}), o);
  assert.equal(e.type, 'food'); assert.equal(e.foodId, 'est:u1'); assert.equal(e.id, 'u2'); assert.equal(e.food.id, e.foodId);
  assert.equal(e.unitLabel, 'portion (180 g)'); assert.deepEqual(e.food.servings, [{ label: e.unitLabel, g: 180 }]); assert.equal(e.amount, 1);
  assert.deepEqual(e.est, { via: 'api', conf: 'medium', low: 190, high: 290 });
  assert.ok(Math.abs(e.food.per100.kcal * 1.8 - 235) < 0.1);
  assert.equal('est' in toEntry({ ...one({}), manual: true }, o), false);
});
test('request body', () => {
  const b = requestBody('AAAA', 'butter\n"}');
  assert.equal(b.model, 'claude-opus-5-6'); assert.equal(b.max_tokens, 16000); assert.equal(b.fallbacks, 'default');
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking', 'system']) assert.equal(k in b, false);
  assert.deepEqual(b.messages[0].content.map(c => c.type), ['image', 'text']); assert.equal(b.messages.length, 1);
  assert.equal(b.output_config.format.type, 'json_schema'); assert.equal(b.output_config.effort, 'medium');
});
test('schema is strict and has no numeric limits', () => {
  const it = SCHEMA.properties.items.items;
  assert.deepEqual([...it.required].sort(), Object.keys(it.properties).sort()); assert.equal(it.additionalProperties, false); assert.equal(SCHEMA.additionalProperties, false);
  assert.doesNotMatch(JSON.stringify(SCHEMA), /minimum|maximum|nullable/);
});
test('prompt', () => {
  assert.match(prompt('', false), /from me: none$/); assert.doesNotMatch(prompt('', false), /Reply with only/);
  const p = prompt('extra butter', true); assert.match(p, /from me: extra butter\n/);
  assert.equal(Photo.parse(p).items.length, 1); // the example itself is valid
});
test('API responses', () => {
  const ok = { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: wrap([rice]) }] };
  assert.equal(readResponse(ok).result.items.length, 1);
  for (const stop_reason of ['refusal', 'max_tokens', 'schema_enforcement_failed', undefined]) assert.match(readResponse({ ...ok, stop_reason }).error, /Couldn't read/);
  for (const bad of [null, {}, { stop_reason: 'end_turn' }, { stop_reason: 'end_turn', content: [] }, { stop_reason: 'end_turn', content: [null] }]) assert.ok(readResponse(bad).error);
});
test('the key never appears in error text', () => {
  const key = 'sk-ant-test-synthetic-0000000000';
  for (const s of [400, 401, 403, 404, 413, 429, 500, 529]) assert.doesNotMatch(httpError(s, `bad key ${key} and ${key}x`, key), /synthetic/);
  assert.doesNotMatch(redact('other sk-ant-other_KEY-1', ''), /other_KEY/);
  assert.match(httpError(400, 'credit balance is too low', key), /credit balance/);
  assert.match(httpError(529, '', key), /busy/i);
});
