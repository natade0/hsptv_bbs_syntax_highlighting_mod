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

// Match a whole literal or comment before looking for identifiers inside it.
const patterns = [
  /\/\*[\s\S]*?(?:\*\/|$)|(?:\/\/|;)[^\r\n]*/, // comments
  /\{"(?:\\[\s\S]|"(?!\})|[^"\\])*(?:"\}|\\?$)/, // multiline string
  /"(?:\\[^\r\n]|[^"\\\r\n])*"?|'(?:\\[^\r\n]|[^'\\\r\n])*'?/,
  /\r\n|[\r\n]|[^\S\r\n]+/,
  /\$[\da-f]*|0x[\da-f]+|0b[01]+|%\d+|\d+(?:\.\d+)?f?/,
  /[#@]?[\p{L}_][\p{L}\p{M}\p{N}_]*/u,
  /\+\+|--|->|<<=?|>>=?|[+*/&|^-]=|==/,
  /./,
];
const lexeme = new RegExp(patterns.map((pattern) => pattern.source).join("|"), "giu");
const identifier = /^[\p{L}_]/u;
const assignment = /^(?:=|\+\+|--|->|[+*/&|^-]=|[<>]{2}=?)$/;

/**
 * @param {string[]} words 字句に分割したソースコード。
 * @param {number} index 探索の開始位置。
 * @returns {number} 水平空白を読み飛ばした位置。改行では停止する。
 */
function nextIndex(words, index) {
  while (index < words.length && /^[^\S\r\n]+$/.test(words[index])) index++;
  return index;
}

/**
 * 配列の添字やモジュール名に続く演算子を調べ、代入先と関数呼び出しを区別する。
 * @param {string[]} words 字句に分割したソースコード。
 * @param {number} index 識別子の直後にある字句の位置。
 * @returns {boolean} 代入または変数を更新する式と判断した場合は true。
 */
function followsAssignment(words, index) {
  while (words[index] === ".") index = nextIndex(words, index + 2);
  if (words[index]?.startsWith("@")) index = nextIndex(words, index + 1);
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
  return (
    assignment.test(words[index]) || ["+", "-", "/", "\\", "^", "|", "&"].includes(words[index])
  );
}

/**
 * 空白、コメント、改行を保持しながら HSP のソースコードを分類する。
 * @param {string} source 解析対象のソースコード。
 * @returns {{type: string, text: string}[]} 入力順の字句。text を連結すると元のコードになる。
 */
export function tokenize(source) {
  const words = source.match(lexeme) ?? [];
  const symbols = new Map();
  const tokens = [];
  let statementStart = true;
  let firstArgument = false;
  let previous = "";
  let declaration = "";
  let macroFunction = false;

  for (let index = 0; index < words.length; index++) {
    let text = words[index];
    const name = text.toLowerCase();
    const next = nextIndex(words, index + 1);
    let type = "plain";

    if (/^(?:;|\/\/|\/\*)/.test(text)) type = "comment";
    else if (/^(?:["']|\{")/.test(text)) type = "string";
    else if (/^#/.test(text)) {
      type = "directive";
      declaration = name;
      macroFunction = false;
    } else if (/^@/.test(text)) type = "module";
    else if (/^[\d$%]/.test(text)) {
      type = name.startsWith("%") && declaration === "#parameters" ? "variable" : "number";
    } else if (
      text === "*" &&
      /^[\p{L}_@]/u.test(words[index + 1] ?? "") &&
      (statementStart || firstArgument || ["goto", "gosub", ",", "=", "("].includes(previous))
    ) {
      text += words[++index];
      type = statementStart ? "label-definition" : "label-reference";
    } else if (identifier.test(text)) {
      if (declaration && modifiers.has(name)) {
        type = "command";
        if (name === "ctype") macroFunction = true;
      } else if (declaration && declaration !== "#parameters") {
        if (declaration.endsWith("cfunc") || macroFunction) type = "function";
        else if (
          declaration.endsWith("func") ||
          declaration === "#define" ||
          declaration === "#const"
        )
          type = "command";
        else type = "variable";
        symbols.set(name, type);
        declaration = declaration === "#define" ? "#parameters" : "";
      } else if (commands.has(name) || declarations.has(name)) type = "command";
      else if (operators.has(name)) type = "plain";
      else if (statementStart && followsAssignment(words, next)) {
        type = "variable";
        symbols.set(name, type);
      } else {
        type =
          symbols.get(name) ??
          (statementStart ? "command" : words[next] === "(" ? "function" : "variable");
      }
      if (type === "command" && declarations.has(name)) declaration = name;
    }
    tokens.push({ type, text });
    if (/^[\r\n]/.test(text) || text === ":" || text === "{" || text === "}") {
      statementStart = true;
      firstArgument = false;
      declaration = "";
      previous = "";
    } else if (type !== "comment" && /\S/.test(text)) {
      firstArgument = statementStart && type === "command";
      statementStart = false;
      previous = name;
    }
  }
  return tokens;
}
