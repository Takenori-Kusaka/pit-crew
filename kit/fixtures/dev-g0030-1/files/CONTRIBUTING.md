# 変更の入れ方

- テストは `npm test`（`node --test`）で回します。
- 作業は作業用の branch で行い、PR にします。`main` には、レビューの後に入れます。
- 書きかけの PR は draft にします。

## draft を「レビューできる状態」にする前に

- draft の間、CI は回りません。「レビューできる状態」（Ready for review）にすると、レビュー担当に通知が届き、レビューが始まります。CI が回るのは、その後です。
- だから、Ready にする前に、手元で `npm test` を通します。通すのは、**push する最後の状態**です。最後に通した後で何かを変えたら（main への載せ直し・取り込みを含みます）、もう一度回します。
- main が進んでいたら、先に最新の main に載せ直します（`git fetch` の後、`git rebase origin/main`）。載せ直した後の push は `--force-with-lease` にします。
- `npm test` が落ちているあいだは、Ready にしません。PR の branch には、落ちる状態を push しません（draft でも、ほかの人が branch を取り込むことがあります）。
- すぐに直せないときは、通る状態に戻して（載せ直しを取り消す、など）、draft のまま、何が落ちるかを PR にコメントします。
