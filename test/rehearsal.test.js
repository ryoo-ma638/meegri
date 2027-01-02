// 練習方法の選択から、本人確認の練習・通話・再挑戦まで。実際の機器は使わない。
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-app.js");
const start = (settings = {}, overrides = {}) => load.practice(
  ["goBack", "checkIdle", "screen:()=>screenNow", "step:()=>prepI", "draft:()=>prepDraft"],
  overrides, { lastName: "そら", ...settings }
);
function entry(a) {
  a.el(".mode-opener").click();
  assert.equal(a.el("openRehearsal").hidden, false);
  a.el("openRehearsal").click();
  assert.equal(a.screen(), "prep");
  assert.ok(!a.el("practiceModes").open);
}
function next(a) { a.el("prepNext").click(); }

test("あそびかたからは、通話を始めずに枚数を選べる", () => {
  const a = start();
  a.el("homeHow").click();
  assert.match(a.el("tutBody").innerHTML, /本番リハーサル/);
  a.el("tutNext").click();
  assert.ok(a.el("practiceModes").open && a.el("openRehearsal").hidden);
  assert.ok(!a.state.running);
  a.el("chooseEvent").click();
  assert.ok(!a.el("openRehearsal").hidden);
});

test("初期設定は自分が先。詳細設定で相手の第一声も選べる", () => {
  for (const quick of [true, false]) {
    for (const idol of [true, false]) {
      const a = start();
      a.el(quick ? "goTalk" : ".mode-opener").click();
      a.el("changePass").click();
      if (idol) a.el("idolFirstToggle").click();
      a.el("passDone").click();
      a.el(quick ? "goQuick" : "goQueue").click(); a.waitForCall();
      assert.equal(a.state.busy, idol);
      assert.equal(a.el("firstCue").hidden, idol);
      if (!idol) {
        a.el("talkInput").value = "こんにちは";
        a.el("talkInput").dispatchEvent({ type: "input" });
        a.el("sendBtn").click();
        assert.equal(a.state.log[0].who, "me");
        assert.equal(a.state.exchanges, 1);
      }
    }
  }
});

test("文字で3秒迷ったときだけ短く声をかける。リハーサルは静かに待つ", () => {
  for (const mode of ["quick", "queue", "rehearsal"]) {
    const a = start();
    if (mode === "rehearsal") {
      entry(a); next(a); next(a); next(a);
    } else {
      a.el(mode === "quick" ? "goTalk" : ".mode-opener").click();
      a.el(mode === "quick" ? "goQuick" : "goQueue").click();
    }
    a.waitForCall(); a.go(2980); a.checkIdle();
    assert.equal(a.state.log.length, 0);
    a.go(20); a.checkIdle();
    const count = mode === "rehearsal" ? 0 : 1;
    assert.equal(a.state.log.length, count);
    if (count) assert.equal(a.state.log[0].who, "idol");
    for (let i = 0; i < 10; i++) { a.go(1000); a.checkIdle(); }
    assert.equal(a.state.log.length, count);
    assert.equal(a.state.silenceFills, 0);
    assert.equal(a.state.exchanges, 0);
  }
});

test("書き始めた人には声をかけず、送信も待たせない", () => {
  const a = start();
  a.quick(1); a.go(2900);
  a.el("talkInput").value = "会えてうれしい";
  a.el("talkInput").dispatchEvent({ type: "input" });
  a.go(2400); a.checkIdle();
  assert.equal(a.state.log.length, 0);
  a.el("sendBtn").click();
  assert.equal(a.state.log[0].who, "me");
});

test("準備中の戻るは入力を保ち、やめると元の枚数・名前・設定に戻る", () => {
  const a = start({ mic: true, cam: false });
  entry(a);
  for (let i = 0; i < 24; i++) a.el("prepMore").click();
  assert.equal(a.el("prepCount").textContent, "20枚");
  for (let i = 0; i < 24; i++) a.el("prepLess").click();
  assert.equal(a.el("prepCount").textContent, "1枚");
  a.el("prepNick").value = "ゆき／歌の感想";
  next(a); a.el("prepText").click(); next(a);
  assert.equal(a.el("checkName").textContent, "ゆき");
  a.goBack(); a.el("prepBack").click();
  assert.equal(a.el("prepNick").value, "ゆき／歌の感想");
  assert.equal(a.step(), 0);
  a.el("prepClose").click();
  assert.equal(a.screen(), "home");
  assert.equal(a.state.nickname, "そら");
  assert.equal(a.state.ticket.count, 2);
  assert.equal(a.SETTINGS.mic, true);
});

