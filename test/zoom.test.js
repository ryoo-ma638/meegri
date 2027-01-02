// スマホでピンチ拡大を妨げず、舞台の横スワイプと縦のスクロールを両立する。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "..", "app", "index.html"), "utf8");
const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));

test("画面の倍率を固定せず、部品ごとの操作指定も拡大を許す", () => {
  assert.doesNotMatch(html,/name="viewport"[^>]*(maximum-scale|user-scalable)/);
  for(const [,value] of css.matchAll(/touch-action:([^;}]+)/g))
    assert.match(value,/manipulation|pinch-zoom|auto/);
});

test("2本指を止めるイベントを登録せず、拡大操作はメンバー切替から除外", () => {
  assert.doesNotMatch(html,/gesturestart|gesturechange|touchmove.{0,130}preventDefault/);
  assert.match(css,/\.hstage\{ touch-action:pan-y pinch-zoom/);
  assert.match(html,/hs.addEventListener\("pointerdown".*isPrimary===false.*visualViewport/);
});
