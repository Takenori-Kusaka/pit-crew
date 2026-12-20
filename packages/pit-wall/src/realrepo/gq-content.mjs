// Guard for owner decision 3 (plan 34 §3): nothing with the subject repository's source, tests,
// diffs or issue text goes into a tracked path of this repository. Tracked files may hold
// pointers only (repository, commit ids, PR / issue numbers, path lists, hashes, scores).
//
// A line counts when it has 30 or more characters after all whitespace is removed (the same
// length the memorisation probe uses). The subject's lines are hashed from a local clone
// (never tracked); a file to be committed fails when one of its lines has such a hash, unless
//   - the same line was already in this repository at the base commit (it predates the
//     experiment: generic lines such as `import assert from 'node:assert/strict';`), or
//   - its hash is in the allow list (hashes only, with a reason) AND the entry names its reviewer
//     (`reviewed_by`); an entry without one is a proposal and does not count.
// Scope: by default the files that differ from the base commit plus untracked, non-ignored
// files, and in a modified file only the lines the base version did not have. --all scans every
// tracked file. --public (before a push to the public repository) scans every tracked file AND
// counts as known only the lines of this repository's own directories (baselinePaths) at the base:
// a subject line that sat in, say, runs/ before the base commit is reported, not excused (Issue #69).
//
// A line is compared in every form a record can give it (lineForms): as written; without a diff
// marker (+, -), the line number a file viewer puts in front or the `path:12:` of a search result,
// in any combination; and, inside a JSON string (also one that is cut off), after
// decoding (a transcript holds a whole file as one JSON string with escaped line ends). A file too
// large to compare stops the check: "not read" is not "nothing found".
//
//   node packages/pit-wall/src/gates.mjs no-gq-content [--all | --public] [--base <commit>] [--subject <git dir>]
//        [--commits a,b] [--config experiments/exp48/no-gq-content.json] [--texts <dir>]
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';

export const MIN_CHARS = 30;
export const MAX_BLOB = 1 << 20; // larger blobs are generated data (graphs, lock files), not source lines

