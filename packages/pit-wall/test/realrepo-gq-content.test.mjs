// The guard for owner decision 3 (plan 34 §9 instrument 9): a tracked file that carries the
// subject repository's lines stops the check; pointers, hashes and this repository's own lines do not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findHits, keysOf, lineKey, pointerCommits, readTextInputs, scanRepo, subjectHashes, textInputs, textKeys } from '../src/realrepo/gq-content.mjs';

const CLI = fileURLToPath(new URL('../src/gates.mjs', import.meta.url));
const g = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout.trim(); };
const put = (root, files) => { for (const [p, t] of Object.entries(files)) { mkdirSync(join(root, p, '..'), { recursive: true }); writeFileSync(join(root, p), t); } };
const SUBJECT_LINE = 'export function memberPriceInCents(amount: number): number {';
const SHARED_LINE = "import assert from 'node:assert/strict';";
const ISSUE_LINE = 'The member price is rounded up instead of down when the amount ends in 5.';

function setup() {
  const subject = mkdtempSync(join(tmpdir(), 'pw-gqs-'));
  g(subject, 'init', '-q', '.');
  put(subject, { 'src/price.ts': `${SHARED_LINE}\n${SUBJECT_LINE}\n  return 1;\n}\n`, 'img.bin': Buffer.from([0, 1, 2, 3]) });
  g(subject, 'add', '-A'); g(subject, 'commit', '-q', '-m', 'c1');
  const c1 = g(subject, 'rev-parse', 'HEAD');
  const texts = mkdtempSync(join(tmpdir(), 'pw-gqt-'));
  put(texts, { 't1/instruction.md': `# Bug\n${ISSUE_LINE}\n` });
  const repo = mkdtempSync(join(tmpdir(), 'pw-gqr-'));
  g(repo, 'init', '-q', '.');
  put(repo, { 'packages/a.mjs': `${SHARED_LINE}\nexport const mine = 'a line of this repository, long enough to count';\n`, 'docs/plan.md': 'plan\n', '.gitignore': 'local/\n' });
  g(repo, 'add', '-A'); g(repo, 'commit', '-q', '-m', 'base');
  return { subject, c1, texts, repo, base: g(repo, 'rev-parse', 'HEAD') };
}
const scan = (s, extra = {}) => scanRepo({ repo: s.repo, subjectKeys: subjectHashes({ subject: s.subject, commits: [s.c1], texts: s.texts }).keys, base: s.base, ...extra });

test('a line counts from 30 characters without whitespace, whatever its spacing', () => {
  assert.equal(lineKey('const a = 1;'), null);
  assert.equal(lineKey('x'.repeat(29)), null);
  assert.ok(lineKey('x'.repeat(30)));
  assert.equal(lineKey(`  ${SUBJECT_LINE}  `), lineKey(SUBJECT_LINE.replace(/ /g, '\t ')));
  assert.equal(keysOf(`${SUBJECT_LINE}\nshort\n${SHARED_LINE}`).size, 2);
});

test('pointers pass; a copied source line, test line or issue sentence stops, in new and in modified files', () => {
  const s = setup();
  put(s.repo, { 'experiments/task.json': JSON.stringify({ repo: 'o/r', prefix_commit: s.c1, hidden_checks: ['tests/unit/price.test.ts'], sha256: 'a'.repeat(64) }, null, 1), 'packages/b.mjs': `${SHARED_LINE}\nexport const b = 'another line of this repository, long enough';\n` });
  assert.deepEqual(scan(s).hits, []); // pointers and a line this repository already had
  put(s.repo, { 'experiments/leak.md': `as the source says:\n    ${SUBJECT_LINE}\n` });
  put(s.repo, { 'docs/plan.md': `plan\n${ISSUE_LINE}\n` }); // a tracked file, modified
  const r = scan(s);
  assert.deepEqual(r.hits.map((h) => [h.path, h.line]).sort(), [['docs/plan.md', 2], ['experiments/leak.md', 2]]);
  assert.equal(JSON.stringify(r.hits).includes('memberPrice'), false); // the report carries positions and hashes, not text
  // The allow list (hashes, reviewed) lets a generic line through.
  assert.deepEqual(scan(s, { allow: new Set([lineKey(SUBJECT_LINE), lineKey(ISSUE_LINE)]) }).hits, []);
});

