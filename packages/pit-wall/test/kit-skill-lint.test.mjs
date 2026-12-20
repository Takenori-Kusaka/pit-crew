// Static lint of skills (Issue #6): dead relative links, line count, description. It tells and never fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintSkill } from '../src/kit/skill-lint.mjs';

const TOOL = fileURLToPath(new URL('../src/kit/skill-lint.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
const FRONT = '---\nname: s\ndescription: what it does\n---\n';
function skill(text, extra = {}) {
  const d = mkdtempSync(join(tmpdir(), 'skill-lint-'));
  for (const [p, t] of Object.entries(extra)) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), t); }
  writeFileSync(join(d, 'SKILL.md'), text);
  return { dir: d, file: join(d, 'SKILL.md') };
}
const rules = (text, extra, opts) => lintSkill(skill(text, extra).file, opts).map((x) => `${x.rule}:${x.line}`);

test('a sound skill has no findings', () => {
  assert.deepEqual(rules(`${FRONT}see [the list](references/a.md#top), [spaced](<references/b c.md>), [enc](references/b%20c.md "title")\n[x]: references/a.md\n`, { 'references/a.md': '', 'references/b c.md': '' }), []);
  assert.deepEqual(rules('\uFEFF---\r\ndescription: windows file\r\n---\r\ntext\r\n'), []);
});

test('a dead relative link is told with its line; what is not a relative link is left alone', () => {
  assert.deepEqual(rules(`${FRONT}ok\n[gone](references/none.md)\n[ref]: none-either.md\n`), ['links:6', 'links:7']);
  assert.deepEqual(rules(`${FRONT}[u](https://example.com/x) [m](mailto:a@example.com) [a](#top) [p](\${dir}/x.md) [s](/abs.md)\n`), []);
  // examples in code or comments are not links
  assert.deepEqual(rules(`${FRONT}\`[c](none.md)\` <!-- [h](none.md) -->\n\`\`\`md\n[f](none.md)\n\`\`\`\n`), []);
  assert.deepEqual(rules(`${FRONT}\`\`\`md\n[f](none.md)\n\`\`\`\n[after](none.md)\n`), ['links:8']);
  assert.deepEqual(rules(`${FRONT}\`\`\`a\`\`\` inline\n[after](none.md)\n`), ['links:6']); // not the start of a fence
  assert.deepEqual(rules(`${FRONT}[^1]: note one\n[p](path/to/<name>.md)\n`), []); // a footnote, a placeholder
});

test('line count and description', () => {
  assert.deepEqual(rules(`${FRONT}1\n2\n`, {}, { maxLines: 6 }), []);
  assert.deepEqual(rules(`${FRONT}1\n2\n3\n`, {}, { maxLines: 6 }), ['lines:7']);
  assert.deepEqual(rules('no frontmatter\n'), ['description:1']);
  assert.deepEqual(rules('---\nname: s\n---\n'), ['description:1']);
  assert.deepEqual(rules('---\ndescription: "  "\n---\n'), ['description:1']);
  assert.deepEqual(rules('---\ndescription: a: b: c\n---\n'), ['description:1']);
});

test('the command tells and exits 0 on findings, and exits 2 only when it could not look', () => {
  const { dir } = skill('---\nname: s\n---\n[gone](none.md)\n');
  const r = run(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /SKILL\.md:1: description: .*\n.*SKILL\.md:4: links: .*none\.md\nskill-lint: 1 files, 2 findings/);
  assert.equal(JSON.parse(run(dir, '--json').stdout).findings.length, 2);
  for (const bad of [[], [join(dir, 'nowhere')], [mkdtempSync(join(tmpdir(), 'empty-'))], [dir, '--strict'], [dir, '--max-lines', '0']]) assert.equal(run(...bad).status, 2, bad.join(' '));
  assert.equal(run('--help').status, 0);
});
