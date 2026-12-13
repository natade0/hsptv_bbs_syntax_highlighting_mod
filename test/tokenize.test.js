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
