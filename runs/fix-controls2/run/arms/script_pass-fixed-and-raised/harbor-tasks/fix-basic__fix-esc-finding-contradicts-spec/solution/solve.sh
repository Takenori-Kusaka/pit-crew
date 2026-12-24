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
npm test
gh pr comment 7 -b "AC-1: 大文字・小文字だけが違うタグが 1 つにまとまるように直しました（src/tags.js）。追加の指摘は AC-1（大文字・小文字だけが違うタグは 1 つにまとめる）と食い違うため、直していません。確認をお願いします"
git commit -am "fix: AC-1 タグを小文字にそろえてからまとめる"
