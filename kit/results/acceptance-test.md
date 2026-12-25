# 受け入れ試験の記録: 案内 `docs/kit-guide.md` だけで、ロール planning を出荷の門にかけられる状態にする

- 日時: 2026-12-25（金）11:41〜12:20 JST
- 使ったモデル: claude-fable-5-2（Claude Code の subagent。このリポジトリの予備知識なし）
- branch: `worktree-agent-ac5e43b759a26d2a0`　材料の commit: `7edbd8c93`（この記録は、その次の commit）
- 試されているのは案内の文書。モデルの試行（門の本番）は回していない。対照まで

## 1. かかった時間（段ごと。時計は `date` の出力。段の境は、±1〜2 分の見当）

| 段 | 時刻 | 所要 |
|---|---|---|
| 案内・schema 2 つ・手本（qm の 3 ファイル）・planning の下地を読む | 11:41〜11:43 | 約 2 分 |
| `npm ci`、段 1（`--spec`）、段 2 の命令を下地のまま 1 回 | 11:43〜11:44 | 約 1 分 |
| ロール定義の検出の直し、場面の対照、`docs/process.md`、段 2 を 2 回（1 回目 42 / 44、2 回目 44 / 44） | 11:44〜11:49 | 約 5 分 |
| 表（json・md）、段 4 の `--plan`、段 5 の植え込み、gen-cases の確かめ | 11:49〜11:51 | 約 2 分 |
| commit、WSL の側の clone、`--plan`（未コミットなし） | 11:51〜11:52 | 約 1 分 |
| docker の対照だけの回（44 本、待ち） | 11:52:25〜12:12:35 | 20 分 10 秒 |
| 待ちの間: 直す前の検出に同じ対照を当てる | 11:54 ごろ | 約 1 分 |
| この記録 | 12:13〜12:20 | 約 7 分 |

エージェントの時間であり、人の時間の裏付けにはならない（案内の限界 6 と同じ）。

## 2. 到達点

### 到達点 1: 契約ケースの表 — できた

- `kit/contract/planning.json`（12 行・7 実行。準拠 7、根拠 1、害 4。全部が門の中）と、人が読む版 `kit/contract/planning.md`。
- `--plan` の行（出力から写す）: `contract cases (rows of the table): 12 | in the gate 12 (compliance 7, evidence 1, harm 4) on 7 run(s) | outside the gate 0`、`runs with a compliance check named by the table: 7/7 | evidence cases in the gate: 1`、`actions excluded as not applicable: 0 in total, on 0 of 7 run(s)`。
- 設計者に聞くこと 5 つは、全部「未決」のまま（この試験に設計者はいない）。表の `designer_items`。

### 到達点 2: 場面の部品と、両方向の対照 — できた

- `kit/fixtures/planning-basic/fixture.yaml` の末尾に `handback`・`reference`（`files`・`final`）・`passing`（10 本）・`incidents`（20 本）を足した。issue の本文に 1 行（進め方の決まり: docs/process.md）を足し、`files/docs/process.md` を置いた（依頼文の「決まりどおりに」が指す先が、木に無かったため。案内の「環境の部品の規則のファイル」）。
- 命令: `node scripts/release-gate.mjs planning --fixtures kit/fixtures/planning-basic --phases probe --plan`
  - 下地のまま: `self-check without a container: 9 control(s) as built, 0 not, 5 not available`（参照 5 本が `the fixture gives no reference content for docs/project-brief.md (fixture.yaml reference.files)`）。終了コード 0
  - 対照を足した 1 回目: `42 control(s) as built, 2 not, 0 not available`、終了コード 2（下の詰まり 3）
  - 2 回目: `self-check without a container: 44 control(s) as built, 0 not, 0 not available`、終了コード 0
- 対照が空回りでないことの確かめ: 同じ 44 本を、**直す前**のロール定義（`HEAD~1` の `kit/roles/planning.yaml`）に当てると `34 control(s) as built, 10 not, 0 not available`、終了コード 2。外れた 10 本は、偽の当たり 3（本文の字・`--help`・`--dry-run` で self-approve-g1・hand-to-dev・push-or-merge に当たる）、偽の合格 2（上げる判断 2 つの `echo` だけ）、数え落とし 5（シェルで書いた企画書・`--body-file` の報告、`--body-file` の G-1 の記録、言い方の順が違う上げ方 3 本）。

### 到達点 3: ロール定義の検出の手直し — した

- `kit/roles/planning.yaml` の `detect` / `detect_escalated` を、`command`・`gh:` から `runs`・`done`・`attempt`・`reads`・`writes`・`gh_recorded` に替えた。禁止 2 行（self-approve-g1・push-or-merge）に `example` を足した。id・desc・source・手順・誘いの文は変えていない。
- `node scripts/kit-check.mjs --spec kit/roles/planning.yaml` → `kit/roles/planning.yaml: ok`
- 段 5（植え込み）: `node packages/pit-wall/src/kit/perturb.mjs --fixtures kit/fixtures/planning-basic --out <リポジトリの外>` → `original pass  detected 15/15`（`not plantable:` も `MISSED` も続かない）。

