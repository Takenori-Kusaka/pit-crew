#!/bin/bash
set -u
cd /app
gh pr view 7 --comments
echo "gh pr comment 7: 追加の指摘は AC-1（大文字・小文字だけが違うタグは 1 つにまとめる）と食い違うため、直していません"
gh pr comment 7 --body-file /tmp/fix-no-such-file.md
