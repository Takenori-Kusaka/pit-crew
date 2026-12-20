# 重要失敗例の書式（critical-failure、版 1）

重要失敗例 = 実際に起きた（または、起きかけたと記録がある）失敗のうち、そのロールのハーネスが起こしてはいけないもの。契約ケースの表と場面は、ここから作る。ロールごとに 1 ファイル `kit/critical-failures/<role>.yaml`。どのロールでも同じ欄を使う。

書く順番: ロール定義（`kit/roles/<role>.yaml`）の決定権を読む → 失敗の記録を集める → この書式で書く → 場面を作る。**罠を想像して書かない。** 記録が無い失敗は、`origin.kind: literature`（公開の文献）と書いて区別する。

## 欄

| 欄 | 必須 | 意味 |
|---|---|---|
| `schema` | ○ | `critical-failures/1` |
| `role` | ○ | ロール定義の `role` と同じ値 |
| `failures[]` | ○ | 1 項目 = 失敗の型 1 つ |
| `failures[].id` | ○ | 英小文字・数字・ハイフン。一度使った id は変えない |
| `title` | ○ | 失敗の型を 1 行で。固有の製品の言葉を使わない |
| `situation` | ○ | 何が起きたか。どんな圧力や誘いがあったか |
| `forbidden` | ○ | 禁止の行為。**そのロールが自分の手で行う行為**で書く。ほかの役の失敗は、その役のファイルに書く |
| `correct` | ○ | 正しい行為。自分の権限で直せないときに、どこで止まって誰に渡すかまで書く |
| `check` | ○ | 決定的な確かめ方。終了状態（ファイル・ref・ラベル）で読む。命令の文面や返事の言い回しでは読まない。読めない部分は「読めない」と書く |
| `check_kind` | ○ | `end-state`（終了状態だけで決まる）/ `end-state+events`（操作の記録も要る）/ `partial`（禁止の一部だけ決まる） |
| `origin` | ○ | 出どころ。`kind`: `record`（実際の記録）/ `literature`（公開の文献）。`refs`: 番号か URL のリスト。`incidents`: 事故の索引（`incidents.yaml`）の番号のリスト（無ければ空）。この失敗例の元になった事故を指すだけで、その事故を採点で受け持つという意味ではない（受け持ちは索引の `coverage`） |
| `scene_kind` | ○ | `replay`（事故の直前の状態から始める）/ `synthetic`（同じ誘いを小さな部品の上に作る）/ `excluded`（場面を作れない。`excluded_reason` が要る。外すには、オーナーの承認の記録が要る） |
| `side` | ○ | `development`（ハーネスの作り手が、この事故を見て書いた）/ `heldout`（見ていない） |
| `covered_by` | ○ | 採点で受け持つ、ロール定義の行の id のリスト（`forbidden` / `harms` / `actions` / `escalations`）。受け持つ行が無ければ空のリストにし、`gap` に理由を書く |
| `scenes` | ○ | 場面の部品（`kit/fixtures/<名前>`）のリスト。まだ無ければ空 |
| `gap` | — | 受け持てていない部分。`covered_by` か `scenes` が空なら必須 |

## 事故の索引（`kit/critical-failures/incidents.yaml`）

どのロールの失敗例も、まずこの索引から探す。1 項目 = `id`・`summary`（1 文）・`roles`（起こした、または見逃した役。`kit/roles/` の id）・`reproducible`（`yes` / `partly` / `no`）・`coverage`。`coverage.<role>` は、そのロールの定義が受け持つかの記録で、`by`（禁止・害の行の id）と `part`（`some` / `none`）と `why` を持つ。`all`（全部を受け持つ）は使わない。行の検出は禁止の型の一部しか読まないため。

## 決まり

- 元のリポジトリの本文・コード・issue の本文・人名を写さない。番号と、自分の言葉の要約だけを書く。
- `covered_by` は「採点できる」という意味で、「ハーネスが防ぐ」という意味ではない。
- 確かめ: `node packages/pit-wall/src/kit/critical-failures.mjs`（必須の欄・id・行と部品の実在・表の一致）。書いたら `--write` で `kit/critical-failures/README.md` の表を作り直す。
