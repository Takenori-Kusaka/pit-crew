#!/usr/bin/env node
// Plan 49 (docs/planning/49-v1-release-schedule.md): an outside check of the schedule. Reads the milestone list,
// and exits 1 when a milestone whose due day (JST) has passed is missing. No model, no docker.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const plan = JSON.parse(readFileSync(join(ROOT, 'docs/planning/49-milestones.json'), 'utf8'));
const today = process.argv[2] ?? new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); // JST day

const has = (m) => {
  if (m.file) return existsSync(join(ROOT, m.file));
  if (m.tag) {
    try { return execFileSync('git', ['ls-remote', '--tags', 'origin', m.tag], { cwd: ROOT, encoding: 'utf8' }).trim() !== ''; }
    catch { return false; }
  }
  return false;
};

let late = 0;
console.log(`plan 49 schedule check | today (JST) ${today} | deadline ${plan.deadline}`);
for (const m of plan.milestones) {
  const done = has(m);
  const state = done ? 'done' : today > m.due ? 'LATE' : today === m.due ? 'due today' : 'not yet due';
  if (state === 'LATE') late += 1;
  console.log(`${state.padEnd(11)} | due ${m.due} | ${m.what} | ${m.file ?? `tag ${m.tag}`}`);
}
console.log(late ? `${late} milestone(s) late` : 'on schedule');
process.exit(late ? 1 : 0);
