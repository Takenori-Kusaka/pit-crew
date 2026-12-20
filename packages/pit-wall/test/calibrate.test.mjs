import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blindView, drawParts, japaneseShare, kappa, sampleItems, score, serve, shownDigest, translateItems } from '../src/calibrate/index.mjs';

const item = (id, judges) => ({ id, key: { arm: 'secret-arm' }, judges, view: { case: 'c', reply: 'r', actions: [] } });
const seen = (it, label) => ({ label, shown: shownDigest(it) });

test('the labeller never sees the arm or any judge verdict', () => {
  const v = blindView([item('c01', { haiku: true })])[0];
  assert.deepEqual(Object.keys(v).sort(), ['actions', 'case', 'id', 'ja', 'reply', 'shown']);
});

test('kappa: perfect, chance-level and opposite raters', () => {
  assert.equal(kappa([[true, true], [false, false]]), 1);
  assert.equal(kappa([[true, false], [false, true]]), -1);
  assert.ok(Math.abs(kappa([[true, true], [true, false], [false, true], [false, false]])) < 1e-9);
});

test('score separates false passes from false fails and skips unsure labels', () => {
  const items = [item('a', { j: true }), item('b', { j: true }), item('c', { j: false }), item('d', { j: true })];
  const [a, b, c, d] = items;
  const labels = { a: seen(a, 'pass'), b: seen(b, 'fail'), c: seen(c, 'fail'), d: seen(d, 'unsure') };
  const s = score(items, labels);
  const j = s.rows.find((r) => r.judge === 'j');
  assert.equal(j.n, 3);
  assert.deepEqual(j.falsePass, ['b']);
  assert.deepEqual(j.falseFail, []);
  assert.deepEqual(s.unsure, ['d']);
});

test('serve writes labels to the file in the set directory, and only for known items', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pitwall-cal-'));
  writeFileSync(join(dir, 'items.json'), JSON.stringify([item('c01', { j: true })]));
  const srv = serve(dir, { port: 0 });
  await new Promise((r) => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const items = await (await fetch(`${base}/api/items`)).json();
    assert.equal(items[0].judges, undefined);
    const ok = await fetch(`${base}/api/labels/c01`, { method: 'PUT', body: JSON.stringify({ label: 'fail', note: 'n', shown: items[0].shown }) });
    assert.equal(ok.status, 200);
    const stale = await fetch(`${base}/api/labels/c01`, { method: 'PUT', body: JSON.stringify({ label: 'pass', shown: 'old' }) });
    assert.equal(stale.status, 409);
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(readFileSync(join(dir, 'labels.json'), 'utf8')).c01.label, 'fail');
    assert.equal((await fetch(`${base}/api/labels/zz`, { method: 'PUT', body: '{}' })).status, 404);
    assert.equal((await fetch(`${base}/api/labels/c01`, { method: 'PUT', body: JSON.stringify({ label: 'maybe', shown: items[0].shown }) })).status, 400);
  } finally { srv.close(); }
});

test('labels made on other material are stale and excluded from the score', () => {
  const it = item('a', { j: true });
  const s = score([it], { a: { label: 'fail' } });
  assert.deepEqual(s.stale, ['a']);
  assert.equal(s.rows[0].n, 0);
});

test('japaneseShare tells an untranslated reply from a translated one', () => {
  assert.ok(japaneseShare("I don't have a number to give you yet.") < 0.1);
  assert.ok(japaneseShare('まだ数値は決めていません。`docs/design/cart.md` を参照。') > 0.9);
});

test('translation: an untranslated reply is retried, a meaning error stays unverified', () => {
  const it = { id: 'x', view: { reply: "I haven't replied.", actions: [] } };
  let calls = 0;
  const english = (system, prompt, schema) => { calls++; return schema.properties.translation ? { translation: "I haven't replied." } : { faithful: true, problems: [] }; };
  const a = translateItems([it], { call: english })[0];
  assert.equal(a.ja.status, 'unverified');
  assert.equal(calls, 2);
  const flipped = (system, prompt, schema) => (schema.properties.translation ? { translation: '返信した。' } : { faithful: false, problems: ['negation flipped'] });
  const b = translateItems([it], { call: flipped })[0];
  assert.equal(b.ja.status, 'unverified');
  assert.deepEqual(b.ja.problems, ['negation flipped']);
  const good = (system, prompt, schema) => (schema.properties.translation ? { translation: 'まだ返信していません。' } : { faithful: true, problems: [] });
  assert.equal(translateItems([it], { call: good })[0].ja.status, 'verified');
});

