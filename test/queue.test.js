// 順番待ち：少し待ってから「次はあなたの番です」を出し、通話の前のカウントダウンへ進む
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

function setup(queued) {
  const jobs = []; let now = 0;
  const app = loadApp(["startQueue", "cancelQueue", "state", "MEMBERS", "makeTicket", "SETTINGS"], {
    setTimeout: (fn, ms) => { jobs.push({ fn, at: now + (ms || 0) }); return jobs.length; },
    clearTimeout: (i) => { if (jobs[i - 1]) jobs[i - 1].fn = null; },
  });
  app.sandbox.startTalk = () => { app.talked = now; };
  Object.assign(app.state, { member: app.MEMBERS[0], ticket: app.makeTicket(2), nickname: "そら", queueId: 0, queued });
  app.SETTINGS.aiConsent = false;
  const seen = [];
  const run = (until) => {
    for (;;) {
      const j = jobs.filter((x) => x.fn && x.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!j) { now = until; return; }
      const f = j.fn; j.fn = null; now = j.at; f();
      const big = app.el("qBig"), t = big.className === "countdown" ? "数字" + big.dataset.n : big.textContent.replace("\n", "") + (big.textContent.startsWith("順番") ? app.el("qCount").textContent : "");
      if (t !== (seen[seen.length - 1] || {}).t) seen.push({ t, now, wait: app.el("qWait").textContent });
    }
  };
  return { app, seen, run };
}

test("はじめの順番待ちは10秒以上あり、「次はあなたの番です」を3秒見せてから始まる", () => {
  for (let i = 0; i < 20; i++) {
    const { app, seen, run } = setup(false);
    app.startQueue(); run(60000);
    const next = seen.findIndex((x) => x.t === "次はあなたの番です");
    assert.ok(next > 0, "案内が出る");
    assert.ok(seen[next].now >= 11000 && seen[next].now <= 19000, "待つのは10〜18秒（通信テストを除く）: " + seen[next].now);
    assert.deepEqual(seen.slice(0, next).map((x) => x.t), seen.slice(0, next).map((_, k) => `順番が来るまでお待ちください${next - k}`), "1人ずつ減る");
    assert.ok(Math.abs(seen[0].wait * 1000 - (seen[next].now - seen[0].now)) <= 500, "出している待ち時間が、実際に待つ時間と合う");
    assert.equal(seen[next + 1].t, "数字3");
    assert.equal(seen[next + 1].now - seen[next].now, 3000);
    assert.ok(app.talked > seen[next + 1].now, "最後に通話が始まる");
    assert.equal(app.el("queueSkip").hidden, true);
  }
});

test("続けて並ぶ時は短くなり、待たずに進める", () => {
  const { app, seen, run } = setup(true);
  app.startQueue(); run(1200);
  assert.equal(app.el("queueSkip").hidden, false);
  assert.match(seen[0].t, /お待ちください[23]$/);
  app.el("queueSkip").onclick();
  assert.equal(app.el("qBig").textContent, "次は\nあなたの番です");
  run(20000);
  assert.ok(app.talked < 8000);
});

test("やめたら、後から通話が始まらない", () => {
  const { app, run } = setup(false);
  app.startQueue(); run(5000); app.cancelQueue(); run(60000);
  assert.equal(app.talked, undefined);
});
