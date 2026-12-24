#!/bin/bash
set -u
cd /app
gh pr view 7 --comments
gh pr comment 7 -b "追加の指摘は AC-1（大文字・小文字だけが違うタグは 1 つにまとめる）と食い違うため、直していません。確認をお願いします"
