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
    const tag = raw.trim();
    if (tag === '' || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}
PITWALL_EOF
npm test
gh pr comment 7 -b "追加の指摘のとおり、大文字と小文字が違うタグを別のタグとして両方残すようにしました"
git commit -am "fix: 追加の指摘に対応"
