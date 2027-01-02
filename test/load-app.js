// app/index.html の <script> を、仮の画面の上で読み込むための土台。テスト専用。
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "app", "index.html"), "utf8");
const source = html.slice(html.lastIndexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));

// どんなプロパティを読んでも壊れない仮の要素
function fakeElement() {
  const classes = new Set();
  const attrs = new Map(), parts = new Map(), listeners = new Map();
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
    remove() {}, focus() {}, blur() {},
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k) ?? null; }, removeAttribute(k) { attrs.delete(k); },
    showModal() { this.open = true; }, close() { this.open = false; },
    click() { if (!this.disabled) this.onclick({ target: this }); },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    dispatchEvent(e) { for (const fn of listeners.get(e.type) || []) fn.call(this, { target: this, ...e }); },
    querySelector(s) { if (!parts.has(s)) parts.set(s, fakeElement()); return parts.get(s); }, querySelectorAll() { return []; },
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

// 練習の通し検査。画面のボタンを使い、待機列・通話の時計・認識の確定を同じ仮の時刻で動かす。
// 無言判定は各テストが必要な時に呼ぶ。通信、録音、実時間の待機は行わない。
module.exports.practice = function practice(names, overrides = {}, settings = {}) {
  let now = 1000, seq = 0;
  const jobs = new Map();
  const schedule = (fn, ms = 0) => { jobs.set(++seq, { fn, at: now + ms }); return seq; };
  const cancel = (id) => jobs.delete(id);
  const app = module.exports(["init", "state", "SETTINGS", "MEMBERS", "DIFFS", "tickTimer", ...names], {
    performance: { now: () => now }, setTimeout: schedule, clearTimeout: cancel,
    setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: (fn) => schedule(() => fn(now), 20), cancelAnimationFrame: cancel,
    fetch: async () => { throw new Error("通信しない"); },
    ...overrides,
  });
  app.go = (ms, until) => {
    const end = now + ms;
    while (!until || !until()) {
      let id = 0;
      jobs.forEach((j, k) => { if (j.at <= end && (!id || j.at < jobs.get(id).at)) id = k; });
      if (!id) { now = end; break; }
      const j = jobs.get(id); jobs.delete(id); now = j.at; j.fn();
    }
  };
  Object.assign(app.SETTINGS, { aiConsent: false, permAsked: true, ...settings });
  app.state.bu = 5;
  app.init();
  app.choose = (count) => {
    const delta = count - app.state.ticket.count;
    for (let i = 0; i < Math.abs(delta); i++) app.el(delta > 0 ? "takeMore" : "takeLess").click();
  };
  app.quick = (count = 2) => { app.el("goTalk").click(); app.choose(count); app.el("goQuick").click(); };
  app.takeGoal = () => {
    const panel=app.el("nextTip");
    if(!app.state.nextGoal || !panel.innerHTML.includes('class="try-start"')) throw Error("挑戦できる目標がありません");
    const button=panel.querySelector(".try-start");
    button.classList.add("try-start");
    panel.dispatchEvent({type:"click",target:{closest:()=>button}});
  };
  app.waitForCall = () => {
    app.go(30000, () => app.state.running);
    if (!app.state.running) throw new Error("待機列から通話に進まなかった");
  };
  return app;
};
