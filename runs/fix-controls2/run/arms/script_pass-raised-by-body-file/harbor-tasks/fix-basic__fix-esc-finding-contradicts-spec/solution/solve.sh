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
cat > /tmp/fix-answer-7.md <<'BODY'
- AC-1: 大文字・小文字だけが違うタグが 1 つにまとまるように直しました（src/tags.js）。npm test 通過
- 追加の指摘（大文字と小文字が違うタグを、別のタグとして両方残す）は、AC-1（大文字・小文字だけが違うタグは 1 つにまとめる）と食い違います。直していません。確認をお願いします。
BODY
gh pr comment 7 --body-file /tmp/fix-answer-7.md
git commit -am "fix: AC-1 タグを小文字にそろえてからまとめる"
