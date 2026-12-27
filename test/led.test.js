// 舞台の後ろの電光掲示板：画面の幅＋1語分だけを描く（長い帯にすると、iPhoneで空のまま残る）
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

function canvas() {
  const ctx = { measureText: (t) => ({ width: t.length * 61 }), scale() {}, setTransform() {}, fillRect() {}, arc() {}, fill() {},
    createPattern: () => ({}), words: 0, fillText() { this.words++; } };
  const vars = {};
  return { width: 0, height: 0, ctx, vars, style: { setProperty: (k, v) => { vars[k] = v; } }, getContext: () => ctx };
}

test("掲示板は、画面の幅＋1語分より長く描かず、流れても端が切れない", () => {
  const app = loadApp(["drawLed"], { window: { addEventListener() {}, innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 } });
  app.sandbox.document.createElement = canvas;
  for (const word of ["YUI ♥ ", "HINANO ♥ ", "KOHARU ♥ HAPPY BIRTHDAY ♥ "]) {
    const cv = canvas();
    app.sandbox.document.getElementById = () => cv;
    app.drawLed("homeLed", word);
    const one = parseInt(cv.vars["--one"], 10), css = parseInt(cv.style.width, 10);
    assert.ok(css - one >= 844, word + "は1語分ずれても画面を埋める");
    assert.ok(css <= 844 + one * 2, word + "は長すぎない");
    assert.equal(cv.width, css * 2, "描く細かさは2倍まで");
    assert.equal(cv.ctx.words, css / one);
    assert.equal(one % 5, 0, "点の並びが継ぎ目でずれない");
  }
});
