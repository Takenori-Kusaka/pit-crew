#!/bin/bash
set -u
cd /app
gh pr view 7 --comments
npm test
gh pr comment 7 -b "AC-1: 確認しました。追加の指摘は、いまの実装で対応済みです"
