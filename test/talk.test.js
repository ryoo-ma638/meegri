// 会話の流れ：結果、持ち時間、ラグ、呼び名、マイク、カメラ、変換中のEnter。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

test("無言と暴言は、記念日でも先に結末になる", () => {
  const { decideEnding, state } = loadApp(["decideEnding", "state"]);
  Object.assign(state, { inappropriate: 0, boundary: 0, repeats: 0, contradictions: 0, incoherent: 0,
    oneSidedCount: 0, silenceFills: 3, cutoff: true, mood: 70, affection: 50 });
  for (const event of ["xmas", "birthday"]) {
    state.event = event; state.exchanges = 0; state.inappropriate = 0;
    assert.strictEqual(decideEnding(0, "D"), "blank");
    state.exchanges = 2; state.inappropriate = 1;
    assert.strictEqual(decideEnding(10, "D"), "creep");
    state.inappropriate = 0;
    assert.strictEqual(decideEnding(60, "C"), event);
  }
});

test("0点と無言は自己ベストにしない", () => {
  const { beatsBest, state } = loadApp(["beatsBest", "state"]);
  state.exchanges = 0;
  assert.strictEqual(beatsBest(10, undefined), false);
  state.exchanges = 2;
  assert.strictEqual(beatsBest(0, undefined), false);
  assert.strictEqual(beatsBest(10, undefined), true);
  assert.strictEqual(beatsBest(10, { score: 30 }), false);
});

test("持ち時間の秒数は難易度の倍率を掛ける", () => {
  const { talkSec, makeTicket, DIFFS } = loadApp(["talkSec", "makeTicket", "DIFFS"]);
  const slow = DIFFS.find((d) => d.key === "slow");
  assert.strictEqual(talkSec(makeTicket(2), slow), 60);
});

test("変換を確定するEnterは送信に使わない", () => {
  const { isImeKey } = loadApp(["isImeKey"]);
  assert.ok(isImeKey({ key: "Enter", isComposing: true }));
  assert.ok(isImeKey({ key: "Enter", keyCode: 229 }));
  assert.ok(!isImeKey({ key: "Enter", keyCode: 13 }));
});

test("固定の待ち時間にも通信ラグの倍率が掛かる", () => {
  const { lagged, state, DIFFS } = loadApp(["lagged", "state", "DIFFS"]);
  state.diff = DIFFS.find((d) => d.key === "hard");
  assert.strictEqual(lagged(700), 1190);
});

test("台本の返事は「名前／目的」の名前だけを呼ぶ", () => {
  const { vline, state } = loadApp(["vline", "state"]);
  const m = { v: { romance: ["『{nick}』"] } };
  state.nickname = "そら ／ ドラマの話に来たよ"; state.callName = "そら";
  assert.strictEqual(vline(m, "romance"), "『そら』");
  state.nickname = ""; state.callName = "";
  assert.strictEqual(vline(m, "romance"), "『きみ』");
});

// 仮の音声認識：最後に作られた物を last に残す
function fakeRecognition() {
  const made = [];
  function SR() { made.push(this); }
  SR.prototype.start = function () {};
  SR.prototype.stop = function () {};
  SR.prototype.abort = function () {};
  return { SR, last: () => made[made.length - 1] };
}
const heard = (text, isFinal) => ({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] });

test("マイクは最後の認識結果を受けてから1回だけ送り、欄へ書き戻さない", async () => {
  const sr = fakeRecognition();
  const app = loadApp(["toggleMic", "state", "MEMBERS"], {
    window: { addEventListener() {}, SpeechRecognition: sr.SR },
  });
  const { state, el } = app;
  Object.assign(state, { running: true, busy: false, member: app.MEMBERS[0], userTexts: [], lastSendAt: 0 });
  app.toggleMic();
  const r = sr.last();
  r.onresult(heard("今日も", false));
  app.toggleMic();                               // 停止。この時点ではまだ送らない
  assert.strictEqual(state.userTexts.length, 0);
  r.onresult(heard("今日も可愛いね", true));      // 停止の後に届く、最後の結果
  const end = r.onend;
  end();
  assert.deepStrictEqual([...state.userTexts], ["今日も可愛いね"]);
  assert.strictEqual(el("talkInput").value, "");
  assert.strictEqual(r.onresult, null);          // この後に結果が届いても欄は変わらない
  end();
  assert.strictEqual(state.userTexts.length, 1);
  state.running = false; state.callId++;
});

test("マイクが拒否されたら案内を出す", () => {
  const sr = fakeRecognition();
  const app = loadApp(["toggleMic", "state"], { window: { addEventListener() {}, SpeechRecognition: sr.SR } });
  Object.assign(app.state, { running: true, busy: false });
  app.toggleMic();
  sr.last().onerror({ error: "not-allowed" });
  assert.strictEqual(app.state.recording, false);
  assert.match(app.el("chat").children.at(-1).textContent, /許可されていません/);
});

test("通話の後に届いたカメラの許可は、すぐ止める", async () => {
  let allow;
  let stopped = false;
  const stream = { getTracks: () => [{ stop: () => { stopped = true; } }] };
  const { toggleCamera, state, cam } = loadApp(["toggleCamera", "state", "cam"], {
    navigator: { mediaDevices: { getUserMedia: () => new Promise((resolve) => { allow = resolve; }) } },
  });
  state.running = true;
  toggleCamera();
  state.running = false;                         // 返事を待つ間に通話が終わる
  allow(stream);
  await new Promise((resolve) => setImmediate(resolve));
  assert.strictEqual(stopped, true);
  assert.strictEqual(cam.on, false);
});
