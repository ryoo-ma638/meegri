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
  const seen = [], waits = [];
  const run = (until) => {
    for (;;) {
      const j = jobs.filter((x) => x.fn && x.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!j) { now = until; return; }
      const f = j.fn; j.fn = null; now = j.at; f();
      const w = +app.el("qWait").textContent; if (w !== waits[waits.length - 1]) waits.push(w);
      const big = app.el("qBig"), t = big.className === "countdown" ? "数字" + big.dataset.n : big.textContent.replace("\n", "") + (big.textContent.startsWith("ご自分") ? app.el("qCount").textContent : "");
      if (t !== "受付しました" && t !== (seen[seen.length - 1] || {}).t) seen.push({ t, now, wait: app.el("qWait").textContent });
    }
  };
  return { app, seen, run, waits };
}

test("はじめの順番待ちは10秒以上あり、「次はあなたの番です」を3秒見せてから始まる", () => {
  for (let i = 0; i < 20; i++) {
    const { app, seen, run } = setup(false);
    app.startQueue(); run(60000);
    const next = seen.findIndex((x) => x.t === "次はあなたの番です");
    assert.ok(next > 0, "案内が出る");
    assert.ok(seen[next].now >= 11000 && seen[next].now <= 19000, "待つのは10〜18秒（最初の「受付しました」を除く）: " + seen[next].now);
    assert.deepEqual(seen.slice(0, next).map((x) => x.t), seen.slice(0, next).map((_, k) => `ご自分の番が来るまでお待ちください。${next - k + 1}`), "順番が1つずつ進み、次が自分の時に1番目になる");
    assert.ok(Math.abs(seen[0].wait * 1000 - (app.talked - seen[0].now)) <= 1000, "出している待ち時間が、通話がつながるまでの時間と合う");
    assert.equal(seen[next].wait, 6, "直前は6秒から数え、カウントダウンの3につながる");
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
  assert.match(seen[0].t, /お待ちください。[34]$/);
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

test("待ち時間は1ずつ減って3で終わり、カウントダウンへ続く。やめたら止まる", () => {
  const { app, run, waits } = setup(false);
  app.startQueue(); run(60000);
  assert.deepEqual(waits, waits.map((_, i) => waits[0] - i), "1ずつ減る: " + waits.join(" "));
  assert.equal(waits[waits.length - 1], 3);
  const b = setup(false);
  b.app.startQueue(); b.run(5000); b.app.cancelQueue();
  const w = b.app.el("qWait").textContent; b.run(60000);
  assert.equal(b.app.el("qWait").textContent, w);
});