test('ignored paths are not scanned; --all covers files outside the change', () => {
  const s = setup();
  put(s.repo, { 'local/exp/tree/src/price.ts': `${SUBJECT_LINE}\n` }); // git-ignored: the place for the content
  assert.deepEqual(scan(s).hits, []);
  put(s.repo, { 'old/copied.ts': `${SUBJECT_LINE}\n` });
  g(s.repo, 'add', '-A'); g(s.repo, 'commit', '-q', '-m', 'leak committed');
  const head = g(s.repo, 'rev-parse', 'HEAD');
  assert.deepEqual(scanRepo({ repo: s.repo, subjectKeys: subjectHashes({ subject: s.subject, commits: [s.c1] }).keys, base: head }).hits, []); // nothing changed since
  assert.deepEqual(scanRepo({ repo: s.repo, subjectKeys: subjectHashes({ subject: s.subject, commits: [s.c1] }).keys, base: s.base, all: true }).hits.map((h) => h.path), ['old/copied.ts']);
});

test('CLI: exit 0 clean, 1 on a hit, 1 when the clone is missing (cannot check is not a pass)', () => {
  const s = setup();
  put(s.repo, { 'experiments/exp48/no-gq-content.json': JSON.stringify({ base: s.base, subject: s.subject, texts: s.texts, commits: [s.c1], pointers: 'experiments/exp48', allow: [] }) });
  const run = (...a) => spawnSync(process.execPath, [CLI, 'no-gq-content', '--repo', s.repo, ...a], { encoding: 'utf8' });
  assert.equal(run().status, 0, run().stdout + run().stderr);
  assert.match(run().stdout, /no-gq-content: ok/);
  put(s.repo, { 'experiments/exp48/note.md': `${ISSUE_LINE}\n` });
  const bad = run();
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /experiments\/exp48\/note\.md: 1 line/);
  assert.equal(bad.stdout.includes('rounded up'), false);
  // An allow entry counts only once a reviewer has signed it.
  const cfgFile = join(s.repo, 'experiments/exp48/no-gq-content.json');
  const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
  writeFileSync(cfgFile, JSON.stringify({ ...cfg, allow: [{ key: lineKey(ISSUE_LINE), reason: 'x', reviewed_by: null }] }));
  assert.equal(run().status, 1);
  assert.match(run().stdout, /proposed but not reviewed/);
  writeFileSync(cfgFile, JSON.stringify({ ...cfg, allow: [{ key: lineKey(ISSUE_LINE), reason: 'x', reviewed_by: 'reviewer' }] }));
  assert.equal(run().status, 0);
  assert.equal(run('--subject', join(s.subject, 'nowhere')).status, 1);
  assert.match(run('--subject', join(s.subject, 'nowhere')).stdout, /cannot check/);
});

test('commit ids in pointer files are picked up, so their trees are compared too', () => {
  const d = mkdtempSync(join(tmpdir(), 'pw-ptr-'));
  put(d, { 'tasks/a.json': JSON.stringify({ prefix_commit: 'a'.repeat(40), reference_commit: 'b'.repeat(40), other: 'c'.repeat(40) }) });
  assert.deepEqual(pointerCommits(d).sort(), ['a'.repeat(40), 'b'.repeat(40)]);
  assert.deepEqual(findHits('short\n', new Set(['x'])), []);
});

