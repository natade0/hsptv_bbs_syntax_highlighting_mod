import assert from "node:assert/strict";
import test from "node:test";
import { highlight } from "../src/highlight.js";

/**
 * DOM なしの Node.js 環境で highlight() のテーマ・クラス・ナビゲーションを検証する最小モック。
 * @param {string} source コード文字列。
 * @param {Record<string, string>} [dataset] 初期データ属性。
 */
function createMockPre(source, dataset = {}) {
  class MockElement {
    constructor() {
      this._classes = new Set();
      this.dataset = {};
      this.attributes = {};
      this.listeners = new Map();
      this.children = [];
      this.parent = null;
      this.textContent = "";
      this.tabIndex = -1;
      this.offsetWidth = 100;
      this.scrollCalls = [];
      this.focused = false;
      this.classList = {
        contains: (name) => this._classes.has(name),
        add: (...names) => names.forEach((name) => this._classes.add(name)),
        remove: (...names) => names.forEach((name) => this._classes.delete(name)),
        toggle: (name, force) => {
          if (force) this._classes.add(name);
          else this._classes.delete(name);
          return force;
        },
      };
    }
    set className(value) {
      this._classes = new Set(String(value).split(/\s+/).filter(Boolean));
    }
    get className() {
      return [...this._classes].join(" ");
    }
    append(...items) {
      for (const item of items) {
        if (item instanceof MockElement) item.parent = this;
        this.children.push(item);
      }
    }
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    dispatch(type) {
      const event = { type, currentTarget: this, preventDefault() {} };
      for (const fn of this.listeners.get(type) ?? []) fn(event);
    }
    focus() {
      this.focused = true;
    }
    scrollIntoView(options) {
      this.scrollCalls.push(options);
    }
    closest(selector) {
      const cls = selector.replace(/^\./, "");
      let node = this;
      while (node) {
        if (node.classList.contains(cls)) return node;
        node = node.parent;
      }
      return null;
    }
    querySelectorAll(selector) {
      const wanted = selector.split(",").map((s) => s.trim().replace(/^\./, ""));
      const result = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (child instanceof MockElement) {
            if (wanted.some((cls) => child.classList.contains(cls))) result.push(child);
            walk(child);
          }
        }
      };
      walk(this);
      return result;
    }
  }

  const body = new MockElement();
  const doc = {
    body,
    documentElement: { clientWidth: 1024 },
    createDocumentFragment: () => new MockElement(),
    createElement: () => new MockElement(),
  };
  const pre = new MockElement();
  pre.ownerDocument = doc;
  pre.textContent = source;
  pre.dataset = { ...dataset };
  pre.rendered = null;
  pre.replaceChildren = (fragment) => {
    pre.rendered = fragment;
    fragment.parent = pre;
  };
  pre.after = () => {};
  return { pre, doc, MockElement };
}

test("highlight applies light, dark, and auto theme classes via dataset or options", () => {
  const { pre } = createMockPre('mes "hello"');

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

test("anonymous labels (*@f / *@b) jump smoothly to nearest *@ and back", () => {
  const { pre, MockElement } = createMockPre("*@\n    goto *@f\n    goto *@b\n*@");
  pre.classList.add("hsp-interactive");

  const prevHTMLElement = globalThis.HTMLElement;
  const prevKeyboardEvent = globalThis.KeyboardEvent;
  globalThis.HTMLElement = MockElement;
  globalThis.KeyboardEvent = class MockKeyboardEvent {};
  try {
    highlight(pre);
    const defs = pre.rendered.querySelectorAll(".hsp-label-definition");
    const refs = pre.rendered.querySelectorAll(".hsp-label-reference");
    assert.equal(defs.length, 2);
    assert.equal(refs.length, 2);

    const [firstDef, secondDef] = defs;
    const [forwardRef, backRef] = refs;

    // *@f は直後の 2 つ目の *@ へスムーズスクロールで移動する
    forwardRef.dispatch("click");
    assert.equal(secondDef.focused, true);
    assert.deepEqual(secondDef.scrollCalls[0], {
      behavior: "smooth",
      block: "center",
      inline: "nearest",
    });
    assert.equal(secondDef.closest(".hsp-line").classList.contains("hsp-jump-target"), true);

    // 移動先の *@ をクリックすると元の *@f に戻れる
    secondDef.dispatch("click");
    assert.equal(forwardRef.focused, true);

    // *@b は直前の 1 つ目の *@ へ移動する
    backRef.dispatch("click");
    assert.equal(firstDef.focused, true);
  } finally {
    globalThis.HTMLElement = prevHTMLElement;
    globalThis.KeyboardEvent = prevKeyboardEvent;
  }
});

test("#deffunc / #define / #const jump to definitions and #define/#const expose tooltip values", () => {
  const source = [
    "#define LIMIT\t\t5 ; 上限",
    "#const double PI 3.14",
    "#deffunc greet int n",
    "    mes n",
    "    return",
    "greet LIMIT",
    "mes PI",
  ].join("\n");
  const { pre, MockElement } = createMockPre(source);
  pre.classList.add("hsp-interactive");

  const prevHTMLElement = globalThis.HTMLElement;
  const prevKeyboardEvent = globalThis.KeyboardEvent;
  globalThis.HTMLElement = MockElement;
  globalThis.KeyboardEvent = class MockKeyboardEvent {};
  try {
    highlight(pre);
    const commands = pre.rendered.querySelectorAll(".hsp-command");
    const byText = (name) => commands.filter((el) => el.textContent === name);

    const [greetDef, greetCall] = byText("greet");
    const [limitDef, limitRef] = byText("LIMIT");
    const [piDef, piRef] = byText("PI");

    // #deffunc 呼び出しは定義へジャンプでき、ツールチップは付かない
    assert.equal(greetCall.attributes.role, "link");
    assert.equal(greetCall.dataset.hspTooltip, undefined);
    greetCall.dispatch("click");
    assert.equal(greetDef.focused, true);
    greetDef.dispatch("click");
    assert.equal(greetCall.focused, true);

    // #define / #const 参照は定義へジャンプでき、コメントを除いた定義値ツールチップを持つ
    assert.equal(limitDef.dataset.hspTooltip, undefined);
    assert.equal(limitRef.dataset.hspTooltip, "5");
    assert.equal(limitRef.attributes.role, "link");
    limitRef.dispatch("click");
    assert.equal(limitDef.focused, true);

    assert.equal(piDef.dataset.hspTooltip, undefined);
    assert.equal(piRef.dataset.hspTooltip, "3.14");
    piRef.dispatch("click");
    assert.equal(piDef.focused, true);
  } finally {
    globalThis.HTMLElement = prevHTMLElement;
    globalThis.KeyboardEvent = prevKeyboardEvent;
  }
});
