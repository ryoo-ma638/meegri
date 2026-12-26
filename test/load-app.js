// app/index.html の <script> を、仮の画面の上で読み込むための土台。テスト専用。
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "app", "index.html"), "utf8");
const source = html.slice(html.lastIndexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));

// どんなプロパティを読んでも壊れない仮の要素
function fakeElement() {
  const classes = new Set();
  const el = {
    value: "", textContent: "", innerHTML: "", className: "", disabled: false, hidden: false,
    style: { setProperty() {} }, dataset: {}, children: [],
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on) => ((on === undefined ? !classes.has(c) : on) ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    appendChild(c) { this.children.push(c); return c; },
    remove() {}, focus() {}, setAttribute() {}, getAttribute() { return null; },
    addEventListener() {}, querySelector() { return fakeElement(); }, querySelectorAll() { return []; },
  };
  return el;
}

// overrides で navigator や setTimeout などを差し替える。names は取り出したい関数・変数の名前。
module.exports = function loadApp(names, overrides = {}) {
  const elements = new Map();
  const store = new Map();
  const get = (id) => { if (!elements.has(id)) elements.set(id, fakeElement()); return elements.get(id); };
  const sandbox = {
    console,
    document: {
      getElementById: get, querySelector: (s) => get(s), querySelectorAll: () => [],
      createElement: fakeElement, addEventListener() {}, body: fakeElement(),
    },
    window: { addEventListener() {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    navigator: {},
    performance: { now: () => Date.now() },
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    AbortController,
    ...overrides,
  };
  vm.createContext(sandbox);
  vm.runInContext(source + "\n;globalThis.__app = {" + names.join(",") + "};", sandbox);
  return { ...sandbox.__app, el: get, store, sandbox };
};