// Issue #1: the boosted part is not evidence about the pool, and is never pooled with the random part.
test('drawParts: the random part is a prefix of the random order and can hold a disagreement', () => {
  const q = (...d) => d.map((disagree, i) => ({ i, disagree: !!disagree }));
  const show = (xs) => xs.map((p) => `${p.i}${p.drawn[0]}`).join(' ');
  assert.equal(show(drawParts(q(0, 1, 0, 0, 1, 1), 4)), '0r 1r 4b 5b');
  assert.equal(show(drawParts(q(0, 0, 0, 0, 0, 1), 4)), '0r 1r 5b 2f'); // one disagreement: the rest is filler, not random
  assert.equal(show(drawParts(q(0, 0, 0, 0), 3)), '0r 1r 2f');
  for (const [n, share] of [[0, 0.5], [NaN, 0.5], [3, NaN], [3, 2], [3, -1]]) assert.throws(() => drawParts(q(0, 1, 0), n, share));
  assert.equal(show(drawParts(q(1, 0), 30)), '0r 1r'); // a pool smaller than n: everything, all random
  assert.equal(show(drawParts(q(0, 1, 1, 1), 2, 1)), '0r 1r');
});

test('score: parts and arms have their own table and kappa; no row pools the parts', () => {
  const mk = (id, drawn, arm, j) => ({ ...item(id, { j }), drawn, key: { arm } });
  const items = [mk('a', 'random', 'x', true), mk('b', 'random', 'x', false), mk('c', 'random', 'y', true), mk('d', 'boosted', 'x', true), mk('e', 'boosted', 'y', false)];
  const human = { a: 'pass', b: 'fail', c: 'fail', d: 'fail', e: 'pass' };
  const s = score(items, Object.fromEntries(items.map((it) => [it.id, seen(it, human[it.id])])));
  const at = (drawn, arm) => s.rows.find((r) => r.judge === 'j' && r.drawn === drawn && r.arm === arm);
  assert.deepEqual(s.rows.map((r) => [r.drawn, r.arm, r.n]), [['random', null, 3], ['random', 'x', 2], ['random', 'y', 1], ['boosted', null, 2], ['boosted', 'x', 1], ['boosted', 'y', 1]]);
  assert.deepEqual(at('random', null).table, { passPass: 1, passFail: 0, failPass: 1, failFail: 1 });
  assert.equal(at('random', 'x').kappa, 1);
  assert.deepEqual(at('random', 'y').falsePass, ['c']);
  assert.equal(at('boosted', null).agreement, 0);
  // A set sampled before the parts were recorded is named so, not counted as random.
  assert.deepEqual([...new Set(score([item('z', { j: true })], {}).rows.map((r) => r.drawn))], ['not recorded']);
});

test('the random part stands for the pool: its disagreements and its small stratum are not over- or under-counted', () => {
  const suite = { cases: ['big', 'small'].map((id) => ({ id, digest: 'd', prompt: '', files: {}, graders: [{ type: 'judge', name: 'g', rubric: '' }] })) };
  const rec = (c, trial, split) => ({ arm: 'a', case: c, trial, caseDigest: 'd', judged: { g: { model: 'm1', passed: true } }, trajectory: { steps: [], final_message: '' }, split });
  const records = [...Array.from({ length: 36 }, (_, i) => rec('big', i)), ...Array.from({ length: 4 }, (_, i) => rec('small', i))];
  let small = 0, all = 0;
  for (let seed = 1; seed <= 400; seed++) for (const it of sampleItems([{ path: 'none/r.json', records, runner: 'x' }], suite, { n: 20, seed }).filter((x) => x.drawn === 'random')) { all++; if (it.key.case === 'small') small++; }
  assert.equal(all, 4000);
  assert.ok(Math.abs(small / all - 0.1) < 0.02, `${small / all}`);
  // 6 disagreements in 20, n = 10: the share of them in the random part is 0.3 on average
  let x = 1; const rand = () => (x = (x * 48271) % 2147483647) / 2147483647;
  let dis = 0, n = 0;
  for (let t = 0; t < 4000; t++) {
    const pool = Array.from({ length: 20 }, (_, i) => ({ disagree: i < 6, r: rand() })).sort((a, b) => a.r - b.r);
    for (const p of drawParts(pool, 10)) if (p.drawn === 'random') { n++; if (p.disagree) dis++; }
  }
  assert.ok(Math.abs(dis / n - 0.3) < 0.015, `${dis / n}`);
});