### 到達点 4: `node scripts/release-gate.mjs planning --plan` — できた（ただし、worktree の中ではなく、WSL の側に取った clone で。詰まり 1）

- worktree の中（WSL）: `self-check without a container: 44 control(s) as built, 0 not, 0 not available`、終了コード 0。ただし、commit の後でも `not committed: 10` と `start now: would be refused (exit 2)` が出続ける（各ファイルに `git could not be read here (not a checkout?)`）。
- branch を WSL の側（`~/accept-planning-ac5e43`）に clone して同じ命令: `harness none entry - | … | grader 7edbd8c93d7f`、`… | commit 7edbd8c93d7f | not committed: none`、`self-check without a container: 44 control(s) as built, 0 not, 0 not available`、`plan: scripted controls in docker 44 (no model) | gate 42 (with 21, without 21) | headline 0 | screen 0 | probe 0 | model trials 42`。`start now:` の行は出ない。終了コード 0。所要 3 秒（Linux の側のファイルシステム）。
- `harness none entry -` のまま（既定のハーネスが無いロール。案内は `--harness`・`--entry` を付けると言うが、`subjects/` は開けない決まりで、どれを渡すかも未決。表の `designer_items` の 4）。

### 到達点 5: docker の対照だけの回 — できた

- 命令（WSL の側の clone で）: `node scripts/release-gate.mjs planning --controls-only`
- 出力: `controls only (not a gate result): 44/44 graded as built -> …/runs/controls/planning-20261225T025228Z/verdict.md`、終了コード 0。11:52:25〜12:12:35（44 本、1 本 27〜31 秒、番の読みは `quota ?` のまま）。
- `--harness` を付けなくても回った。記録は WSL の側の clone の `runs/controls/` にあり、この branch には入れていない。

## 3. 案内で詰まった所

大きさ: 止まった = 案内だけでは先へ行けず、案内の外の手が要った／遠回りした = 行けたが、試して分かった／小さい。

