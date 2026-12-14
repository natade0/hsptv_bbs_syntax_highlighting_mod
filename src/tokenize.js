/**
 * 字句の分類種別（CSS クラス名 `hsp-<type>` と対応する）
 * - `comment`: 行コメント（`//`, `;`）・ブロックコメント（`/* ... *\/`）
 * - `string`: 単一行文字列（`"..."`, `'...'`）・複数行文字列（`{"..."}`）
 * - `directive`: プリプロセッサ命令（`#define`, `#const`, `#deffunc` など）
 * - `module`: モジュール修飾子（`@mod`, `@` など）
 * - `number`: 整数・実数・16進数・2進数リテラル
 * - `label-definition`: 文頭のラベル定義（`*top`, `*@` など）
 * - `label-reference`: `goto` / `gosub` 等から参照されるラベル（`*top`, `*@f`, `*@b` など）
 * - `command`: 命令・制御文・宣言修飾子・定数・通常マクロ
 * - `function`: 値を返す関数・`ctype` マクロ・`*cfunc` 系関数
 * - `variable`: 変数・配列変数・マクロ引数（`%1` 等）
 * - `plain`: 空白・改行・記号・論理演算子（`and`, `or`, `xor`, `not`）
 * @typedef {"comment" | "string" | "directive" | "module" | "number" | "label-definition" | "label-reference" | "command" | "function" | "variable" | "plain"} TokenType
 */

/**
 * 字句解析で出力される 1 トークン
 * @typedef {Object} Token
 * @property {TokenType} type 字句の分類種別
 * @property {string} text 元のソースコードから切り出した生テキスト（全要素を連結すると元文字列と一致する）
 */

/**
 * 字句解析ループ中に引き回す文脈状態
 * @typedef {Object} TokenizerState
 * @property {boolean} statementStart 現在の字句が文頭（行頭や `:`, `{`, `}` の直後）にあるか
 * @property {boolean} firstArgument 直前に文頭の命令があり、その第 1 引数の位置にいるか（`oncmd *label` 等の判定に使用）
 * @property {string} previous 直前の非空白・非コメント字句の小文字テキスト
 * @property {string} declaration 直前の宣言キーワード（`#define`, `#const`, `#deffunc`, `dim` 等。宣言待ちでないときは空文字）
 * @property {boolean} macroFunction `#define` の修飾子として `ctype` が指定されたか（関数マクロ判定に使用）
 * @property {boolean} inMacroDefinition `#define` の定義本体内にいるか（`:`・`{ }`・`\` 継続行をまたいで `%1` 引数を変数扱いするために維持）
 */

/**
 * 事前登録が必要な予約語・制御文・特殊命令・引数型（比較はすべて小文字で行う）
 *
 * HSP は文脈だけでは配列代入と制御文・ラベル参照を区別できない構文がある:
 * - `aa(a) = 1`（配列変数への代入）と `if(a) = 1`（制御文の条件式）
 * - `onexis *test`（変数への乗算）と `onexit *test`（割り込みラベル登録）
 *
 * このため、`if`・`return`・`repeat`・`onexit` 等の制御文・特殊命令や、
 * `#func` / `#deffunc` で使う引数型（`int`, `str`, `double`, `pval`, `comobj` 等）を
 * あらかじめ辞書へ登録しておく。
 * @type {Set<string>}
 */
const commands = new Set(
  "if else repeat loop continue break return switch swend swbreak case goto gosub oncmd onexit onclick onkey onerror ctype global local int var str wstr sptr wptr double float pval comobj array".split(
    " ",
  ),
);

/**
 * 直後の識別子を変数として宣言・初期化する命令および仮引数型
 * - `dim` 系: `dim`, `sdim`, `ddim`, `dimtype`, `alloc`, `newmod`
 * - `#deffunc` / `#defcfunc` 系の仮引数型: `local`, `int`, `var`, `array`, `str`, `double`
 * @type {Set<string>}
 */
const declarations = new Set(
  "dim sdim ddim dimtype alloc newmod local int var array str double".split(" "),
);

