# hsptv-bbs-syntax-highlight

HTML の `<pre>` に書いた HSP (Hot Soup Processor) のコードを色分けする ES モジュールです。ランタイム依存はありません。同じライブラリを使った HSPTV!掲示板用の非公式 MOD もこのリポジトリに含まれます。

## ビルド

Windows では Node.js と npm をインストールしてから、`script\build.bat` をダブルクリックするか、リポジトリ直下で `npm run build:windows` を実行してください。初回はバッチが開発依存をインストールしてからビルドします。

リポジトリ直下で `npm ci`、`npm run build` を順に実行すると、Rollup が CSS を含む圧縮済み ES モジュールを `dist/` と `docs/dist/` に生成します。npm パッケージ名は `hsptv-bbs-syntax-highlight` です。

## HTML で使う

次の HTML をリポジトリ直下に置き、HTTP サーバーから開くと、`language-hsp` クラスの付いたすべての `pre` に色が付きます。テーマの CSS もモジュールが読み込みます。

```html
<script type="module" src="./dist/hsptv-bbs-syntax-highlight.min.js"></script>
<pre class="language-hsp">
repeat 3
    mes "こんにちは"
loop</pre>
```

`<pre class="language-hsp hsp-interactive">` と指定すると左側に行番号が付きます。`goto *ee` の `*ee` をクリックすると同じブロックの定義へ移動し、定義をクリックすると元の参照に戻ります。識別子にマウスを重ねると同じ名前も強調されます。

npm 公開後は、上の `src` を `https://cdn.jsdelivr.net/npm/hsptv-bbs-syntax-highlight@1.0.0/dist/hsptv-bbs-syntax-highlight.min.js` に変更して使えます。バンドラーを使う場合は `npm install hsptv-bbs-syntax-highlight` の後、エントリーポイントで `import "hsptv-bbs-syntax-highlight"` を実行します。

任意のクラス名も指定できます。次の例は `<pre class="sample">` を対象にします。後から追加したコードにも、追加後に同じ関数を呼び出して適用できます。

```html
<script type="module">
  import { highlightAll } from "./dist/hsptv-bbs-syntax-highlight.min.js";
  highlightAll("sample");
</script>
```

- `highlightAll(className = "language-hsp", doc = document, options)` はクラス名を1つ受け取り、該当する `pre` にテーマと色分けを適用します。
- `highlight(pre, options)` は指定した要素のテキストを色分けします。テーマも自動で適用します。
- `tokenize(source)` は文字列を `{ type, text }` の配列に分解します。パッケージの入口から DOM のない環境でも使えます。

コピー、行番号、ラベル移動は `pre` の属性 `data-hsp-copy`、`data-hsp-lines`、`data-hsp-labels` で個別に指定できます。値は `true` または `false` です。通常はすべてオフ、`hsp-interactive` を付けると行番号とラベル移動がオンになります。また、複数の `pre` に `data-hsp-shared-symbols` 属性を付けると、ブロックをまたいで同じ識別子をホバー強調できます。

配色テーマは `data-hsp-theme` 属性で `light`（既定）、`dark`、`auto`（OS の `prefers-color-scheme` に連動）を指定できます。JavaScript から `highlight(pre, { theme: "dark" })` のように `options.theme` で指定することもできます。トークン色などは CSS カスタムプロパティ（`--hsp-*`）で上書き可能です。属性を動的に変更した後は `highlight(pre)` で反映してください。

## 掲示板 MOD をビルドする

リポジトリ直下で対象ブラウザーのコマンドを実行してください。Node.js の標準モジュールのみでビルドします。

| ブラウザー | コマンド                | 出力                                   |
| ---------- | ----------------------- | -------------------------------------- |
| Chrome     | `npm run build:chrome`  | `extension/dist/hsptv-bbs-chrome.zip`  |
| Firefox    | `npm run build:firefox` | `extension/dist/hsptv-bbs-firefox.xpi` |

Chrome では ZIP を展開し、`chrome://extensions` のデベロッパーモードで「パッケージ化されていない拡張機能を読み込む」から展開先を選びます。Firefox では `about:debugging#/runtime/this-firefox` の「一時的なアドオンを読み込む」で XPI を選びます。生成する XPI は開発用の未署名版です。

MOD は `hsp.tv/play/pforum.php` の投稿本文内の `pre` に色分け、行番号、コピー操作を追加します。同じコードブロック内の識別子はマウスを重ねると強調されます。ラベル参照をクリックすると定義位置に移動し、定義をクリックすると元の参照に戻ります。

投稿をまたいで同じ識別子を強調できます。コピーボタンはコードの下にあり、ブラウザーの言語に合わせて日本語または英語で結果を表示します。

ユーザースクリプトとして使う場合は、リポジトリ直下で `npm run build:userscript` を実行し、生成した `extension/dist/hsptv-bbs.user.js` を Tampermonkey などに登録してください。

## npm 配布物の確認

リポジトリ直下で `npm pack --dry-run` を実行すると、公開対象のファイルを確認できます。ライブラリのコードとテーマは `src/`、掲示板固有のコードと Manifest V3 の設定は `extension/` にあります。

## 使い方と動作デモ（GitHub Pages）

`docs/` に、HSP コードを編集しながら色分けを確認できる日本語のガイドがあります。ローカルではリポジトリ直下で `python -m http.server 8000 --directory docs` を実行し、ブラウザーで `http://localhost:8000/` を開いてください。

公開元は GitHub の Settings → Pages → Deploy from a branch で `master` と `/docs` を選択します。[GitHub Pages の公開元の設定](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

デモは公開フォルダ内のビルド済みファイルを読み込みます。
