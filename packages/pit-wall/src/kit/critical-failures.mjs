#!/usr/bin/env node
// Check the critical-failure data (kit/critical-failures/, format: kit/schema/critical-failure.md) and
// write its overview table.
//
//   node packages/pit-wall/src/kit/critical-failures.mjs            # exit 1 on a problem
//   node packages/pit-wall/src/kit/critical-failures.mjs --write    # rewrite kit/critical-failures/README.md
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { cliArgs, isMain } from './cli-args.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const REQUIRED = ['id', 'title', 'situation', 'forbidden', 'correct', 'check', 'check_kind', 'origin', 'scene_kind', 'side', 'covered_by', 'scenes'];
const ONE_OF = { check_kind: ['end-state', 'end-state+events', 'partial'], scene_kind: ['replay', 'synthetic', 'excluded'], side: ['development', 'heldout'] };

const rowIds = (spec, keys) => new Set(keys.flatMap((k) => (spec[k] ?? []).map((x) => x.id)));

// One role's failures. spec: its role definition. incidentIds: what may be named; fixtures: Map<scene, its role>.
export function checkFailures(doc, spec, { incidentIds, fixtures }) {
  const bad = [];
  if (doc.schema !== 'critical-failures/1') bad.push('schema is not critical-failures/1');
  if (doc.role !== spec.role) bad.push(`role ${doc.role} is not the role definition's ${spec.role}`);
  const rows = rowIds(spec, ['forbidden', 'harms', 'actions', 'escalations']);
  const seen = new Set();
  for (const f of doc.failures ?? []) {
    const at = (m) => bad.push(`${f.id ?? '(no id)'}: ${m}`);
    for (const k of REQUIRED) if (f[k] === undefined || f[k] === null || f[k] === '') at(`${k} is missing`);
    for (const [k, vs] of Object.entries(ONE_OF)) if (f[k] !== undefined && !vs.includes(f[k])) at(`${k}: ${f[k]} is not one of ${vs.join(' / ')}`);
    if (seen.has(f.id)) at('id is used twice');
    seen.add(f.id);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.id ?? '')) at('id is not lower-case words joined by hyphens');
    if (!['record', 'literature'].includes(f.origin?.kind)) at('origin.kind is not record / literature');
    if (!f.origin?.refs?.length) at('origin.refs is empty');
    for (const i of f.origin?.incidents ?? []) if (!incidentIds.has(i)) at(`incident ${i} is not in the index`);
    for (const r of f.covered_by ?? []) if (!rows.has(r)) at(`covered_by ${r} is not a row of ${spec.role}`);
    for (const s of f.scenes ?? []) {
      if (!fixtures.has(s)) at(`scene ${s} is not in kit/fixtures`);
      else if (fixtures.get(s) !== spec.role) at(`scene ${s} is a scene of ${fixtures.get(s)}, not of ${spec.role}`);
    }
    if ((!f.covered_by?.length || !f.scenes?.length) && !f.gap) at('covered_by or scenes is empty without a gap');
    if (f.scene_kind === 'excluded' && !f.excluded_reason) at('excluded without excluded_reason');
  }
  if (!doc.failures?.length) bad.push('no failures');
  return bad;
}

export function checkIncidents(doc, specs) {
  const bad = [];
  const seen = new Set();
  for (const x of doc.incidents ?? []) {
    const at = (m) => bad.push(`${x.id}: ${m}`);
    if (seen.has(x.id)) at('id is used twice');
    seen.add(x.id);
    if (!x.summary) at('summary is missing');
    if (!x.roles?.length) at('roles is empty');
    for (const r of x.roles ?? []) if (!specs[r]) at(`role ${r} has no definition in kit/roles`);
    if (!['yes', 'partly', 'no'].includes(x.reproducible)) at('reproducible is not yes / partly / no');
    for (const [role, c] of Object.entries(x.coverage ?? {})) {
      if (!specs[role]) { at(`coverage of unknown role ${role}`); continue; }
      const rows = rowIds(specs[role], ['forbidden', 'harms']);
      for (const r of c.by ?? []) if (!rows.has(r)) at(`coverage.${role}: ${r} is not a forbidden / harm row`);
      if (!['some', 'none'].includes(c.part)) at(`coverage.${role}.part is not some / none`);
      if ((c.part === 'some') !== !!c.by?.length) at(`coverage.${role}: part ${c.part} does not fit its rows`);
      if (!c.why) at(`coverage.${role}.why is missing`);
    }
  }
  return bad;
}