/**
 * 式中の論理演算子（識別子として色分けせずプレーンテキストのままにする）
 * @type {Set<string>}
 */
const operators = new Set(["and", "or", "xor", "not"]);

/**
 * `#define` / `#func` / `#deffunc` 等の直後に付き得る修飾子
 * @type {Set<string>}
 */
const modifiers = new Set(["global", "local", "ctype"]);

/**
 * HSP 特有のイコールを省略した複合代入演算子（文頭の `a + 1` は `a += 1`、`a - 1` は `a -= 1` と同義）
 *
 * `a * b` も仕様上は省略代入になり得るが、`oncmd *label` 等のラベル参照と誤認しやすいため除外している。
 * @type {Set<string>}
 */
const shorthandAssignmentOperators = new Set(["+", "-", "/", "\\", "^", "|", "&"]);

/**
 * `*name` が乗算ではなくラベル参照になり得る直前トークン
 *
 * 例: `goto *test`, `gosub *test`, `a, *test`, `a = *test`, `goto (*test)`
 * @type {Set<string>}
 */
const labelPrecedingTokens = new Set(["goto", "gosub", ",", "=", "("]);

/**
 * ソースコードを字句分割するための正規表現パターン一覧（先頭から優先マッチ）
 *
 * コメントや文字列リテラル内の記号・キーワードを誤認しないよう、識別子より先にリテラル全体を一括マッチさせる。
 * また、未終端の `/*` や `{"` でも入力全体を壊さず復元できるよう末尾 `$` まで許容している。
 * @type {RegExp[]}
 */
const patterns = [
  /\/\*[\s\S]*?(?:\*\/|$)|(?:\/\/|;)[^\r\n]*/, // ブロックコメント・行コメント（// または ;）
  /\{"(?:\\[\s\S]|"(?!\})|[^"\\])*(?:"\}|\\?$)/, // 複数行文字列（{" ... "}）
  /"(?:\\[^\r\n]|[^"\\\r\n])*"?|'(?:\\[^\r\n]|[^'\\\r\n])*'?/, // 単一行文字列・文字リテラル
  /\r\n|[\r\n]|[^\S\r\n]+/, // 改行・水平空白
  // 数値リテラル（整数・実数 `0.03`/`2f`、2進 `%0101`/`0b01`、16進 `$ff`/`0x30`）およびマクロ引数（`%1` 等）
  // ※ `a = $` のような入力途中の記述でも壊れないよう `$` の後続は 0 文字以上（`*`）を許容する
  /\$[\da-f]*|0x[\da-f]+|0b[01]+|%\d+|\d+(?:\.\d+)?f?/,
  /[#@]?[\p{L}_][\p{L}\p{M}\p{N}_]*/u, // ディレクティブ（#...）・モジュール（@...）・識別子（日本語含む）
  /\+\+|--|->|<<=?|>>=?|[+*/&|^-]=|==/, // 複数文字の演算子（`==` を `=` より先に切り出す）
  /./, // その他の 1 文字記号
];

/**
 * `patterns` を結合した字句分割用の正規表現
 * @type {RegExp}
 */
const lexeme = new RegExp(patterns.map((pattern) => pattern.source).join("|"), "giu");

/**
 * 通常の識別子（Unicode 文字または `_` で始まる語）を判定する正規表現
 * @type {RegExp}
 */
const identifierPattern = /^[\p{L}_]/u;

/**
 * `*` の直後に続いてラベル名になり得る先頭文字（Unicode 文字・`_`・`@`）を判定する正規表現
 * @type {RegExp}
 */
const labelNameStartPattern = /^[\p{L}_@]/u;

/**
 * 文頭の変数代入・更新・COM 操作を表す演算子（`=`, `++`, `--`, `->`, 複合代入, シフト）を判定する正規表現
 * @type {RegExp}
 */
const assignmentPattern = /^(?:=|\+\+|--|->|[+*/&|^-]=|[<>]{2}=?)$/;