// G4.partial open item (review 12.5): the issue cache and the gh snapshots are JSON; an issue body
// is one JSON string there, and a missing text input used to be read as "no texts" (a pass on nothing).
test('texts: a body inside a JSON string is hashed line by line; only the matching files of an input are read', () => {
  const s = setup();
  const BODY_LINE = 'Steps to reproduce: open the member page twice within the same minute.';
  put(s.texts, { 'cache/issues.json': JSON.stringify([{ number: 7, title: 'short', body: `intro\n${BODY_LINE}\r\nend` }]), 'build/v01/tree-abc/pitwall-gh/snapshot.json': JSON.stringify({ issues: { 7: { body: `x\n${SUBJECT_LINE} // quoted in a snapshot only\n` } } }), 'build/v01/package.json': JSON.stringify({ description: 'a string of a build context that is not a snapshot at all' }) });
  const keys = textKeys('issues.json', readFileSync(join(s.texts, 'cache/issues.json'), 'utf8'));
  assert.ok(keys.has(lineKey(BODY_LINE)));
  assert.equal(textKeys('issues.md', readFileSync(join(s.texts, 'cache/issues.json'), 'utf8')).has(lineKey(BODY_LINE)), false); // as plain lines it is not found
  const inputs = textInputs([join(s.texts, 'cache'), { path: join(s.texts, 'build'), match: 'pitwall-gh/snapshot[.]json$' }]);
  const read = readTextInputs(inputs);
  assert.deepEqual(read.files.map((f) => basename(f)).sort(), ['issues.json', 'snapshot.json']);
  const sub = subjectHashes({ subject: s.subject, commits: [s.c1], texts: inputs });
  assert.ok(sub.keys.has(lineKey(BODY_LINE)));
  assert.ok(sub.keys.has(lineKey(`${SUBJECT_LINE} // quoted in a snapshot only`)));
  assert.equal(sub.keys.has(lineKey('a string of a build context that is not a snapshot at all')), false);
  put(s.repo, { 'docs/quote.md': `> ${BODY_LINE}\n${BODY_LINE}\n` });
  assert.deepEqual(scanRepo({ repo: s.repo, subjectKeys: sub.keys, base: s.base }).hits.map((h) => [h.path, h.line]), [['docs/quote.md', 2]]);
});

test('CLI: a missing or empty text input stops the check (fail closed); an optional one is named as not checked', () => {
  const s = setup();
  const cfgFile = 'experiments/exp48/no-gq-content.json';
  const cfg = (texts, extra = {}) => put(s.repo, { [cfgFile]: JSON.stringify({ base: s.base, subject: s.subject, texts, commits: [s.c1], pointers: 'experiments/exp48', allow: [], ...extra }) });
  const run = (...a) => spawnSync(process.execPath, [CLI, 'no-gq-content', '--repo', s.repo, ...a], { encoding: 'utf8' });
  const gone = join(s.texts, 'no-such-dir'), empty = join(s.texts, 'empty');
  mkdirSync(empty);
  cfg([s.texts, gone]);
  assert.equal(run().status, 1);
  assert.match(run().stdout, /STOP — local text input\(s\) missing or empty: .*no-such-dir/);
  cfg([s.texts, empty]);
  assert.equal(run().status, 1, 'a directory without a text file is the same as a missing one');
  cfg(gone); // the old single-string form
  assert.equal(run().status, 1);
  put(s.repo, { [cfgFile]: JSON.stringify({ base: s.base, subject: s.subject, commits: [s.c1], allow: [] }) }); // no texts key: the default path, which is not there
  assert.equal(run().status, 1);
  cfg([s.texts], { texts_optional: [gone] });
  const ok = run();
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /optional text input not present, NOT checked: .*no-such-dir/);
  assert.equal(run('--texts', gone).status, 1); // --texts replaces the list and is checked too
});

// Issue #69: the ways a record carries a source line without it being a line of the file.
test('planted subject lines are found in a JSONL transcript, a patch, a numbered view and a nested JSON string', () => {
  const s = setup();
  const source = `${SHARED_LINE}\n${SUBJECT_LINE}\n  return 1;\n}\n`;
  const read = (content) => JSON.stringify({ type: 'tool_result', content });
  put(s.repo, {
    'runs/a/session.jsonl': `${read('nothing here')}\n${read(source)}\n`,
    'runs/a/one-line.jsonl': `${JSON.stringify({ old_string: SUBJECT_LINE })}\n`,
    'runs/a/nested.jsonl': `${read(JSON.stringify({ stdout: source }))}\n`,
    'runs/a/fix.patch': `--- a/src/price.ts\n+++ b/src/price.ts\n@@ -1 +1 @@\n-${SUBJECT_LINE}\n+ x\n`,
    'runs/a/merge.diff': `++${SUBJECT_LINE}\n`,
    'runs/a/view.md': `     2\t${SUBJECT_LINE}\n`,
    'runs/a/quoted.md': `the record says ${read(source)}\n`,
  });
  assert.deepEqual(scan(s).hits.map((h) => `${h.path}:${h.line}`).sort(), ['runs/a/fix.patch:4', 'runs/a/merge.diff:1', 'runs/a/nested.jsonl:1', 'runs/a/one-line.jsonl:1', 'runs/a/quoted.md:1', 'runs/a/session.jsonl:2', 'runs/a/view.md:1']);
  assert.equal(JSON.stringify(scan(s).hits).includes('memberPrice'), false);
});

