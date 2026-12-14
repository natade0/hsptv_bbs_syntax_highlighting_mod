# hsptv-bbs-syntax-highlight

HTML の `<pre>` に書いた HSP (Hot Soup Processor) コードを色分けする、ランタイム依存なしの ES モジュールです。同じライブラリを使った HSPTV! 掲示板向けの非公式 MOD（ブラウザ拡張機能・ユーザースクリプト）もこのリポジトリに含まれます。

- **動作デモ・詳しい使い方**: https://natade0.github.io/hsptv_bbs_syntax_highlighting_mod/
- **npm**: https://www.npmjs.com/package/hsptv-bbs-syntax-highlight
- **GitHub**: https://github.com/natade0/hsptv_bbs_syntax_highlighting_mod

## 特徴

- **ゼロ依存・CSS 同梱**: モジュールを読み込むだけでテーマ CSS が自動適用されます
- **テーマ切り替え**: ライト・ダーク・OS 連動（`auto`）に対応し、CSS 変数（`--hsp-*`）で配色変更も可能です
- **インタラクティブ表示**: 行番号・コピーボタン（日英対応）・ラベルや関数/定数の定義元往復ジャンプ・`#define`/`#const` のホバーポップアップ・識別子強調を属性で個別に ON/OFF できます
- **字句解析 API 同梱**: DOM のない環境（Node.js 等）でも `tokenize()` 単体で利用できます

## クイックスタート

### HTML から使う（CDN）

`language-hsp` クラスを付けた `<pre>` が自動で色分けされます。

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/hsptv-bbs-syntax-highlight@2.1.0/dist/hsptv-bbs-syntax-highlight.min.js"
></script>

<pre class="language-hsp">
repeat 3
    mes "こんにちは"
loop</pre>
```

### npm で使う

```bash
npm install hsptv-bbs-syntax-highlight
```

```js
// 既定クラス（language-hsp）を自動で色分けする
import "hsptv-bbs-syntax-highlight";
```

```js
// 任意の要素・クラス名・テーマを指定して実行する
import { highlight, highlightAll, tokenize } from "hsptv-bbs-syntax-highlight";

highlightAll("sample", document, { theme: "dark" });
highlight(preElement, { theme: "auto" });
const tokens = tokenize('mes "こんにちは"');
```

## オプション・API の概要

`<pre>` にクラスや `data-hsp-*` 属性を付けることで表示を切り替えられます。属性を動的に変更した後は `highlight(pre)` で反映してください。

| 指定                      | 値・既定値                        | 説明                                                                           |
| ------------------------- | --------------------------------- | ------------------------------------------------------------------------------ |
| `class="hsp-interactive"` | クラス付与                        | 行番号・定義ジャンプ・定数ポップアップ・識別子強調をまとめて有効化             |
| `data-hsp-theme`          | `light`（既定） / `dark` / `auto` | ライト・ダーク・OS 連動テーマの切り替え                                        |
| `data-hsp-copy`           | `true` / `false`（既定）          | コード直後にコピーボタンを表示                                                 |
| `data-hsp-lines`          | `true` / `false`                  | 行番号表示を個別に指定                                                         |
| `data-hsp-labels`         | `true` / `false`                  | ラベル・`#deffunc`・`#define`・`#const` の往復ジャンプと定数ポップアップを指定 |
| `data-hsp-shared-symbols` | 論理属性                          | 複数コードブロック間で同じ識別子をホバー強調                                   |

- `highlight(pre, options)`: 指定した要素を色分け（`options.theme` は属性より優先）
- `highlightAll(className = "language-hsp", doc = document, options)`: 該当するすべての `<pre>` を色分け
- `tokenize(source)`: ソース文字列を `{ type, text }` の配列に分解（DOM 不要）

詳しいコード例や動作の確認は [動作デモ・使い方ページ](https://natade0.github.io/hsptv_bbs_syntax_highlighting_mod/) を参照してください。

## HSPTV! 掲示板向け非公式 MOD

`hsp.tv/play/pforum.php` の投稿内 `<pre>` に、色分け・行番号・コピーボタン・定義ジャンプ・定数ポップアップ・投稿をまたいだ識別子強調を追加します。

ビルド済みのファイルは [GitHub Releases](https://github.com/natade0/hsptv_bbs_syntax_highlighting_mod/releases) からダウンロードしてそのまま利用できます。

- **Chrome**: `hsptv-bbs-chrome.zip` を展開し、`chrome://extensions` のデベロッパーモードから「パッケージ化されていない拡張機能を読み込む」で読み込みます。
- **Firefox**: `about:debugging#/runtime/this-firefox` の「一時的なアドオンを読み込む」で `hsptv-bbs-firefox.xpi`（未署名）を選択します。
- **ユーザースクリプト**: `hsptv-bbs.user.js` を Tampermonkey 等に登録します。

手元でビルドする場合は、リポジトリ直下で以下を実行してください（Node.js 標準モジュールのみで動作します）。

| 対象                       | コマンド                   | 出力                                   |
| -------------------------- | -------------------------- | -------------------------------------- |
| Chrome 拡張機能            | `npm run build:chrome`     | `extension/dist/hsptv-bbs-chrome.zip`  |
| Firefox 拡張機能（未署名） | `npm run build:firefox`    | `extension/dist/hsptv-bbs-firefox.xpi` |
| ユーザースクリプト         | `npm run build:userscript` | `extension/dist/hsptv-bbs.user.js`     |

## 開発・ビルド

```bash
npm ci
npm run build        # dist/ と docs/dist/ を生成（Windows は npm run build:windows も可）
npm test             # ユニットテストを実行
npm run format:check # Prettier によるフォーマットチェック
```

## ライセンス

MIT