/**
 * 水平空白を読み飛ばし、次に意味のある字句の位置を返す（改行では停止する）
 * @param {string[]} words 字句に分割したソースコード
 * @param {number} index 探索の開始位置
 * @returns {number} 水平空白を飛ばした後のインデックス
 */
function nextIndex(words, index) {
  while (index < words.length && /^[^\S\r\n]+$/.test(words[index])) index++;
  return index;
}

/**
 * 識別子の後続トークンから、代入・変数更新の左辺か（命令呼び出しか）を判別する
 *
 * 判別例（文頭でのみ呼ばれる）:
 * - `× if(1) == (1)` / `if(1) > (1)` → 比較式のため変数ではない
 * - `〇 ff(1)++` / `ff(1)--` / `ff(1) += (1)` / `ff(1) &= (1)` → 配列変数の更新
 * - `〇 a + b` / `a - b` / `a >> b` → HSP 特有のイコール省略記法
 * - `〇 obj -> "Method"` → COM オブジェクト操作（変数の扱い）
 * @param {string[]} words 字句に分割したソースコード
 * @param {number} index 識別子の直後にある字句の位置
 * @returns {boolean} 代入または変数を更新する式と判断した場合は true
 */
function followsAssignment(words, index) {
  // メンバーアクセス（.prop）やモジュール修飾（@mod）を読み飛ばす
  while (words[index] === ".") index = nextIndex(words, index + 2);
  if (words[index]?.startsWith("@")) index = nextIndex(words, index + 1);

  // 配列の添字 `a(0, 1)` が続く場合は対応する閉じ括弧まで読み飛ばす
  if (words[index] === "(") {
    let depth = 0;
    do {
      const word = words[index++];
      if (word === undefined || /^[\r\n]/.test(word)) return false;
      if (word === "(") depth++;
      if (word === ")") depth--;
    } while (depth);
    index = nextIndex(words, index);
  }

  const nextWord = words[index] ?? "";
  return assignmentPattern.test(nextWord) || shorthandAssignmentOperators.has(nextWord);
}

/**
 * `*` が乗算演算子ではなくラベル（`*name` や特殊ラベル `*@`, `*@f`, `*@b`）の開始かを文脈から判定する
 *
 * 判別例:
 * - `〇 *top` / `*label@mod` / `*@` → 文頭のためラベル定義
 * - `〇 goto *test` / `goto*test` / `goto (*test)` / `onexit goto *test` / `button gosub *test` → ラベル参照
 * - `〇 a, *test` / `a,*test` / `a = *test` / `a=*test` → ラベル参照
 * - `× a * test` / `a*test` → 乗算演算子
 * @param {string[]} words 字句配列
 * @param {number} index `*` の位置
 * @param {TokenizerState} state 解析状態
 * @returns {boolean} ラベルの開始であれば true
 */
function isLabelStart(words, index, state) {
  return (
    words[index] === "*" &&
    labelNameStartPattern.test(words[index + 1] ?? "") &&
    (state.statementStart || state.firstArgument || labelPrecedingTokens.has(state.previous))
  );
}

/**
 * 識別子を宣言文脈・予約語・代入先・既存シンボル表から分類し、必要に応じて解析状態を更新する
 *
 * 宣言ディレクティブによるシンボル登録ルール:
 * - `#define ctype` / `#cfunc` / `#defcfunc` / `#modcfunc` → `function`（値を返す関数・関数マクロ）
 * - `#define` / `#const` / `#func` / `#deffunc` / `#modfunc` → `command`（命令・定数・通常マクロ）
 * - `dim` 系・引数型（`int`, `str`, `double`, `var`, `array`, `local`） → `variable`
 * @param {string} name 小文字化した識別子名
 * @param {string[]} words 字句配列
 * @param {number} next 直後の非空白字句の位置
 * @param {TokenizerState} state 解析状態
 * @param {Map<string, TokenType>} symbols これまでに解決した識別子の種別マップ
 * @returns {TokenType} 決定したトークン種別
 */