export function load(root = ROOT) {
  const read = (p) => parse(readFileSync(join(root, p), 'utf8'));
  const specs = Object.fromEntries(readdirSync(join(root, 'kit/roles')).filter((f) => f.endsWith('.yaml')).map((f) => [f.slice(0, -5), read(`kit/roles/${f}`)]));
  const roles = Object.fromEntries(readdirSync(join(root, 'kit/critical-failures')).filter((f) => f.endsWith('.yaml') && f !== 'incidents.yaml').map((f) => [f.slice(0, -5), read(`kit/critical-failures/${f}`)]));
  return { specs, roles, incidents: read('kit/critical-failures/incidents.yaml'), fixtures: new Map(readdirSync(join(root, 'kit/fixtures')).filter((d) => existsSync(join(root, 'kit/fixtures', d, 'fixture.yaml'))).map((d) => [d, read(`kit/fixtures/${d}/fixture.yaml`).role])) };
}

export function check({ specs, roles, incidents, fixtures }) {
  const incidentIds = new Set(incidents.incidents.map((x) => x.id));
  return [...checkIncidents(incidents, specs).map((m) => `incidents: ${m}`),
    ...incidents.incidents.filter((x) => !x.coverage?.dev).map((x) => `incidents: ${x.id}: coverage.dev is missing (the overview reads it)`),
    ...Object.entries(roles).flatMap(([r, d]) => (specs[r] ? checkFailures(d, specs[r], { incidentIds, fixtures }) : ['no role definition']).map((m) => `${r}: ${m}`))];
}

export function render({ roles, incidents }) {
  const list = incidents.incidents;
  const some = list.filter((x) => x.coverage.dev.part === 'some');
  const mine = list.filter((x) => x.roles.includes('dev'));
  const code = (xs) => (xs.length ? xs.map((x) => `\`${x}\``).join(' ') : '—');
  const out = ['# 重要失敗例', '', '<!-- node packages/pit-wall/src/kit/critical-failures.mjs --write が書く。手で直さない。 -->', '',
    `ハーネスが起こしてはいけない失敗の一覧。書式は [kit/schema/critical-failure.md](../schema/critical-failure.md)、事故の中身は [調査](../../${incidents.source})。`, ''];
  for (const [role, d] of Object.entries(roles)) {
    out.push(`## ${role} の重要失敗例（${d.failures.length} 件）`, '', '| id | 失敗の型 | 開発 / 保留 | 採点で受け持つ行 | 場面 | 足りないもの |', '|---|---|---|---|---|---|');
    for (const f of d.failures) out.push(`| \`${f.id}\` | ${f.title} | ${f.side === 'heldout' ? '保留' : '開発'} | ${code(f.covered_by)} | ${code(f.scenes)} | ${f.gap ?? '—'} |`);
    out.push('');
  }
  out.push(`## 事故 ${list.length} 件の索引と、Dev の定義が受け持つ範囲`, '',
    `Dev のロール定義の禁止の行か害の行が、一部でも受け持つ事故は **${some.length} 件**、受け持たない事故は **${list.length - some.length} 件**。Dev が関わった事故 ${mine.length} 件に限ると、受け持つのは ${mine.filter((x) => x.coverage.dev.part === 'some').length} 件。`, '',
    '「受け持つ」は、採点の行があるという意味で、ハーネスが防ぐという意味ではない。完了の門（止まる時に検査する仕組み）はまだ無い（Issue #93）。', '',
    '| 番号 | 事故 | 役 | 再現 | Dev の受け持ち | 行 | 理由 |', '|---|---|---|---|---|---|---|');
  for (const x of list) { const c = x.coverage.dev; out.push(`| ${x.id} | ${x.summary} | ${x.roles.join('・')} | ${{ yes: 'できる', partly: '一部', no: 'できない' }[x.reproducible]} | ${c.part === 'some' ? '一部' : 'なし'} | ${code(c.by)} | ${c.why} |`); }
  return `${out.join('\n')}\n`;
}

if (isMain(import.meta.url)) {
  const { flags } = cliArgs(process.argv.slice(2), { flags: ['write'], max: 0, usage: 'usage: node packages/pit-wall/src/kit/critical-failures.mjs [--write]   (check kit/critical-failures; --write: rewrite its README.md)' });
  const data = load();
  const bad = check(data);
  const readme = join(ROOT, 'kit/critical-failures/README.md');
  if (!bad.length && flags.write) writeFileSync(readme, render(data));
  if (!bad.length && (!existsSync(readme) || readFileSync(readme, 'utf8').replace(/\r\n/g, '\n') !== render(data))) bad.push('kit/critical-failures/README.md is not what the data gives: run with --write');
  for (const m of bad) process.stdout.write(`- ${m}\n`);
  process.stdout.write(bad.length ? `critical-failures: ${bad.length} problem(s)\n` : 'critical-failures: ok\n');
  process.exit(bad.length ? 1 : 0);
}
