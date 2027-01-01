// スマホの拡大縮小を止める指定が、どの画面にも効いていることを確かめる
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const loadApp = require("./load-app");

const html = fs.readFileSync(path.join(__dirname, "..", "app", "index.html"), "utf8");
const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));

// 画面に付いた指の操作を、本物と同じ呼び方で起こす
function listeners() {
  const on = {};
  const a = loadApp([], {});
  const doc = { ...a.sandbox.document, addEventListener(type, fn, opt) { (on[type] = on[type] || []).push({ fn, opt }); } };
  loadApp([], { document: doc });
  return on;
}
function fire(list, event) {
  let stopped = false;
  list.forEach((l) => l.fn({ cancelable: true, preventDefault() { stopped = true; }, ...event }));
  return stopped;
}

test("拡大は全部の部品で止め、拡大を許す指定がどこにもない", () => {
  assert.match(css, /\*\{[^}]*touch-action:pan-x pan-y;/);
  const values = Array.from(css.matchAll(/touch-action:([^;}]+)/g), (m) => m[1].trim());
  values.forEach((v) => assert.ok(v === "pan-x pan-y" || v === "none", v));
  assert.match(html, /name="viewport"[^>]*maximum-scale=1\.0, user-scalable=no/);
});

test("2本指の拡大は止め、1本指のスクロールは止めない", () => {
  const on = listeners();
  ["gesturestart", "gesturechange", "touchmove"].forEach((t) => assert.strictEqual(on[t][0].opt.passive, false, t));
  assert.ok(fire(on.gesturestart, {}) && fire(on.gesturechange, {}));
  assert.ok(fire(on.touchmove, { touches: [{}, {}] }));
  assert.ok(!fire(on.touchmove, { touches: [{}] }));
});
