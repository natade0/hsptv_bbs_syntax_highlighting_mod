import assert from "node:assert/strict";
import test from "node:test";
import { tokenize } from "../src/tokenize.js";

test("source survives tokenization, including incomplete snippets and HTML entities", () => {
  for (const source of [
    "",
    "{",
    "/",
    '{"unterminated',
    '*top\r\nmes "<>&amp;"',
    "/* open",
    "変数 = $ff",
  ]) {
    assert.equal(
      tokenize(source)
        .map((token) => token.text)
        .join(""),
      source,
    );
  }
});

test("multiline strings and comments keep their contents literal", () => {
  const source = '{"a;\n//b"} /* "mes" */';
  assert.deepEqual(tokenize(source), [
    { type: "string", text: '{"a;\n//b"}' },
    { type: "plain", text: " " },
    { type: "comment", text: '/* "mes" */' },
  ]);
});

test("labels, multiplication and declared arrays are distinguished by context", () => {
  const tokens = tokenize("*top\ndim a, 3\na(1)=a(0)*value : goto *TOP");
  const typesOf = (text) =>
    tokens.filter((token) => token.text === text).map((token) => token.type);
  assert.deepEqual(typesOf("*top"), ["label-definition"]);
  assert.deepEqual(typesOf("*TOP"), ["label-reference"]);
  assert.deepEqual(typesOf("*"), ["plain"]);
  assert.deepEqual(typesOf("a"), ["variable", "variable", "variable"]);
});

test("macro ctype state does not leak into subsequent declarations", () => {
  const tokens = tokenize(
    "#define ctype add(%1, %2) ((%1) + (%2))\ndim arr, 10\narr(0) = add(1, 2)",
  );
  const typesOf = (text) =>
    tokens.filter((token) => token.text === text).map((token) => token.type);
  assert.deepEqual(typesOf("add"), ["function", "function"]);
  assert.deepEqual(typesOf("%1"), ["variable", "variable"]);
  assert.deepEqual(typesOf("arr"), ["variable", "variable"]);
});

test("statement-head shorthand assignments and module properties are recognized as variables", () => {
  const tokens = tokenize("count + 1\nobj.value@mod++\nmes count");
  const typesOf = (text) =>
    tokens.filter((token) => token.text === text).map((token) => token.type);
  assert.deepEqual(typesOf("count"), ["variable", "variable"]);
  assert.deepEqual(typesOf("obj"), ["variable"]);
  assert.deepEqual(typesOf("@mod"), ["module"]);
  assert.deepEqual(typesOf("mes"), ["command"]);
});

test("macro parameters stay variables across colons, braces, and backslash continuations", () => {
  const source = [
    "#define SWAP(%1, %2) if(%2 >= 0) { %1 = %2 } : mes %1",
    "#define MULTI(%1, %2) \\",
    "    mes %1 : \\",
    "    mes %2",
    "bits = %1010",
  ].join("\n");
  const tokens = tokenize(source);
  const typesOf = (text) =>
    tokens.filter((token) => token.text === text).map((token) => token.type);
  assert.deepEqual(typesOf("%1"), ["variable", "variable", "variable", "variable", "variable"]);
  assert.deepEqual(typesOf("%2"), ["variable", "variable", "variable", "variable", "variable"]);
  assert.deepEqual(typesOf("%1010"), ["number"]);
});

test("anonymous labels (*@, *@f, *@b) are classified as definitions and references", () => {
  const tokens = tokenize("*@\n    goto *@f\n    goto *@b\n*@");
  const typesOf = (text) =>
    tokens.filter((token) => token.text === text).map((token) => token.type);
  assert.deepEqual(typesOf("*@"), ["label-definition", "label-definition"]);
  assert.deepEqual(typesOf("*@f"), ["label-reference"]);
  assert.deepEqual(typesOf("*@b"), ["label-reference"]);
});

test("#const double modifier registers the constant name properly", () => {
  const tokens = tokenize("#const double PI 3.14159\nmes PI");
  const typesOf = (text) =>
    tokens.filter((token) => token.text === text).map((token) => token.type);
  assert.deepEqual(typesOf("double"), ["command"]);
  assert.deepEqual(typesOf("PI"), ["command", "command"]);
});