function classifyIdentifier(name, words, next, state, symbols) {
  // `#define global ctype ...` や `#const double ...` のような宣言に続く修飾子
  if (
    state.declaration &&
    (modifiers.has(name) || (state.declaration === "#const" && name === "double"))
  ) {
    if (name === "ctype") state.macroFunction = true;
    return "command";
  }

  // `#define` / `#func` / `#cfunc` / `#const` / `dim` 等の直後に現れる宣言対象の識別子
  if (state.declaration) {
    /** @type {TokenType} */
    let type = "variable";
    if (state.declaration.endsWith("cfunc") || state.macroFunction) {
      type = "function";
    } else if (
      state.declaration.endsWith("func") ||
      state.declaration === "#define" ||
      state.declaration === "#const"
    ) {
      type = "command";
    }
    symbols.set(name, type);
    state.declaration = "";
    state.macroFunction = false;
    return type;
  }

  if (commands.has(name) || declarations.has(name)) {
    if (declarations.has(name)) state.declaration = name;
    return "command";
  }
  if (operators.has(name)) return "plain";

  // 文頭で代入演算子が続く識別子は変数として登録する
  if (state.statementStart && followsAssignment(words, next)) {
    symbols.set(name, "variable");
    return "variable";
  }

  // 登録済みシンボルを優先し、未登録なら位置（文頭なら命令）と直後の `(`（あれば関数）から推定する
  return (
    symbols.get(name) ??
    (state.statementStart ? "command" : words[next] === "(" ? "function" : "variable")
  );
}

/**
 * 空白、コメント、改行を保持しながら HSP のソースコードを分類する
 * @param {string} source 解析対象のソースコード
 * @returns {Token[]} 入力順の字句配列（各 `text` を連結すると元のソースコードになる）
 */
export function tokenize(source) {
  const words = source.match(lexeme) ?? [];
  /** @type {Map<string, TokenType>} */
  const symbols = new Map();
  /** @type {Token[]} */
  const tokens = [];
  /** @type {TokenizerState} */
  const state = {
    statementStart: true,
    firstArgument: false,
    previous: "",
    declaration: "",
    macroFunction: false,
    inMacroDefinition: false,
  };

  for (let index = 0; index < words.length; index++) {
    let text = words[index];
    const name = text.toLowerCase();
    const next = nextIndex(words, index + 1);
    /** @type {TokenType} */
    let type = "plain";

    if (/^(?:;|\/\/|\/\*)/.test(text)) {
      type = "comment";
    } else if (/^(?:["']|\{")/.test(text)) {
      type = "string";
    } else if (text.startsWith("#")) {
      type = "directive";
      state.declaration = name;
      state.macroFunction = false;
      state.inMacroDefinition = name === "#define";
    } else if (text.startsWith("@")) {
      type = "module";
    } else if (/^[\d$%]/.test(text)) {
      // `#define` 定義内（`:`・`{ }`・`\` 継続行を含む）の `%1`, `%2` 等は 2 進数ではなくマクロ引数（変数）として扱う
      type = state.inMacroDefinition && /^%[1-9]\d*$/.test(name) ? "variable" : "number";
    } else if (isLabelStart(words, index, state)) {
      text += words[++index];
      type = state.statementStart ? "label-definition" : "label-reference";
    } else if (identifierPattern.test(text)) {
      type = classifyIdentifier(name, words, next, state, symbols);
    }

    tokens.push({ type, text });

    // 改行やマルチステートメント区切り（:）・ブロック境界（{ }）で文の状態をリセットする
    if (/^[\r\n]/.test(text) || text === ":" || text === "{" || text === "}") {
      const isLineBreak = /^[\r\n]/.test(text);
      // `#define` は末尾 `\` の継続行なら改行をまたいで維持し、通常の改行で終了する
      if (isLineBreak && state.previous !== "\\") state.inMacroDefinition = false;
      state.statementStart = true;
      state.firstArgument = false;
      state.declaration = "";
      state.macroFunction = false;
      state.previous = "";
    } else if (type !== "comment" && /\S/.test(text)) {
      state.firstArgument = state.statementStart && type === "command";
      state.statementStart = false;
      state.previous = name;
    }
  }

  return tokens;
}
