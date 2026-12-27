// 自分のカメラ：小窓の形に合わせて切り、縦にも横にも伸ばさない
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

test("どんな比の映像でも、伸ばさずに中央を切って小窓を埋める", () => {
  const { camCrop } = loadApp(["camCrop"]);
  for (const [vw, vh] of [[720, 960], [960, 720], [1280, 720], [720, 1280], [480, 480]]) {
    for (const [w, h] of [[84, 112], [120, 160], [160, 90]]) {
      const [cx, cy] = camCrop(vw, vh, w, h);
      assert.ok(cx <= 1 && cy <= 1 && Math.max(cx, cy) === 1, "映像の外は使わず、片方は全部使う");
      assert.ok(Math.abs((vw * cx) / (vh * cy) - w / h) < 1e-9, `${vw}x${vh} を ${w}x${h} に伸ばさず映す`);
    }
  }
});