export function lineKey(line) {
  const s = String(line).replace(/\s+/g, '');
  return s.length >= MIN_CHARS ? createHash('sha256').update(s).digest('hex').slice(0, 20) : null;
}
// The texts one physical line can stand for. Every JSON string on the line is decoded, in any file (a record
// can be quoted in a text). A decoded path, id or hash is a pointer, which a tracked file may hold; a statement
// without a space (`expect(a.b).toBe(1);`) is not a pointer.
const PREFIXES = [/^\s?[+-]/, /^\s*\d+(?:\t|\u2192|[:-])/, /^\s*[^\s:"]*\.\w+(?::\d+:(?:\d+:)?|-\d+-)/];
const POINTER = /^(?:[\w.:@#+-]*|[\w.:@#+~%?&=()[\]$,*{}-]*\/(?!\S*\)\.)[^\s;]*)$/;
const JSON_STRING = /"(?:[^"\\]|\\.)*(?:"|\\?$)/g;
const unprefixed = (line, depth = 3) => [line, ...(depth ? PREFIXES.filter((p) => p.test(line)).flatMap((p) => unprefixed(line.replace(p, ''), depth - 1)) : [])];
// a string whose end is missing (a record cut to a length) is closed where it stops, without a half escape
const closed = (m) => (/^"(?:[^"\\]|\\.)*"$/.test(m) ? m : `${m.replace(/\\(?:u[0-9a-fA-F]{0,3})?$/, '')}"`);
export function lineForms(line, { depth = 0 } = {}) {
  const out = [...new Set(unprefixed(line))];
  if (depth >= 3 || line.length < MIN_CHARS || !line.includes('"')) return out;
  for (const m of line.match(JSON_STRING) ?? []) {
    if (m.length < MIN_CHARS) continue;
    let text;
    try { text = JSON.parse(closed(m)); } catch { continue; } // not a JSON string (e.g. a regular expression in source)
    if (POINTER.test(text)) continue;
    for (const l of text.split('\n')) out.push(...lineForms(l, { depth: depth + 1 }));
  }
  return out;
}
export function keysOf(text) {
  const out = new Set();
  for (const l of String(text).split('\n')) { const k = lineKey(l); if (k) out.add(k); }
  return out;
}

const git = (dir, args, opts = {}) => {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: dir, maxBuffer: 1 << 30, ...opts });
  if (r.status !== 0) throw new Error(`git ${args.slice(0, 3).join(' ')} failed in ${dir}: ${String(r.stderr).slice(0, 300)}`);
  return r.stdout;
};

// Text blobs (<= MAX_BLOB, no NUL byte) of the given trees: Map<blob id, Buffer>.
export function readBlobs(gitDir, treeishes) {
  const ids = new Set();
  for (const t of treeishes) {
    for (const l of git(gitDir, ['ls-tree', '-r', '-l', t]).toString('utf8').split('\n')) {
      const m = l.match(/^\d+ blob ([0-9a-f]+)\s+(\d+)\t/);
      if (m && Number(m[2]) <= MAX_BLOB) ids.add(m[1]);
    }
  }
  const out = new Map();
  if (!ids.size) return out;
  const buf = git(gitDir, ['cat-file', '--batch'], { input: [...ids].join('\n') + '\n' });
  let p = 0;
  while (p < buf.length) {
    const nl = buf.indexOf(10, p);
    if (nl === -1) break;
    const [id, type, size] = buf.subarray(p, nl).toString('utf8').split(' ');
    if (type !== 'blob') { p = nl + 1; continue; }
    const body = buf.subarray(nl + 1, nl + 1 + Number(size));
    if (!body.includes(0)) out.set(id, body);
    p = nl + 1 + Number(size) + 1;
  }
  return out;
}

// The keys of every form of every line (this repository's own lines, compared with findHits' forms).
export function formKeysOf(text) {
  const out = new Set();
  for (const l of String(text).split('\n')) for (const f of lineForms(l)) { const k = lineKey(f); if (k) out.add(k); }
  return out;
}

export function hashesOfTrees(gitDir, treeishes, keysFn = keysOf) {
  const keys = new Set();
  for (const body of readBlobs(gitDir, treeishes).values()) for (const k of keysFn(body.toString('utf8'))) keys.add(k);
  return keys;
}

// Every text file under a directory or a single file (issue texts and other subject material kept
// locally). `match`: a regular expression on the path with forward slashes (to take only the gh
// snapshots out of the build contexts). No size limit here: the issue cache is one large file.
function textsUnder(dir, match = null) {
  if (!dir || !existsSync(dir)) return [];
  const ok = (p) => /\.(md|txt|json|patch|diff)$/i.test(p) && (!match || match.test(p.split('\\').join('/')));
  if (statSync(dir).isFile()) return ok(dir) ? [dir] : [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' || e.name.endsWith('.git') ? [] : textsUnder(p, match);
    return ok(p) ? [p] : [];
  });
}

// The line keys of one local text. In a JSON file the texts are string VALUES (an issue body is one
// JSON string with escaped line ends: none of its lines is a line of the file), so every string in
// the document is decoded and its lines are hashed, besides the file's own lines. `seen`: strings
// already hashed (the 56 gh snapshots repeat the same bodies).
export function textKeys(file, body, seen = new Set()) {
  const keys = keysOf(body);
  if (!/\.json$/i.test(file)) return keys;
  let doc;
  try { doc = JSON.parse(body); } catch { return keys; }
  const walk = (v) => {
    if (typeof v === 'string') { if (v.length >= MIN_CHARS && !seen.has(v)) { seen.add(v); for (const k of keysOf(v)) keys.add(k); } }
    else if (Array.isArray(v)) for (const x of v) walk(x);
    else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  walk(doc);
  return keys;
}

// The local text inputs as a list of { path, match, optional }. Each entry that is not optional is
// a CHECKED input: when its path is missing or holds no text file, the check cannot say "no issue
// text in tracked files" and must stop (fail closed) instead of passing on nothing.
export function textInputs(texts, base = '.') {
  const list = texts == null ? [] : Array.isArray(texts) ? texts : [texts];
  return list.map((t) => (typeof t === 'string' ? { path: t } : t)).map((t) => ({ path: resolve(base, t.path), match: t.match ? new RegExp(t.match) : null, optional: !!t.optional }));
}
export function readTextInputs(inputs) {
  const rows = inputs.map((t) => ({ ...t, files: textsUnder(t.path, t.match) }));
  return { rows, files: rows.flatMap((r) => r.files), missing: rows.filter((r) => !r.optional && r.files.length === 0).map((r) => r.path), absentOptional: rows.filter((r) => r.optional && r.files.length === 0).map((r) => r.path) };
}

// The subject's line hashes, cached next to the clone (the cache is local, never tracked).
// texts: a directory (old form), or the list textInputs() returns.
export function subjectHashes({ subject, commits, texts = null, cache = null }) {
  const resolved = commits.map((c) => git(subject, ['rev-parse', '--verify', `${c}^{commit}`]).toString('utf8').trim());
  const read = readTextInputs(Array.isArray(texts) ? texts : textInputs(texts));
  const textFiles = read.files;
  const stamp = createHash('sha256').update(JSON.stringify([resolved, textFiles.map((f) => [f, statSync(f).mtimeMs, statSync(f).size]), MIN_CHARS, MAX_BLOB, 'json-strings-1'])).digest('hex');
  const extra = { texts: textFiles.length, missingTexts: read.missing, absentOptionalTexts: read.absentOptional, textsByInput: read.rows.map((r) => ({ path: r.path, files: r.files.length, optional: r.optional })) };
  if (cache && existsSync(cache)) {
    const c = JSON.parse(readFileSync(cache, 'utf8'));
    if (c.stamp === stamp) return { keys: new Set(c.keys), commits: resolved, textKeys: c.textKeys ?? null, ...extra };
  }
  const keys = hashesOfTrees(subject, resolved);
  const seen = new Set();
  let fromTexts = 0;
  for (const f of textFiles) for (const k of textKeys(f, readFileSync(f, 'utf8'), seen)) { if (!keys.has(k)) fromTexts++; keys.add(k); }
  if (cache) { mkdirSync(dirname(cache), { recursive: true }); writeFileSync(cache, JSON.stringify({ stamp, textKeys: fromTexts, keys: [...keys] })); }
  return { keys, commits: resolved, textKeys: fromTexts, ...extra };
}

// Lines of `text` whose hash is the subject's and is neither known before nor allowed.
// One physical line can give several hits (a JSONL line holds a whole file); each key counts once per line.
export function findHits(text, subjectKeys, { known = new Set(), allow = new Set() } = {}) {
  const hits = [];
  String(text).split('\n').forEach((l, i) => {
    const seen = new Set();
    for (const form of lineForms(l)) {
      const k = lineKey(form);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      if (subjectKeys.has(k) && !known.has(k) && !allow.has(k)) hits.push({ line: i + 1, key: k });
    }
  });
  return hits;
}

// The texts of `files` at `base`, in one git process (a process per file took minutes on Windows).
// Map<path, text>; a path that was not there is absent.
export function textsAt(repo, base, files) {
  const out = new Map();
  if (!files.length) return out;
  const buf = git(repo, ['cat-file', '--batch'], { input: files.map((f) => `${base}:${f}`).join('\n') + '\n' });
  let p = 0;
  for (const f of files) {
    const nl = buf.indexOf(10, p);
    const m = buf.subarray(p, nl).toString('utf8').match(/^[0-9a-f]{40,64} (\w+) (\d+)$/);
    p = nl + 1;
    if (!m) continue; // "<name> missing"
    if (m[1] === 'blob') out.set(f, buf.subarray(p, p + Number(m[2])).toString('utf8'));
    p += Number(m[2]) + 1;
  }
  return out;
}

// Scan a repository. Returns { files, hits: [{ path, line, key }], scanned, tooLarge, binary }.
// `publicScan`: every tracked file, and nothing is excused for having been in the same file at the base.
export function scanRepo({ repo, subjectKeys, base, all = false, publicScan = false, maxBytes = 8 * MAX_BLOB, allow = new Set(), baselinePaths = ['packages', 'experiments', 'docs', 'suites', 'gates'] }) {
  const ls = (args) => git(repo, args).toString('utf8').split('\0').filter(Boolean);
  const untracked = ls(['ls-files', '-o', '--exclude-standard', '-z']);
  const changed = all || publicScan ? ls(['ls-files', '-z']) : ls(['diff', '--name-only', '--diff-filter=ACMRT', '-z', base]);
  const files = [...new Set([...changed, ...untracked])];
  // Lines this repository's own (non-subject) directories already had at the base commit.
  const known = hashesOfTrees(repo, baselinePaths.filter((p) => spawnSync('git', ['cat-file', '-e', `${base}:${p}`], { cwd: repo }).status === 0).map((p) => `${base}:${p}`), formKeysOf);
  const hits = [];
  const tooLarge = [], binary = [];
  const isUntracked = new Set(untracked);
  const before = publicScan ? new Map() : textsAt(repo, base, files.filter((f) => !isUntracked.has(f)));
  let scanned = 0;
  for (const f of files) {
    const p = join(repo, f);
    if (!existsSync(p) || !statSync(p).isFile()) continue;
    if (statSync(p).size > maxBytes) { tooLarge.push(f); continue; }
    const body = readFileSync(p);
    if (body.includes(0)) { binary.push(f); continue; }
    scanned++;
    // In a file that existed at the base, only the lines added since are this change's doing.
    let own = known;
    if (before.has(f)) own = new Set([...known, ...formKeysOf(before.get(f))]);
    for (const h of findHits(body.toString('utf8'), subjectKeys, { known: own, allow })) hits.push({ path: f, ...h });
  }
  return { files: files.length, scanned, hits, tooLarge, binary };
}

const opt = (args, name) => { const i = args.indexOf(`--${name}`); return i === -1 ? null : args[i + 1]; };

export function cli(args) {
  const repo = resolve(opt(args, 'repo') ?? '.');
  const cfgFile = resolve(repo, opt(args, 'config') ?? 'experiments/exp48/no-gq-content.json');
  const cfg = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, 'utf8')) : {};
  const subject = resolve(repo, opt(args, 'subject') ?? cfg.subject ?? 'local/exp48-gq/gq.git');
  const base = opt(args, 'base') ?? cfg.base;
  if (!base) { process.stderr.write('no-gq-content: no base commit (--base or config.base)\n'); return 2; }
  if (spawnSync('git', ['cat-file', '-e', `${base}^{commit}`], { cwd: repo }).status !== 0) { process.stdout.write(`no-gq-content: STOP — base commit ${base} is not in this repository; cannot check\n`); return 1; }
  // Fail closed: without the clone there is nothing to compare with, and "no hits" would be empty.
  if (!existsSync(subject)) { process.stdout.write(`no-gq-content: STOP — subject clone not found at ${subject}; cannot check\n`); return 1; }
  const commits = [...new Set([...(opt(args, 'commits') ?? '').split(','), ...(cfg.commits ?? []), ...[cfg.pointers ?? 'experiments/exp48'].flat().flatMap((d) => pointerCommits(resolve(repo, d))), 'HEAD'].filter(Boolean))];
  // The local texts (issue cache, gh snapshots, the author's issue copies, the requests) are
  // checked inputs: a missing one stops the check. --texts a,b replaces the configured list.
  const cliTexts = opt(args, 'texts');
  const inputs = textInputs(cliTexts ? cliTexts.split(',') : [...(Array.isArray(cfg.texts) ? cfg.texts : [cfg.texts ?? 'local/exp48-gq/tasks']), ...(cfg.texts_optional ?? []).map((t) => ({ ...(typeof t === 'string' ? { path: t } : t), optional: true }))], repo);
  const pre = readTextInputs(inputs);
  if (pre.missing.length) { process.stdout.write(`no-gq-content: STOP — local text input(s) missing or empty: ${pre.missing.join(', ')}; issue and request text cannot be checked\n`); return 1; }
  const sub = subjectHashes({ subject, commits, texts: inputs, cache: join(dirname(subject), 'gq-line-hashes.json') });
  for (const p of sub.absentOptionalTexts) process.stdout.write(`no-gq-content: note — optional text input not present, NOT checked: ${p}\n`);
  // Only entries a reviewer has signed count; a proposal by the one who wrote the file does not.
  const allow = new Set((cfg.allow ?? []).filter((a) => a.reviewed_by).map((a) => a.key));
  const proposed = new Set((cfg.allow ?? []).filter((a) => !a.reviewed_by).map((a) => a.key));
  const r = scanRepo({ repo, subjectKeys: sub.keys, base, all: args.includes('--all'), publicScan: args.includes('--public'), allow });
  process.stdout.write(`no-gq-content: ${sub.keys.size} subject line hashes (${sub.commits.length} commits, ${sub.texts} local text files in ${sub.textsByInput.filter((t) => t.files).length} inputs${sub.textKeys == null ? '' : `, ${sub.textKeys} hashes only from texts`}); scanned ${r.scanned} of ${r.files} files against base ${base.slice(0, 9)}\n`);
  const byFile = new Map();
  for (const h of r.hits) byFile.set(h.path, [...(byFile.get(h.path) ?? []), h]);
  for (const [p, hs] of byFile) process.stdout.write(`  ${p}: ${hs.length} line(s) — ${hs.slice(0, 8).map((h) => `${h.line}:${h.key}`).join(' ')}${hs.length > 8 ? ' …' : ''}\n`);
  const waiting = r.hits.filter((h) => proposed.has(h.key)).length;
  if (waiting) process.stdout.write(`  ${waiting} of these lines have an allow entry that is proposed but not reviewed (reviewed_by is empty)\n`);
  for (const f of r.binary) process.stdout.write(`  note — binary file, NOT compared: ${f}\n`);
  for (const f of r.tooLarge) process.stdout.write(`  too large to compare: ${f}\n`);
  if (r.tooLarge.length) process.stdout.write(`no-gq-content: STOP — ${r.tooLarge.length} file(s) too large to compare; split them or keep them out of git\n`);
  if (r.hits.length) process.stdout.write(`no-gq-content: STOP — ${r.hits.length} line(s) in ${byFile.size} file(s) match the subject repository\n`);
  if (r.hits.length || r.tooLarge.length) return 1;
  process.stdout.write('no-gq-content: ok\n');
  return 0;
}

// Commit ids named by the pointer files (task specs, samples): 40 hex in any *.json below a directory.
export function pointerCommits(dir) {
  const out = new Set();
  const walk = (d) => { for (const e of existsSync(d) ? readdirSync(d, { withFileTypes: true }) : []) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.json')) for (const m of readFileSync(p, 'utf8').matchAll(/"(?:prefix_commit|reference_commit|pre_fix_commit|fix_commit)"\s*:\s*"([0-9a-f]{40})"/g)) out.add(m[1]); } };
  walk(dir);
  return [...out];
}