test('a path in a JSON string is a pointer, and a line this repository has is known in its decoded form too', () => {
  const s = setup();
  const path = 'tests/unit/a-long-enough-directory/member-price.test.ts';
  put(s.texts, { 'cache/files.json': JSON.stringify([{ files: [path] }]) });
  put(s.repo, { 'experiments/task.json': JSON.stringify({ hidden_checks: [path] }), 'runs/a.jsonl': `${JSON.stringify({ content: `${SHARED_LINE}\n` })}\n` });
  assert.deepEqual(scan(s).hits, []);
});

test('a file too large to compare is named and stops the check; it is not read as clean', () => {
  const s = setup();
  put(s.repo, { 'runs/big.jsonl': `${'x'.repeat(2000)}\n`, 'runs/blob.bin': Buffer.from([0, 1]) });
  const r = scan(s, { maxBytes: 1000 });
  assert.deepEqual([r.tooLarge, r.binary, r.hits], [['runs/big.jsonl'], ['runs/blob.bin'], []]);
  put(s.repo, { 'experiments/exp48/no-gq-content.json': JSON.stringify({ base: s.base, subject: s.subject, texts: s.texts, commits: [s.c1], allow: [] }), 'runs/big.jsonl': 'x\n'.repeat(5 << 20) });
  const c = spawnSync(process.execPath, [CLI, 'no-gq-content', '--repo', s.repo], { encoding: 'utf8' });
  assert.equal(c.status, 1);
  assert.match(c.stdout, /too large to compare: runs\/big\.jsonl/);
  assert.equal(c.stdout.includes('no-gq-content: ok'), false);
});

test('--public reports a subject line its own file already had at the base; only baselinePaths excuse a line', () => {
  const s = setup();
  put(s.repo, { 'runs/old/skill.md': `${SUBJECT_LINE}\n` });
  g(s.repo, 'add', '-A'); g(s.repo, 'commit', '-q', '-m', 'an old record');
  const base = g(s.repo, 'rev-parse', 'HEAD');
  const keys = subjectHashes({ subject: s.subject, commits: [s.c1] }).keys;
  assert.deepEqual(scanRepo({ repo: s.repo, subjectKeys: keys, base, all: true }).hits, []);
  assert.deepEqual(scanRepo({ repo: s.repo, subjectKeys: keys, base, publicScan: true }).hits.map((h) => h.path), ['runs/old/skill.md']);
  put(s.repo, { 'experiments/exp48/no-gq-content.json': JSON.stringify({ base, subject: s.subject, texts: s.texts, commits: [s.c1], pointers: ['experiments/exp48', 'gates'], allow: [] }) });
  const run = (...a) => spawnSync(process.execPath, [CLI, 'no-gq-content', '--repo', s.repo, ...a], { encoding: 'utf8' });
  assert.deepEqual([run('--all').status, run('--public').status], [0, 1]);
  const gone = run('--base', 'f'.repeat(40));
  assert.equal(gone.status, 1);
  assert.match(gone.stdout, /base commit f+ is not in this repository; cannot check/);
});

test('a subject line is found in the forms search results and cut-off records give it', () => {
  const L = '  const total = addPoints(user.points, bonus.points);', W = 'expect(result.totalPoints).toBe(1200);';
  const keys = new Set([lineKey(L), lineKey(W)]);
  const n = (t) => findHits(t, keys).length;
  for (const t of [`src/a.ts:12:${L}`, `src/a.ts:12:3:${L}`, `src/a.ts-12-${L}`, `12\t+${L}`, `+12\t${L}`, JSON.stringify({ out: `x\nsrc/a.ts:12:${L}` }),
    JSON.stringify({ o: `a\n${L}\nmore` }).slice(0, -6), JSON.stringify({ o: W }), `quoted: ${JSON.stringify(L)}`]) assert.equal(n(t), 1, t);
  // pointers stay allowed even when the subject has the same text as a line
  const P = ['src/routes/(parent)/admin/[id]/points/+page.svelte', '0123456789abcdef0123456789abcdef01234567'];
  assert.equal(findHits(JSON.stringify(P), new Set(P.map(lineKey))).length, 0);
});
