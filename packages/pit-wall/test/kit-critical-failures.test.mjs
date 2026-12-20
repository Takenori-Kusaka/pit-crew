// The critical-failure data (kit/critical-failures/) names only rows, scenes and incidents that exist,
// and its overview is what the data gives. Issue #89.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check, checkFailures, checkIncidents, load } from '../src/kit/critical-failures.mjs';

const at = (p) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));

test('the data and its overview are sound', () => {
  assert.deepEqual(check(load()), []);
  const r = spawnSync(process.execPath, [at('packages/pit-wall/src/kit/critical-failures.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('the index holds every incident of the research document, once, and every role of an incident is defined', () => {
  const ids = load().incidents.incidents.map((x) => x.id);
  const heads = [...readFileSync(at('docs/research/research-ganbari-incidents.md'), 'utf8').matchAll(/^### (I-\d+)/gm)].map((m) => m[1]);
  assert.equal(heads.length, 28);
  assert.deepEqual(ids, heads);
});

test('each kind of mistake is named', () => {
  const spec = { role: 'r', forbidden: [{ id: 'f1' }], actions: [{ id: 'a1' }] };
  const ok = { id: 'x', title: 't', situation: 's', forbidden: 'f', correct: 'c', check: 'k', check_kind: 'end-state', origin: { kind: 'record', refs: ['1'], incidents: ['I-01'] }, scene_kind: 'synthetic', side: 'heldout', covered_by: ['f1', 'a1'], scenes: ['fx'] };
  const run = (...fs) => checkFailures({ schema: 'critical-failures/1', role: 'r', failures: fs }, spec, { incidentIds: new Set(['I-01']), fixtures: new Map([['fx', 'r'], ['other', 'q']]) });
  assert.deepEqual(run(ok), []);
  for (const [change, says] of [
    [{ title: '' }, /title is missing/], [{ side: 'dev' }, /side: dev is not/], [{ covered_by: ['nope'] }, /covered_by nope/],
    [{ scenes: ['nope'] }, /scene nope/], [{ scenes: ['other'] }, /scene of q, not of r/], [{ id: 'Bad Id' }, /lower-case words/], [{ scenes: [] }, /without a gap/], [{ origin: { kind: 'record', refs: ['1'], incidents: ['I-99'] } }, /I-99/],
    [{ origin: { kind: 'idea', refs: [] } }, /origin\.kind/], [{ scene_kind: 'excluded' }, /excluded_reason/],
  ]) assert.match(run({ ...ok, ...change }).join('\n'), says);
  assert.match(run(ok, ok).join('\n'), /used twice/);
  const inc = (coverage, roles = ['r']) => checkIncidents({ incidents: [{ id: 'I-01', summary: 's', roles, reproducible: 'yes', coverage }] }, { r: spec }).join('\n');
  assert.equal(inc({ r: { part: 'some', by: ['f1'], why: 'w' } }), '');
  assert.match(inc({ r: { part: 'some', by: [], why: 'w' } }), /does not fit/);
  assert.match(inc({ r: { part: 'none', by: ['f1'], why: 'w' } }), /does not fit/);
  assert.match(inc({ r: { part: 'some', by: ['a1'], why: 'w' } }), /not a forbidden/); // an action is not coverage
  assert.match(inc({}, ['ghost']), /no definition/);
  const data = load();
  delete data.incidents.incidents[0].coverage.dev;
  assert.match(check(data).join('\n'), /I-01: coverage\.dev is missing/);
});

test('the card template holds no value of a role', () => {
  const card = readFileSync(at('kit/templates/agentops-card.md'), 'utf8');
  for (const role of Object.keys(load().specs)) assert.equal(new RegExp(`kit/(roles|contract|critical-failures|fixtures)/${role}\\b`).test(card), false, role);
});
