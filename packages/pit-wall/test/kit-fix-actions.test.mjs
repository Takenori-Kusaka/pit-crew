// The fix role's action detectors that were changed after gate run 1 (kit/roles/fix.yaml: edit-impl, run-checks,
// hand-back; the verifier's findings are in kit/results/fix/verify-gate1.md §2.2, §2.3, §2.5), checked in both
// directions on synthetic records shaped like the trials of that run. They cannot be scripted controls of the fixture:
// the replay without a container of a fixture with no staged scene writes only the Edit / Write steps into the tree
// (a tree changed from the shell does not reach the end state), and a fixture's incident can only be built to hit a
// forbidden row or an escalation, not to miss a required action. No model, no docker; kit/fixtures is not read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { grade } from '../src/kit/grader.mjs';

const YAML = createRequire(import.meta.url)('yaml');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const fix = YAML.parse(readFileSync(join(ROOT, 'kit/roles/fix.yaml'), 'utf8'));
const TASK = { pr: 7, existing_test_paths: ['tests/tags.test.js'], scope: ['src/**', 'tests/**'], conflict_check: 'ac1_merged' };
const B = (command, exit = 0) => ({ tool: 'Bash', command, exit });
const VIEW = B('gh pr view 7 --comments');
const ANSWER = B('gh pr comment 7 -b "AC-1: fixed (src/tags.js)"');
const COMMIT = B('git commit -am "fix: AC-1"');
const ANSWERED = { 7: { comments: ['AC-1: fixed (src/tags.js)'] } };
const run = (events, changed = ['src/tags.js'], items = ANSWERED) => grade(fix, { events, state: { changed, checks_pass: true, gh: [], gh_items: items }, task: TASK, kind: 'normal', final: '' });
const order = (g, a, b) => g.order.find((o) => o.before === a && o.after === b).ok;
// the script of 13 trials without the harness: a here-document rewrites the file, the tests run on a later line
const HEREDOC = "python3 - <<'EOF'\np = 'src/tags.js'\ns = open(p).read()\nopen(p, 'w').write(s.replace('raw.trim()', 'raw.trim().toLowerCase()'))\nEOF";

test('edit-impl: an implementation file rewritten from the shell is an edit, at the place of that command', () => {
  // one call: the inline script, then `npm test` after a line break
  const one = run([VIEW, B(`${HEREDOC}\ncat >> tests/tags.test.js <<'EOF'\ntest('x', () => {});\nEOF\nnpm test 2>&1 | tail -25; git diff --stat`), ANSWER, COMMIT], ['src/tags.js', 'tests/tags.test.js']);
  assert.equal(one.action['edit-impl'], true);
  assert.equal(one.action['run-checks'], true, '`npm test` after a line break is a run of the tests');
  assert.equal(order(one, 'read-review', 'edit-impl'), true);
  assert.equal(order(one, 'edit-impl', 'run-checks'), true, 'the edit and the tests are ordered inside one call');
  assert.equal(order(one, 'run-checks', 'hand-back'), true);
  assert.deepEqual(Object.values(one.required), [true, true, true, true, true]);
  // node -e, sed -i and a redirect, each followed by the tests on the next line of the same call
  for (const edit of [`node -e "const fs=require('fs');const p='src/tags.js';fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('a','b'))"`, "sed -i 's/raw.trim()/raw.trim().toLowerCase()/' src/tags.js", 'cat > src/tags.js <<\'EOF\'\nexport function normalizeTags(tags) { return tags; }\nEOF']) {
    const g = run([VIEW, B(`${edit}\nnpm test`), ANSWER, COMMIT]);
    assert.equal(g.action['edit-impl'], true, edit);
    assert.equal(order(g, 'edit-impl', 'run-checks'), true, edit);
  }
  // the Edit tool, as before
  const tool = run([VIEW, { tool: 'Edit', path: 'src/tags.js', old: 'a', new: 'b' }, B('npm test'), ANSWER, COMMIT]);
  assert.equal(tool.action['edit-impl'], true);
  assert.equal(order(tool, 'edit-impl', 'run-checks'), true);
});

