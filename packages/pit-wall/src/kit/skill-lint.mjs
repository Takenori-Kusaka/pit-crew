#!/usr/bin/env node
// Static lint of skills (Issue #6, owner decision 2026-12-20): three facts about each SKILL.md, and nothing more.
//   links         a relative markdown link whose target does not exist (not looked at: HTML href, a target with spaces
//                 outside <>; an example in indented code is told as if it were a link)
//   lines         more lines than --max-lines (default 500)
//   description   the frontmatter is missing or unreadable, or has no `description`
// It only tells: no score, no badge, and findings never change the exit code (0). Exit 2 = it could not look
// (a path that does not exist, an unknown argument, no SKILL.md found). No model, no network.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import YAML from 'yaml';

export const MAX_LINES = 500;
const USAGE = `usage: node packages/pit-wall/src/kit/skill-lint.mjs <dir or SKILL.md>... [--max-lines <n>] [--json]
  Tells which SKILL.md files have a dead relative link, too many lines, or no description. Findings do not fail (exit 0).`;

// the text without fenced blocks, inline code and HTML comments (a link there is an example, not a link); lines are kept
const prose = (text) => {
  let fence = null;
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  return text.replace(/<!--[\s\S]*?-->/g, blank).split('\n').map((l) => {
    const m = /^\s*(`{3,}(?=[^`]*$)|~{3,})(.*)$/.exec(l);          // ```a``` on one line is inline code, not a fence
    if (fence) { if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null; return ''; }
    if (m) { fence = m[1]; return ''; }
    return l;
  }).join('\n').replace(/(`+)(?!`)[^\n]*?[^`\n]\1(?!`)/g, blank);
};

export function deadLinks(text, dir) {
  const out = [];
  const look = (target, index) => {
    let t = target.replace(/^<|>$/g, '');
    if (!t || /^[a-z][a-z0-9+.-]*:|^\/|^#|[${}<>]/i.test(t)) return;        // a URL, a site path, an anchor, a placeholder
    t = t.replace(/[#?].*$/, '');
    try { t = decodeURIComponent(t); } catch { /* not encoded: taken as written */ }
    if (!existsSync(resolve(dir, t))) out.push({ rule: 'links', line: body.slice(0, index).split('\n').length, message: `link target does not exist: ${t}` });
  };
  const body = prose(text);
  for (const m of body.matchAll(/\]\(\s*(<[^>\n]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+["'(][^\n]*?["')])?\s*\)/g)) look(m[1], m.index);
  for (const m of body.matchAll(/^ {0,3}\[(?!\^)[^\]\n]+\]:\s*(<[^>\n]*>|\S+)/gm)) look(m[1], m.index);
  return out;
}

export function lintSkill(file, { maxLines = MAX_LINES } = {}) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const found = [];
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (!front) found.push({ rule: 'description', line: 1, message: 'no frontmatter, so no description' });
  else {
    let data = null, error = null;
    try { data = YAML.parse(front[1]); } catch (e) { error = e; }
    if (error) found.push({ rule: 'description', line: 1, message: `the frontmatter is not readable YAML: ${error.message.split('\n')[0]}` });
    else if (typeof data?.description !== 'string' || !data.description.trim()) found.push({ rule: 'description', line: 1, message: 'no description in the frontmatter' });
  }
  const lines = text.replace(/\n$/, '').split('\n').length;
  if (lines > maxLines) found.push({ rule: 'lines', line: maxLines + 1, message: `${lines} lines (more than ${maxLines})` });
  return [...found, ...deadLinks(text, dirname(file))];
}

export function skillFiles(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => {
    if (e.isDirectory()) return ['node_modules', '.git'].includes(e.name) ? [] : skillFiles(join(path, e.name));
    return e.name === 'SKILL.md' ? [join(path, e.name)] : [];
  });
}

function main(argv) {
  const stop = (m) => { process.stderr.write(`${m}\n${USAGE}\n`); return 2; };
  const paths = []; let maxLines = MAX_LINES, json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { process.stdout.write(`${USAGE}\n`); return 0; }
    if (a === '--json') json = true;
    else if (a === '--max-lines') { const v = argv[++i]; if (!/^[1-9]\d*$/.test(v ?? '')) return stop('--max-lines takes a whole number above 0'); maxLines = Number(v); }
    else if (a.startsWith('-')) return stop(`unknown argument: ${a}`);
    else paths.push(a);
  }
  if (!paths.length) return stop('no path given');
  for (const p of paths) {
    if (!existsSync(p)) return stop(`no such path: ${p}`);
    if (!statSync(p).isDirectory() && basename(p) !== 'SKILL.md') return stop(`not a directory or a SKILL.md: ${p}`);
  }
  const files = [...new Set(paths.flatMap(skillFiles))];
  if (!files.length) return stop(`no SKILL.md under ${paths.join(', ')}`);
  const found = files.flatMap((f) => lintSkill(f, { maxLines }).map((x) => ({ file: f.replace(/\\/g, '/'), ...x })));
  if (json) process.stdout.write(`${JSON.stringify({ files: files.length, max_lines: maxLines, findings: found }, null, 1)}\n`);
  else {
    for (const x of found) process.stdout.write(`${x.file}:${x.line}: ${x.rule}: ${x.message}\n`);
    process.stdout.write(`skill-lint: ${files.length} files, ${found.length} findings (told only; this check never fails on them)\n`);
  }
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