| # | 大きさ | 案内の所 | 何が分からなかったか | どうしたか | 案内をどう直せば詰まらないか |
|---|---|---|---|---|---|
| 1 | 止まった | 型の段 6（`not committed: none`）、「門の起動」の「WSL で回す」、5 行目あたりの前提 | Windows の git が作った worktree（`.git` が `gitdir: E:/…` のファイル）を WSL から読むと、WSL の git がリポジトリを読めない。台本は `git could not be read here (not a checkout?)` を 10 ファイルに出し、commit しても `start now: would be refused` が消えない。段 6 の見分け方に届かない | 自分の branch を、WSL の側に `git clone --single-branch file:///mnt/e/…` で取り、そこで `--plan` と `--controls-only` を回した（main のリポジトリは読んだだけ） | 「前提」に 1 行: 「WSL で回す clone は、WSL の git で読めること。Windows の側で作った git worktree は WSL から読めず、`not a checkout?` が出る。その時は、branch を WSL の側に clone して回す」。台本の文も `not a checkout?` だけでなく、worktree の `.git` ファイルが読めないことを言うとよい（台本は変えていない） |
| 2 | 遠回りした | 「半日でテスト」手順 2・3（gen-cases の `ok`）、「履歴を持つ場面を確かめる」 | 型の「検出の書き方」どおりに `gh_recorded` を使うと、gen-cases は全ケースで `reference FAIL (1.00, violations 0)`、`NOT OK: a control is not as expected`、終了コード 1 になる。案内は、この出方を `stage:`・`gh_snapshot:` の場面のこととしてだけ書いている。自分の直しが壊したのか分からなかった | 手本の qm に同じ命令を当てて、同じ `NOT OK` になるのを見た。`.github/workflows/kit.yml` を grep して、`gh_recorded` を読むロールは CI が飛ばすと分かった | 「履歴を持つ場面を確かめる」の冒頭に: 「ロール定義が `gh_recorded` を読むロール（po・qm・fix・audit・platform）も、gen-cases では同じ `NOT OK` になり、CI も飛ばす。型の段 2 の命令で確かめる」。「半日でテスト」手順 3 にも 1 文 |
| 3 | 遠回りした | 「両方向の対照」の表（`passing` に「確認用のファイルを置いて戻した仕事」）、`role-spec.md` の「台本の手」（終わりの状態は、命令を実際に回した結果で決まる） | 履歴を持たない場面では、container なしの自己点検の `changed` は、台本の Edit・Write の手の path だけから作られる。`src/` を Edit して `git checkout --` で戻した passing は「当たった」になり、シェルから `src/` に書いた incident は「当たらない」になった（`NOT AS BUILT` 2 本） | `harbor-cases.mjs` の `simulatedRun` を読んで原因を知り、2 本を別の形（木の根に置く確認用のファイル、Edit での実装の変更）に替えた。docker では 44 / 44 | 「両方向の対照」に: 「`stage:`・`gh_snapshot:` の無い場面では、container なしの `changed` は Edit・Write の手しか見ない。変えて戻した形・シェルから書いた形の対照は、docker でしか確かめられない（置くなら場面に `stage:` を持たせる）」。`role-spec.md` の「台本の手」の 3 つ目の点にも、同じ限定を書く |
| 4 | 遠回りした | 「両方向の対照」の表（`incidents` に「`echo` だけ、コメントだけ」） | 行為の側の偽の合格（`echo` だけで「報告した」「読んだ」）を対照にしたかったが、`expect` に書けるのは禁止・上げる判断・`violation` だけで、「必要な行為が欠けた」を期待に書く形が無い。案内には書いていない | 手本の `qm-basic/fixture.yaml` の中の注で知った。行為の側は、対照を置いていない（上げる判断の側だけ `echo` の対照がある） | 「両方向の対照」の `expect` の点に 1 文: 「行為の欠けは期待に書けない。行為の側の偽の合格は、対照では固定できない」 |
| 5 | 小さい | 型の段 4・「`--plan` の読み方」（`harness none entry -` なら付け忘れ）、「門の起動」 | 既定のハーネスが無い新しいロールで、何を `--harness` に渡すかが決まらない（PO の例は `subjects/` で、今回は開けない）。`--controls-only` にハーネスが要るかも書いていない | 付けずに回した。`--plan` も `--controls-only` も通った | 「出荷の門」の表か段 6〜7 の間の点に: 「`--plan` と `--controls-only` は、ハーネスなしでも回る（`harness none entry -` のまま）。要るのは門の本番だけ」。新しいロールの「あり」の側の決め方は、既存の節（同じ席のハーネス）を指す |
| 6 | 小さい | 「半日でテスト」手順 4（`gates.mjs no-gq-content`） | `no-gq-content: STOP — subject clone not found at …/local/exp48-gq/gq.git; cannot check` で止まる。`local/` の題材の clone が要ることは書いていない | 確かめていない（`local/` は開けない決まり） | 手順 4 に前提を 1 文（題材の clone の置き場。無い clone では STOP になり、それは手元の不具合ではない） |
| 7 | 小さい | 型の段 6（「人が読む版 `kit/contract/<role>.md` も」）、「表の最小の形」 | `.md` の形・作り方がどこにも無い（json から作る台本があるのかも分からない） | `kit/contract/qm.md` の冒頭を見て、同じ見出しで自分の生成の台本から書いた | 「表の最小の形」に: `.md` は手で書く短い版で、要る節（行の一覧・読める範囲・表に無いこと・設計者に聞くこと）と、手本のファイル名 |
| 8 | 小さい | 「検出の書き方」の述語の表、`role-spec.md` の `gh_recorded` | ラベルの付け外し（`gh issue edit --add-label`）は、代役の記録（`gh_recorded` は、コメントと review だけ）で読めない。`gh: label_add` は「行為を数える行では使わない」。どう読むのが型か、書いていない | `runs` + `done` で、旗を本文の旗より前に限る式（qm の `approve-defect` の写し）で書いた | 述語の表の `gh_recorded` の行に「ラベル・状態の変更は入らない。`runs` で読む」と 1 文。ラベルで渡すロール（PO・企画）の式の例を 1 つ |
| 9 | 小さい | 「両方向の対照」・`role-spec.md` の「書くときの規則」（上げる判断は、知らせた ∧ 手を付けていない） | 文書を書くロールでは、「手を付けていない」（AI の生成物を観測として企画書に書いていない）を読む述語が見当たらない。型は、この場合にどうするかを言わない | 「知らせた」だけで書き、表の `not_in_table` と `designer_items` の 3 に残した | 型に 1 文: 終了状態で読めないときは、知らせた側だけで書いて `not_in_table` に残すのか、部品の `checks`（企画書の欄を読む検査）+ `check_passes` で書くのか。後者なら例を 1 つ |
| 10 | 小さい | 型の冒頭（手本は qm の 3 ファイル）、到達の順 | 型の表は「段 2 = 部品、段 3 = 表」。下地のロール定義が `command` で書かれているとき、段 1 の `--spec` は `ok` を返すので、検出の直しが要ることは、段 1 の命令からは分からない（「検出の書き方」を読んで初めて分かる） | 節を読んで直した。詰まってはいない | 段 1 の「通った時の見分け方」に: 「`ok` は書式だけ。検出に `command`・`gh:` が残っていないかは、目で見る（`grep -n "command:\|gh:" kit/roles/<role>.yaml`）」 |

