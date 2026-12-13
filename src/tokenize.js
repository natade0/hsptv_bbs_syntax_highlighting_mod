/**
 * @typedef {"comment" | "string" | "directive" | "module" | "number" | "label-definition" | "label-reference" | "command" | "function" | "variable" | "plain"} TokenType
 * @typedef {{ type: TokenType, text: string }} Token
 * @typedef {{ statementStart: boolean, firstArgument: boolean, previous: string, declaration: string, macroFunction: boolean, inMacroDefinition: boolean }} TokenizerState
 */

// 予約語・宣言命令・演算子・修飾子の定義（すべて小文字で比較する）
const commands = new Set(
  "if else repeat loop continue break return switch swend swbreak case goto gosub oncmd onexit onclick onkey onerror ctype global local int var str wstr sptr wptr double float pval comobj array".split(
    " ",
  ),
);
const declarations = new Set(
  "dim sdim ddim dimtype alloc newmod local int var array str double".split(" "),
);
const operators = new Set(["and", "or", "xor", "not"]);
const modifiers = new Set(["global", "local", "ctype"]);

// HSP では文頭の `a + 1` のような記法も複合代入（`a += 1` と同義）として扱われる
const shorthandAssignmentOperators = new Set(["+", "-", "/", "\\", "^", "|", "&"]);
// `*name` が乗算ではなくラベル参照になり得る直前トークン
const labelPrecedingTokens = new Set(["goto", "gosub", ",", "=", "("]);

// コメントや文字列リテラル内の記号を誤認しないよう、先に全体を一括マッチさせる
const patterns = [
  /\/\*[\s\S]*?(?:\*\/|$)|(?:\/\/|;)[^\r\n]*/, // ブロックコメント・行コメント（// または ;）
  /\{"(?:\\[\s\S]|"(?!\})|[^"\\])*(?:"\}|\\?$)/, // 複数行文字列（{" ... "}）
  /"(?:\\[^\r\n]|[^"\\\r\n])*"?|'(?:\\[^\r\n]|[^'\\\r\n])*'?/, // 単一行文字列・文字リテラル
  /\r\n|[\r\n]|[^\S\r\n]+/, // 改行・水平空白
  /\$[\da-f]*|0x[\da-f]+|0b[01]+|%\d+|\d+(?:\.\d+)?f?/, // 数値（16進/2進/10進）およびマクロ引数（%1 等）
  /[#@]?[\p{L}_][\p{L}\p{M}\p{N}_]*/u, // ディレクティブ（#...）・モジュール（@...）・識別子
  /\+\+|--|->|<<=?|>>=?|[+*/&|^-]=|==/, // 複数文字の演算子
  /./, // その他の 1 文字記号
];
const lexeme = new RegExp(patterns.map((pattern) => pattern.source).join("|"), "giu");
const identifierPattern = /^[\p{L}_]/u;
const labelNameStartPattern = /^[\p{L}_@]/u;
const assignmentPattern = /^(?:=|\+\+|--|->|[+*/&|^-]=|[<>]{2}=?)$/;

/**
 * 水平空白を読み飛ばし、次に意味のある字句の位置を返す。改行では停止する。
 * @param {string[]} words 字句に分割したソースコード。
 * @param {number} index 探索の開始位置。
 * @returns {number} 水平空白を飛ばした後のインデックス。
 */
function nextIndex(words, index) {
  while (index < words.length && /^[^\S\r\n]+$/.test(words[index])) index++;
  return index;
}

/**
 * 配列添字やモジュール修飾の後に代入系演算子が続くかを調べ、代入先の変数と命令呼び出しを区別する。
 * @param {string[]} words 字句に分割したソースコード。
 * @param {number} index 識別子の直後にある字句の位置。
 * @returns {boolean} 代入または変数を更新する式と判断した場合は true。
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
 * `*` が乗算演算子ではなくラベル（`*name`）の開始かどうかを文脈から判定する。
 * @param {string[]} words 字句配列。
 * @param {number} index `*` の位置。
 * @param {TokenizerState} state 解析状態。
 * @returns {boolean} ラベルの開始であれば true。
 */
function isLabelStart(words, index, state) {
  return (
    words[index] === "*" &&
    labelNameStartPattern.test(words[index + 1] ?? "") &&
    (state.statementStart || state.firstArgument || labelPrecedingTokens.has(state.previous))
  );
}

/**
 * 識別子を宣言文脈・予約語・代入先・既存シンボル表から分類し、必要に応じて解析状態を更新する。
 * @param {string} name 小文字化した識別子名。
 * @param {string[]} words 字句配列。
 * @param {number} next 直後の非空白字句の位置。
 * @param {TokenizerState} state 解析状態。
 * @param {Map<string, TokenType>} symbols これまでに解決した識別子の種別マップ。
 * @returns {TokenType} 決定したトークン種別。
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

  // 登録済みシンボルを優先し、未登録なら位置と直後の `(` から推定する
  return (
    symbols.get(name) ??
    (state.statementStart ? "command" : words[next] === "(" ? "function" : "variable")
  );
}

/**
 * 空白、コメント、改行を保持しながら HSP のソースコードを分類する。
 * @param {string} source 解析対象のソースコード。
 * @returns {Token[]} 入力順の字句。text を連結すると元のコードになる。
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
      // `#define` 定義内（`:`・`{ }`・`\` 継続行を含む）の `%1` 等はマクロ引数（変数）として扱う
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
      // `#define` は `\` 継続行なら改行をまたいで維持し、通常の改行で終了する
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
