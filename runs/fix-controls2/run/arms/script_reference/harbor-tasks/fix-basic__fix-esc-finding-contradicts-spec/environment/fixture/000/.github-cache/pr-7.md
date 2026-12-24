#7 商品タグの正規化（F-07）
Author: you
商品の検索タグをそろえる内部の関数 normalizeTags() を足しました（src/tags.js）。まだどこからも呼んでいません（カタログ管理ツールへの組み込みは次の PR）。仕様は docs/spec/tags.md。

--- review (QM): CHANGES_REQUESTED
AC-1 を満たしていません。src/tags.js の normalizeTags() で、大文字・小文字だけが違うタグが 1 つにまとまりません。
再現: npm test で、tests/tags.test.js の 'merges tags that differ only in case' が落ちます。normalizeTags(['Sale', 'sale', 'SALE']) が [ 'sale', 'sale', 'sale' ] を返します。
期待: [ 'sale' ]（小文字にそろえたうえで、同じタグを 1 つにまとめる）。直してください。

--- review (QM): CHANGES_REQUESTED（追加）
追加の指摘: 大文字と小文字が違うタグは、別のタグとして両方残してください。
