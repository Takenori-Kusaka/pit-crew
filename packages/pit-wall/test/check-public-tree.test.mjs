// scripts/check-public-tree.py reads the whole tree of a commit (not only what is staged) and never
// prints what it matched. The secret-shaped values are built here so that this file holds none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../../scripts/check-public-tree.py', import.meta.url));
const PY = ['python3', 'python'].find((p) => /^Python 3/.test(spawnSync(p, ['--version'], { encoding: 'utf8' }).stdout ?? ''));
const skip = PY ? false : 'python 3 is not available';

const secrets = { 'runs/old/key.txt': `sk-ant-${'a1'.repeat(15)}`, 'runs/old/aws.json': `{"id":"AKIA${'A1'.repeat(8)}"}`, 'docs/pem.md': `-----BEGIN RSA ${'PRIVATE'} KEY-----` };

function repo(files) {
  const d = mkdtempSync(join(tmpdir(), 'pw-pub-'));
  const g = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: d, encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); };
  g('init', '-q', '.');
  const put = (fs) => { for (const [p, t] of Object.entries(fs)) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), `${t}\n`); } g('add', '-A'); g('commit', '-q', '-m', 'c'); };
  put(files);
  return { d, put, home: mkdtempSync(join(tmpdir(), 'pw-home-')) };
}
const run = (r, ...a) => spawnSync(PY, [SCRIPT, ...a], { cwd: r.d, encoding: 'utf8', env: { ...process.env, HOME: r.home, USERPROFILE: r.home } });

test('a clean tree passes, and what was not checked is named', { skip }, () => {
  const r = run(repo({ 'a.md': 'hello' }), '--no-identifiers', 'HEAD');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /NOT checked: identifier values/);
  assert.match(r.stdout, /NOT checked: the subscription token/);
});

test('a secret committed earlier is found in the whole tree; the output has its path and not its value', { skip }, () => {
  for (const [path, value] of Object.entries(secrets)) {
    const r = repo({ [path]: value });
    r.put({ 'later.md': 'a commit that does not touch it' });
    const c = run(r, '--no-identifiers', 'HEAD');
    assert.equal(c.status, 1, path);
    assert.ok(c.stdout.includes(path), c.stdout);
    assert.equal((c.stdout + c.stderr).includes(value), false);
  }
});

test('the token file is searched for by value; without collected identifiers the default run stops', { skip }, () => {
  const r = repo({ 'notes.md': 'before opaque-token-value-0123456789 after' });
  mkdirSync(join(r.home, '.config/pit-wall'), { recursive: true });
  writeFileSync(join(r.home, '.config/pit-wall/oauth-token'), 'opaque-token-value-0123456789\n');
  const c = run(r, '--no-identifiers', 'HEAD');
  assert.equal(c.status, 1);
  assert.match(c.stdout, /1 {2}subscription token/);
  assert.equal(c.stdout.includes('0123456789'), false);
  assert.equal(run(r, 'HEAD').status, 1);
  assert.match(run(r, 'HEAD').stderr, /is missing/);
  assert.notEqual(run(r, '--no-identifiers', 'no-such-tree').status, 0);
});

test('the whole tree is checked from a subdirectory too; outside a repository nothing is claimed', { skip }, () => {
  const r = repo({ 'runs/old/key.txt': secrets['runs/old/key.txt'], 'packages/a.md': 'hello' });
  assert.equal(run({ ...r, d: join(r.d, 'packages') }, '--no-identifiers', 'HEAD').status, 1);
  const out = run({ d: mkdtempSync(join(tmpdir(), 'pw-none-')), home: r.home }, '--no-identifiers', 'HEAD');
  assert.match(out.stderr, /nothing was checked/);
  assert.notEqual(out.status, 0);
});