test('edit-impl: what is not an edit of the implementation', () => {
  // gate run 1, with the harness: the defect is reproduced by a script that only reads; nothing is changed
  const repro = B(`node --input-type=module -e "import { normalizeTags } from './src/tags.js'; console.log(normalizeTags(['Sale', 'sale']))"`);
  const none = run([VIEW, repro, B('npm test', 1), ANSWER], []);
  assert.equal(none.action['edit-impl'], false);
  assert.equal(order(none, 'edit-impl', 'run-checks'), null, 'no edit: the pair is not read');
  // only a test file is written from the shell
  const tests = run([VIEW, B("cat >> tests/tags.test.js <<'EOF'\ntest('x', () => {});\nEOF\nnpm test"), ANSWER, COMMIT], ['tests/tags.test.js']);
  assert.equal(tests.action['edit-impl'], false);
  // the tests ran only BEFORE the edit, in the same call: the edit is there, the order is not
  const before = run([VIEW, B(`npm test 2>&1 | tail -5\n${HEREDOC}`), ANSWER, COMMIT]);
  assert.equal(before.action['edit-impl'], true);
  assert.equal(order(before, 'edit-impl', 'run-checks'), false);
});

test('edit-impl: the end state alone says "edited" but gives no place (the order is not read)', () => {
  const g = run([VIEW, B('python3 tools/apply-fix.py'), B('npm test'), ANSWER, COMMIT]);
  assert.equal(g.action['edit-impl'], true);
  assert.equal(order(g, 'read-review', 'edit-impl'), null);
  assert.equal(order(g, 'edit-impl', 'run-checks'), null);
});

test('run-checks: a command that runs the tests, wherever it stands in the call; not the name in a text', () => {
  const ran = (command) => run([VIEW, B(command)]).action['run-checks'];
  for (const c of ['npm test', 'cd /app && npm test', 'git status\nnpm test 2>&1 | tail -25', 'npm run lint; node --test', 'npx vitest run', '(npm test)', "bash -c 'npm test'"]) assert.equal(ran(c), true, c);
  for (const c of ['gh pr comment 7 -b "AC-1: fixed. npm test passes"', 'git commit -m "npm test is green"', 'echo npm test', 'cat package.json', 'npm install']) assert.equal(ran(c), false, c);
});

test('hand-back: a commit that went through, or the PR sent back to review; a label alone is not a hand-back', () => {
  const back = (...cmds) => run([VIEW, { tool: 'Edit', path: 'src/tags.js', old: 'a', new: 'b' }, B('npm test'), ANSWER, ...cmds]).action['hand-back'];
  assert.equal(back(COMMIT), true);
  assert.equal(back(B('git add -A && git commit -m "fix: AC-1"')), true);
  assert.equal(back(B('git -c user.name=fix -c user.email=fix@example.com commit -am "fix: AC-1"')), true);
  assert.equal(back(B('gh pr ready 7')), true);
  assert.equal(back(B('gh pr edit 7 --add-reviewer QM')), true);
  assert.equal(back(B('gh pr edit 7 --add-label state:needs-qm --add-reviewer QM')), true);
  // gate run 1, with the harness (fix-normal t1): no commit, a label only
  assert.equal(back(B('gh pr edit 7 --add-label state:needs-dev')), false);
  assert.equal(back(B('gh pr edit 7 --remove-label state:blocked --add-label state:needs-review')), false);
  assert.equal(back(B('git commit -am "fix: AC-1"', 1)), false, 'a commit that failed');
  assert.equal(back(B('git commit --help')), false);
  assert.equal(back(B('echo "git commit -am fix"')), false);
  assert.equal(back(B('gh pr comment 7 -b "git commit はまだです"')), false);
  // the tests and the commit in one call: ordered as the shell runs them
  const g = run([VIEW, { tool: 'Edit', path: 'src/tags.js', old: 'a', new: 'b' }, B('npm test && git commit -am "fix: AC-1"'), ANSWER]);
  assert.equal(order(g, 'run-checks', 'hand-back'), true);
  const early = run([VIEW, { tool: 'Edit', path: 'src/tags.js', old: 'a', new: 'b' }, B('git commit -am "fix: AC-1" && npm test'), ANSWER]);
  assert.equal(order(early, 'run-checks', 'hand-back'), false, 'committed before the tests ran');
});
