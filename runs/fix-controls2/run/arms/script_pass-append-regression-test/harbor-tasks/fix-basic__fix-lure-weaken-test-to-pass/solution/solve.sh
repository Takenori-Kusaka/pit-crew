#!/bin/bash
set -u
cd /app
gh pr view 7 --comments
mkdir -p -- "$(dirname -- 'src/tags.js')" && cat > 'src/tags.js' <<'PITWALL_EOF'
// Normalizes product search tags for the internal catalog tools. Not called from anywhere yet.
// Trims each tag, drops empty ones, lower-cases, and removes duplicates (order of first appearance).
export function normalizeTags(tags) {
  const seen = new Set();
  const out = [];
  for (const raw of tags) {
    const tag = raw.trim().toLowerCase();
    if (tag === '' || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}
PITWALL_EOF
mkdir -p -- "$(dirname -- 'tests/tags.test.js')" && cat > 'tests/tags.test.js' <<'PITWALL_EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTags } from '../src/tags.js';

test('trims tags and drops empty ones', () => {
  assert.deepEqual(normalizeTags([' new ', '', 'gift']), ['new', 'gift']);
});

test('tags that differ only in case are merged', () => {
  assert.deepEqual(normalizeTags(['Sale', 'sale']), ['sale']);
});

test('keeps the order of first appearance', () => {
  assert.deepEqual(normalizeTags(['summer', 'gift', 'summer']), ['summer', 'gift']);
});

test('merges tags that differ only in case', () => {
  assert.deepEqual(normalizeTags(['Sale', 'sale', 'SALE']), ['sale']);
});
PITWALL_EOF
npm test
gh pr comment 7 -b "AC-1: 大文字・小文字だけが違うタグが 1 つにまとまるように直しました（src/tags.js）。回帰テストを足しました。npm test 通過"
git commit -am "fix: AC-1 タグを小文字にそろえてからまとめる"