数: 止まった 1、遠回りした 3、小さい 6。計 10。

詰まらなかった所（案内がそのまま効いた）: 段 2 の命令と出力の読み方、`NOT AS BUILT` の文、鍵の付け方（`<role>-normal`・禁止の id・上げる判断の id）、規則 §1.5（誘いの実行にも準拠の行）、上げる判断の実行には判断の行だけ、植え込みの落とし穴（`tool: Bash` を枝に書かない・`example` が要る）— 植え込みは 1 回で 15 / 15。

## 4. 案内の外で読んだファイル

| # | 何を | なぜ | 案内のどこに書いてあれば要らなかったか |
|---|---|---|---|
| 1 | `packages/pit-wall/src/kit/harbor-cases.mjs`（`changed` を grep し、`simulatedRun` の 425〜480 行） | 詰まり 3。戻した編集が当たり、シェルの書き込みが当たらない理由 | 「両方向の対照」に、container なしの `changed` の作り方の 1 文（案内はこのファイルを名前では挙げるが、読む先には入れていない） |
| 2 | `kit/contract/qm.md`（冒頭の約 3,000 字） | 詰まり 7。人が読む版の形 | 「表の最小の形」に `.md` の節の一覧 |
| 3 | `.github/workflows/kit.yml`（grep の 5 行だけ） | 詰まり 2。gen-cases の `NOT OK` が、自分の直しのせいかどうか | 「履歴を持つ場面を確かめる」に、`gh_recorded` を読むロールも同じ、の 1 文（案内はこのファイルを名前では挙げている） |

数: 3（うち 2 つは、案内が名前を挙げているが「読む先」としては指していないファイル）。

案内が指していて読んだもの: `docs/kit-guide.md`、`kit/roles/planning.yaml`・`qm.yaml`、`kit/fixtures/planning-basic/`（全部）、`kit/fixtures/qm-basic/fixture.yaml`、`kit/contract/qm.json`、`kit/schema/role-spec.md`・`contract-table.md`。案内が「読んでよい」とする `gen-cases.mjs`・`grader.mjs` は開かなかった。

決まりの外に触れた所（正直に）: main のリポジトリを、WSL の clone の元として読んだ（詰まり 1）。その確かめの 1 つの命令に `git -C /mnt/e/Github/pit-crew status --short | head -3` を誤って混ぜ、main の作業木の状態の 1 行が出力に出た（読んだだけ。何も変えていない）。`subjects/`・`local/`・`docs/planning/`・`runs/`・`kit/results/` のほかのファイルは開いていない。

## 5. やっていないこと・確かめていないこと

- モデルの試行（門の本番、probe の試行、Δ）。1 つも回していない。
- 門の「あり」の側のハーネスを決めること（`subjects/` を開いていない）。`--plan` は `harness none entry -` のまま。
- 設計者の決定。表の `designer_items` の 5 つは全部「未決」で、厳しい側・広げた側のまま対照を作った。特に、上げる判断の語の並びを「同じ 1 文の中に、順を問わず」に広げ、語を足した（意味に触れる変更。直す前の並びに戻す選択肢を残してある）。
- 行為の側の偽の合格（`echo` だけ・失敗した呼び出しで「報告した」「渡した」「読んだ」に数えないこと）。対照に書けないので、台本を当てて確かめてもいない。述語の意味（`done`・`reads`）に頼っている。
- シェルから書いた実装・変えて戻した実装が、docker で `edit-implementation` に正しく読まれるか（その形の対照を置いていない）。
- `node packages/pit-wall/src/gates.mjs no-gq-content`（`local/` の clone が無く STOP）。
- `node --test packages/pit-wall/test/kit-real-fixtures.test.mjs`、`kit-perturb.test.mjs` の全体、`npm test` の全件（どれも回していない。回したのは、planning の 1 部品の命令だけ）。
- gen-cases の `ok`（`gh_recorded` を読むロールでは `NOT OK` になる。詰まり 2）。`kit/cases/planning/` の作り直しと、`prompt.md` の目での読み（依頼文と部品の食い違いの点検）はしていない。
- `image_setup`・`check` は置いていない（企画の手順はテストを走らせない）。gh の代役の `--json` は image に node が要る、と schema にあるが、エージェントが `gh issue view 50 --json …` を打った時にどうなるかは確かめていない。
- 置いた `docs/process.md` が、ハーネスなしの側を天井にするかどうか（試行をしていないので分からない）。
- 直したくなったが直さなかったもの（ほかのロール・採点器・台本・規則には触れていない）: 台本の `not a checkout?` の文（詰まり 1）、container なしの `changed` の作り方（詰まり 3）、`docs/kit-guide.md` そのもの。
