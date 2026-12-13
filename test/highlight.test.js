import assert from "node:assert/strict";
import test from "node:test";
import { highlight } from "../src/highlight.js";

/**
 * DOM なしの Node.js 環境で highlight() のテーマ・クラス切り替えを検証する最小モック。
 * @param {string} source コード文字列。
 * @param {Record<string, string>} [dataset] 初期データ属性。
 */
function createMockPre(source, dataset = {}) {
  const classes = new Set();
  const makeNode = () => ({
    className: "",
    textContent: "",
    children: [],
    append(...items) {
      this.children.push(...items);
    },
    querySelectorAll() {
      return [];
    },
  });
  const doc = {
    createDocumentFragment: makeNode,
    createElement: makeNode,
  };
  return {
    ownerDocument: doc,
    textContent: source,
    dataset: { ...dataset },
    classList: {
      contains: (name) => classes.has(name),
      add: (...names) => names.forEach((name) => classes.add(name)),
      toggle: (name, force) => {
        if (force) classes.add(name);
        else classes.delete(name);
        return force;
      },
    },
    replaceChildren() {},
    after() {},
  };
}

test("highlight applies light, dark, and auto theme classes via dataset or options", () => {
  const pre = createMockPre('mes "hello"');

  // 既定はライトテーマ
  highlight(pre);
  assert.equal(pre.classList.contains("hsp-highlighted"), true);
  assert.equal(pre.classList.contains("hsp-theme-dark"), false);
  assert.equal(pre.classList.contains("hsp-theme-auto"), false);

  // data-hsp-theme="dark" でダークテーマを適用
  pre.dataset.hspTheme = "dark";
  highlight(pre);
  assert.equal(pre.classList.contains("hsp-theme-dark"), true);
  assert.equal(pre.classList.contains("hsp-theme-auto"), false);

  // data-hsp-theme="auto" で OS 連動テーマへ切り替え
  pre.dataset.hspTheme = "auto";
  highlight(pre);
  assert.equal(pre.classList.contains("hsp-theme-dark"), false);
  assert.equal(pre.classList.contains("hsp-theme-auto"), true);

  // options.theme は dataset より優先される
  highlight(pre, { theme: "light" });
  assert.equal(pre.classList.contains("hsp-theme-dark"), false);
  assert.equal(pre.classList.contains("hsp-theme-auto"), false);

  highlight(pre, { theme: "dark" });
  assert.equal(pre.classList.contains("hsp-theme-dark"), true);
  assert.equal(pre.classList.contains("hsp-theme-auto"), false);

  // 不正な値は安全にライトテーマへフォールバックする
  pre.dataset.hspTheme = "unknown";
  highlight(pre);
  assert.equal(pre.classList.contains("hsp-theme-dark"), false);
  assert.equal(pre.classList.contains("hsp-theme-auto"), false);
});