test("初回の利用確認を閉じても受付に残り、列を抜けた後に勝手に進まない", () => {
  const a = start({ aiConsent: undefined });
  a.el("homeSettings").click(); a.el("goRehearsal").click();
  next(a); next(a); next(a);
  assert.equal(a.el("aiModal").style.display, "flex");
  a.goBack(); a.go(30000);
  assert.equal(a.screen(), "prep"); assert.equal(a.step(), 2);
  assert.equal(a.SETTINGS.aiConsent, undefined);
  next(a); a.el("aiNo").click();
  a.go(30000);
  assert.equal(a.screen(), "prep"); assert.equal(a.step(), 2);
  next(a);
  assert.equal(a.screen(), "queue");
  a.go(500); a.el("queueCancel").click(); a.go(30000);
  assert.equal(a.screen(), "prep"); assert.equal(a.step(), 2);
  assert.equal(a.SETTINGS.aiConsent, false);
  next(a); a.waitForCall(); assert.equal(a.state.aiAllowed, false);
});

test("6秒のリハーサルで秒数と候補を隠す。連続入力でも延長せず、残り半分で予告", () => {
  const a = start({ odai: true, idolFirst: true });
  a.state.diff = { label: "カスタム", secMul: 0.6, idle: 2500, lagMul: 1 };
  entry(a); a.el("prepLess").click();
  assert.equal(a.el("prepSec").textContent, "約6秒");
  a.el("prepNick").value = "あき"; next(a); next(a); next(a);
  assert.equal(a.el("qSec").textContent, "約6秒");
  a.waitForCall();
  assert.ok(!a.state.busy && a.state.rehearsal);
  assert.equal(a.state.durationMs, 6000);
  assert.equal(a.el("chips").children.length, 0);
  assert.equal(a.state.callName, "あき");
  a.go(2900); a.checkIdle();
  assert.equal(a.state.silenceFills, 0);
  assert.equal(a.el("almost").hidden, true);
  a.go(100); assert.equal(a.el("almost").hidden, false);
  for (let i = 0; i < 6; i++) {
    a.el("talkInput").value += "あ";
    a.el("talkInput").dispatchEvent({ type: "input" }); a.go(500);
  }
  assert.ok(a.state.timeUp && !a.state.running);
  a.go(3500); assert.equal(a.screen(), "result");
  assert.doesNotMatch(a.el("repoLog").innerHTML, /あああ/);
  assert.match(a.el("rehearsalRecap").innerHTML, /送信なし/);
  a.el("retry").click();
  assert.equal(a.screen(), "prep"); assert.equal(a.step(), 0);
  assert.equal(a.el("prepNick").value, "あき");
  assert.equal(a.draft().ticket.count, 1);
});

test("レポに最初の送信までの秒数と、合図後に送れたかが出る", async () => {
  const a = start();
  entry(a); a.el("prepLess").click();
  next(a); next(a); next(a); a.waitForCall();
  a.go(5400);
  a.el("talkInput").value = "またね";
  a.el("talkInput").dispatchEvent({ type: "input" });
  a.el("sendBtn").click();
  a.go(2000); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(a.state.endAt-a.sandbox.performance.now(),4600);
  a.go(8000);
  assert.equal(a.screen(), "result");
  assert.match(a.el("rehearsalRecap").innerHTML, /最初の送信まで5\.4秒.*合図のあと/);
});

test("声を試した言葉は送らない。戻った後に許可された映像はすぐに止める", async () => {
  let rec, resolve, stopped = 0;
  class Mock { start() { rec = this; } abort() { this.cancelled = true; } }
  const a = start({}, {
    window: { addEventListener() {}, SpeechRecognition: Mock },
    navigator: { mediaDevices: { getUserMedia: () => new Promise((r) => { resolve = r; }) } }
  });
  entry(a); next(a);
  assert.equal(rec, undefined);
  a.el("prepVoice").click(); a.el("prepTest").click();
  rec.onresult({ results: [[{ transcript: "こんにちは" }]] });
  assert.match(a.el("prepHeard").textContent, /こんにちは/);
  assert.ok(rec.cancelled);
  assert.equal(a.el("talkInput").value, "");
  a.el("prepCamera").click(); a.goBack();
  resolve({ getTracks: () => [{ stop() { stopped++; } }] });
  await new Promise((r) => setImmediate(r));
  assert.equal(stopped, 1);
  assert.equal(a.draft().cam, false);
  assert.equal(a.el("prepHeard").textContent, "");
});

test("以前カメラをオンにした人も、映りを確認するまで準備中の撮影は始まらない", async () => {
  let opened = 0, stopped = 0;
  const a = start({ cam: true }, { navigator: { mediaDevices: {
    getUserMedia: async () => {
      opened++;
      return { getTracks: () => [{ stop() { stopped++; } }] };
    }
  } } });
  a.el("prepVideo").play = async () => {};
  entry(a); next(a);
  assert.equal(opened, 0);
  assert.equal(a.el("prepPreview").hidden, false);
  a.el("prepPreview").click(); await new Promise((r) => setImmediate(r));
  assert.equal(opened, 1); assert.equal(a.el("prepVideo").hidden, false);
  next(a);
  assert.equal(stopped, 1); assert.equal(a.el("prepVideo").srcObject, null);
  a.goBack(); a.el("prepCamera").click();
  assert.equal(a.draft().cam, false);
  assert.equal(a.SETTINGS.cam, true);
});

test("通話中のカメラ許可が次の通話や一時停止中に届いても、映像を引き継がない", async () => {
  for (const nextCall of [true, false]) {
    let allow, stopped = 0;
    const a = load.practice(["cam", "pauseTalk"], {
      navigator: { mediaDevices: { getUserMedia: () => new Promise(resolve => { allow = resolve; }) } }
    }, { cam: false, mic: false });
    a.quick(1); a.el("camBtn").click();
    if (nextCall) {
      a.el("leaveBtn").click(); a.el("leaveBtn").click();
      a.quick(1);
    } else a.pauseTalk();
    allow({ getTracks: () => [{ stop() { stopped++; } }] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stopped, 1);
    assert.equal(a.cam.stream, null);
    assert.ok(!a.cam.on);
  }
});

test("本人確認や待機列でやめたリハーサルは、ホームや次回の名前と枚数を変えない",()=>{
  for(const wait of [500,3000]){
    const a=start(); entry(a);
    a.el("prepMore").click(); a.el("prepNick").value="リハ用（歌の話）";
    next(a); next(a); next(a); a.go(wait);
    assert.equal(a.screen(),"queue");
    assert.match(a.el("qNick").innerHTML,/リハ用/);
    assert.match(a.el("qSec").textContent,/30秒/);
    a.el("queueCancel").click();
    assert.equal(a.draft().ticket.count,3);
    assert.equal(a.draft().nickname,"リハ用（歌の話）");
    a.el("prepClose").click(); a.go(30000);
    assert.equal(a.screen(),"home");
    assert.equal(a.state.ticket.count,2);
    assert.equal(a.state.nickname,"そら");
    assert.equal(a.SETTINGS.lastName,"そら");
  }
});

test("リハーサルでつながった回だけ、変更した枚数と名前を引き継ぐ",()=>{
  const a=start(); entry(a);
  a.el("prepMore").click(); a.el("prepNick").value="リハ用（歌の話）";
  next(a); next(a); next(a); a.waitForCall();
  assert.equal(a.state.ticket.count,3);
  assert.equal(a.SETTINGS.lastName,"リハ用");
  assert.equal(a.state.purpose,"歌の話");
});
