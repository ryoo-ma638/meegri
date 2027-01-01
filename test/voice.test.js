// 本物のマイクは使わず、聞き取り・送信確認・言い直し・時間切れの順番を検査する。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const NAMES = ["endTalk", "toggleMic", "checkIdle", "pauseTalk", "resumeTalk", "choosePerm", "needMedia", "media", "tts", "screen:()=>screenNow"];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)";
function open({ iphone = false, media, mic = true, delayed = false, idolFirst = true } = {}) {
  const made = [], spoken = [], order = [];
  function SR() { made.push(this); this.calls = []; }
  ["start", "stop", "abort"].forEach((k) => { SR.prototype[k] = function () { this.calls.push(k); order.push(k); if (k === "start" && !delayed) this.onstart(); }; });
  const synth = { speaking: false, getVoices: () => [], cancel() {}, speak(u) { spoken.push(u); order.push(u.volume === 0 ? "無音" : "声"); } };
  const navigator = { userAgent: iphone ? IPHONE : "Mozilla/5.0 (Macintosh)" };
  if (media) navigator.mediaDevices = { getUserMedia: media };
  const app = loadApp.practice(NAMES, {
    navigator, speechSynthesis: synth, SpeechSynthesisUtterance: function (t) { this.text = t; },
    window: { addEventListener() {}, SpeechRecognition: SR, speechSynthesis: synth },
  }, { mic, lastName: "そら", idolFirst });
  app.auto = () => { app.el("goTalk").click(); app.el("autoSendToggle").click(); app.el("goQuick").click(); };
  app.media.asked = true;
  app.sr = () => made[made.length - 1];
  app.talkDone = () => { const u = spoken[spoken.length - 1]; u.onend(); };      // 推しが話し終わる
  app.label = () => app.el("micBtn").querySelector(".cl").textContent;
  return Object.assign(app, { made, spoken, order });
}
const heard = (text, isFinal) => ({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: !!isFinal })] });
const flush = () => new Promise((r) => setImmediate(r));

function speakAfterGreeting(a) {
  a.go(2000); a.talkDone(); a.go(400);
  assert.ok(a.state.recording);
  return a.sr();
}

const left = (a) => a.state.endAt - a.sandbox.performance.now();

test("iPhoneで自分から話すとき、無音の準備・許可・最初の声待ちを持ち時間に含めない", () => {
  const a = open({ iphone: true, delayed: true, idolFirst: false });
  a.quick(1);
  assert.ok(a.state.priming && !a.state.busy);
  a.go(2200); a.checkIdle();
  assert.equal(left(a), 10000);
  a.talkDone(); a.go(5300); a.checkIdle();
  assert.equal(left(a), 10000);
  a.sr().onstart(); a.go(3900);
  assert.ok(a.state.awaitFirstSound);
  assert.equal(left(a), 10000);
  a.sr().onspeechstart(); a.go(600);
  assert.equal(left(a), 9400);
  a.sr().onresult(heard("こんにちは", true)); a.sr().onend();
  a.go(600); assert.equal(left(a), 8800);
  a.el("sayAgain").click(); a.go(2000);
  assert.equal(left(a), 8800, "準備中は止め、使った秒数は返さない");
  a.talkDone(); a.sr().onstart(); a.go(600);
  assert.equal(left(a), 8200);
  assert.equal(a.state.exchanges, 0);
});

test("4秒無音ならひと言だけ声をかけて聞き直す。2度目は再試行か文字を選ぶ", () => {
  for (const text of [true, false]) {
    const a = open({ idolFirst: false });
    a.quick(1);
    const first = a.sr(), help = a.el("voiceHelp");
    a.go(4000); a.checkIdle();
    assert.ok(first.calls.includes("abort") && help.hidden);
    assert.match(a.spoken.at(-1).text, /聞こえる/);
    assert.equal(a.state.log.length, 1);
    assert.equal(a.state.exchanges, 0);
    a.go(1200); assert.ok(!a.state.recording);
    a.talkDone(); a.go(300);
    assert.ok(a.state.recording && a.sr() !== first);
    a.go(4000);
    assert.equal(a.state.log.length, 1);
    assert.ok(!help.hidden);
    assert.match(help.querySelector("strong").textContent, /声を確認/);
    a.go(15000); a.checkIdle();
    assert.equal(left(a), 10000); assert.equal(a.state.silenceFills, 0);
    if (text) {
      help.querySelector(".useText").click(); a.go(1000);
      assert.equal(left(a), 9000);
      assert.ok(!a.state.recording);
    } else {
      help.querySelector(".retryVoice").click(); a.go(1800);
      assert.equal(left(a), 10000);
      a.sr().onresult(heard("届いた")); a.go(400);
      assert.equal(left(a), 9600);
    }
  }
});

test("本番の流れで最初の声を拾えなければ、声かけが終わってから聞く。自動送信でも推しの声は送らない", async () => {
  const a = open({ idolFirst: false, iphone: true });
  a.el(".mode-opener").click(); a.choose(1); a.el("autoSendToggle").click();
  a.el("goQueue").click(); a.waitForCall(); a.talkDone();
  const first = a.sr(), late = first.onresult;
  a.go(1800); first.onspeechstart(); first.onend();
  assert.equal(a.state.log.length, 1);
  assert.equal(a.state.log[0].who, "idol");
  assert.ok(!a.state.recording);
  late(heard("もしもし", true)); a.go(1800);
  assert.equal(a.state.exchanges, 0);
  a.talkDone(); a.go(300); assert.ok(a.state.recording);
  assert.equal(left(a), 10000);
  a.sr().onresult(heard("聞こえるよ", true)); a.sr().onend();
  assert.deepEqual([...a.state.userTexts], ["聞こえるよ"]);
  a.go(2000); await flush();
  assert.match(a.state.log.at(-1).text, /よかった/);
});

test("リハーサルの最初の声が届かないときは推しが話さず、再試行を待つ", () => {
  const a = open({ idolFirst: false });
  a.el(".mode-opener").click(); a.choose(1); a.el("openRehearsal").click();
  for (let i = 0; i < 3; i++) a.el("prepNext").click();
  a.waitForCall(); a.go(8000); a.checkIdle();
  assert.equal(a.state.log.length, 0);
  assert.ok(!a.el("voiceHelp").hidden);
  assert.equal(left(a), 10000);
  a.el("voiceHelp").querySelector(".retryVoice").click();
  a.sr().onresult(heard("こんにちは"));
  assert.equal(a.el("talkInput").value, "こんにちは");
});

test("声かけ中に文字に切り替えたら、読み上げの終了が遅れても聞き取りを始めない", () => {
  const a = open({ idolFirst: false });
  a.quick(1); a.go(4100); assert.ok(!a.state.recording);
  const finish = a.spoken.at(-1).onend;
  a.el("kbBtn").click(); finish(); a.go(1000);
  assert.equal(left(a), 9000);
  assert.equal(a.made.length, 1);
  assert.ok(!a.state.recording);
});

test("文字の声かけ中も入力でき、推しの短い読み上げを持ち時間から引かない", () => {
  const a = open({ mic: false, idolFirst: false });
  a.quick(1); a.go(3000);
  assert.equal(a.spoken.length, 1);
  a.go(1500); assert.equal(left(a), 7000);
  a.el("talkInput").value = "やっほー";
  a.el("talkInput").dispatchEvent({ type: "input" });
  a.el("sendBtn").click(); assert.equal(a.state.exchanges, 1);
  a.go(500); assert.equal(left(a), 6500);
});

test("準備中のマイクをもう一度押すと取り消し。遅れて準備が終わっても再開しない", () => {
  const a = open({ iphone: true, idolFirst: false });
  a.quick(1); a.go(1000); a.toggleMic();
  a.talkDone(); a.go(3000); a.talkDone(); a.go(1000);
  assert.equal(a.made.length, 0);
  assert.equal(left(a), 6000);
  assert.ok(!a.state.priming && !a.state.voice);
  a.toggleMic(); a.toggleMic();
  a.toggleMic(); a.go(1200);
  assert.equal(left(a), 6000);
  a.el("kbBtn").click(); a.go(1000);
  assert.equal(left(a), 5000);
  assert.ok(!a.state.recording && !a.state.priming);
});

test("相手の音が聞こえないとき、声を試してから下書きと残り時間を保って再開できる", () => {
  const a = open({ idolFirst: false });
  a.quick(1); a.sr().onresult(heard("ひと言")); a.go(800);
  a.el("moreBtn").click(); a.el("soundTrouble").click();
  assert.ok(a.state.paused && !a.state.recording && !a.el("soundCheck").hidden);
  a.el("trySound").click(); a.go(30000); a.el("pauseGo").click();
  assert.equal(left(a), 9200);
  assert.ok(a.state.reviewing && !a.state.exchanges);
  assert.equal(a.el("talkInput").value, "ひと言");
});

test("リハーサルの聞き取り確定で時刻を巻き戻さず、通話中に音が途切れたら再試行できる", () => {
  const a = open({ iphone: true });
  a.el(".mode-opener").click(); a.choose(1); a.el("openRehearsal").click();
  for (let i = 0; i < 3; i++) a.el("prepNext").click();
  a.waitForCall(); a.talkDone(); a.go(1000);
  assert.equal(left(a), 10000);
  a.sr().onresult(heard("こんにちは", true));
  a.go(4100); assert.equal(left(a), 5900);
  a.sr().onend(); a.el("sayAgain").click(); a.talkDone();
  a.go(200); a.sr().onerror({ error: "no-speech" }); a.go(3000);
  assert.equal(left(a), 5700);
  assert.ok(!a.el("voiceHelp").hidden && !a.state.recording);
});

test("初期設定では両方の練習で送信前に確認し、言い直して直した文だけを送る", () => {
  for (const quick of [true, false]) {
    const a = open({ iphone: true });
    a.el("goTalk").click();
    assert.strictEqual(a.el("autoSendToggle").getAttribute("aria-checked"), "false");
    if (!quick) a.el("chooseEvent").click();
    a.el(quick ? "goQuick" : "goQueue").click(); a.waitForCall();
    const first = speakAfterGreeting(a);
    first.onresult(heard("今日は合えて", true));
    assert.strictEqual(a.label(), "聞き取りを終える");
    first.onend(); a.go(1000);
    assert.ok(a.state.reviewing && !a.el("voiceCheck").hidden && !a.state.recording);
    assert.strictEqual(a.state.exchanges, 0);
    a.el("sayAgain").click();
    assert.strictEqual(a.el("talkInput").value, "");
    a.talkDone(); const second = a.sr();
    assert.notStrictEqual(second, first);
    second.onresult(heard("今日は会えた", true)); second.onend();
    const input = a.el("talkInput"); input.value = "会えてうれしい！";
    input.dispatchEvent({ type: "input" }); a.el("sendBtn").click();
    assert.deepStrictEqual([...a.state.userTexts], ["会えてうれしい！"]);
    assert.ok(!a.state.reviewing && a.el("voiceCheck").hidden);
  }
});

test("確認中・言い直し中・認識の確定待ちも時間切れ。古い結果は次の通話へ渡さない", () => {
  for (const step of ["確認", "言い直し", "確定待ち", "自動送信の確定待ち"]) {
    const a = open({ iphone: true });
    a.el("goTalk").click(); a.choose(1);
    if (step.startsWith("自動")) a.el("autoSendToggle").click();
    a.el("goQuick").click();
    const r = speakAfterGreeting(a);
    a.go(7300); r.onresult(heard("未送信", true));
    if (step.endsWith("確定待ち")) a.el("micBtn").click();
    else {
      r.onend(); assert.ok(a.state.reviewing);
      if (step === "言い直し") {
        a.el("sayAgain").click();
        a.go(600); assert.ok(a.state.running, "準備中に時間切れにしない");
        a.talkDone();
      }
    }
    const lateResult = r.onresult, lateEnd = r.onend;
    a.go(300); assert.ok(a.state.timeUp && !a.state.running, step);
    assert.ok(!a.state.reviewing && !a.state.recording && !a.state.exchanges);
    a.go(3100); assert.strictEqual(a.screen(), "home");
    a.quick(1); a.go(2000);
    lateResult?.(heard("前の通話の続き", true)); lateEnd?.();
    assert.strictEqual(a.el("talkInput").value, "");
    assert.ok(!a.state.exchanges && !a.state.reviewing);
  }
});

test("本番で許可を待つ間は時間と無言判定が止まり、長引いたら文字で続けられる", () => {
  const a = open({ iphone: true, delayed: true });
  a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click(); a.waitForCall();
  const r = speakAfterGreeting(a);
  const left = () => a.state.endAt - a.sandbox.performance.now();
  const before = left();
  a.go(10000); a.checkIdle();
  assert.ok(a.state.recording && !a.state.silenceFills);
  a.go(12000); a.checkIdle();
  const help = a.el("voiceHelp");
  assert.ok(!help.hidden && r.calls.includes("abort"));
  assert.strictEqual(left(), before); assert.strictEqual(a.state.silenceFills, 0);
  help.querySelector(".useText").click();
  assert.ok(help.hidden && a.el("screen-talk").classList.contains("kb"));
  a.el("talkInput").value = "こんにちは"; a.el("talkInput").dispatchEvent({ type: "input" });
  a.el("sendBtn").click(); a.go(1000);
  assert.strictEqual(left(), before - 1000); assert.strictEqual(a.state.exchanges, 1);
});

test("通話前に許可を取り直せなかったら、案内のあと再試行できる", async () => {
  const a = open({ media: async () => { throw Object.assign(new Error(), { name: "NotAllowedError" }); } });
  a.media.asked = false; a.quick(1); await flush();
  const help = a.el("voiceHelp");
  a.go(11000); assert.ok(!help.hidden && a.state.running && !a.state.recording);
  assert.strictEqual(a.el("quickRemaining").textContent, "1枚　残り10秒");
  help.querySelector(".retryVoice").click();
  assert.ok(help.hidden && a.state.recording && !a.media.noMic);
  a.sr().onerror({ error: "not-allowed" });
  assert.ok(!help.hidden && !a.state.recording);
  help.querySelector(".retryVoice").click(); assert.ok(a.state.recording);
});

test("音声認識を拒否されたら再試行。途中まで聞けた場合は下書きを確認できる", () => {
  const a = open({ iphone: true }); a.quick();
  const r = speakAfterGreeting(a), help = a.el("voiceHelp");
  r.onerror({ error: "service-not-allowed" });
  assert.ok(!help.hidden); assert.match(help.querySelector("strong").textContent, /音声認識/);
  help.querySelector(".retryVoice").click(); a.talkDone();
  a.sr().onresult(heard("聞きかけ")); a.sr().onerror({ error: "not-allowed" });
  assert.strictEqual(help.querySelector(".retryVoice").textContent, "下書きを確認");
  help.querySelector(".retryVoice").click();
  assert.ok(a.state.reviewing && !a.state.exchanges);
  assert.strictEqual(a.el("talkInput").value, "聞きかけ");
});

test("自動送信がオンでも、音声認識が通信エラーで途切れたら下書きを残して確認する", () => {
  for (const pending of [false, true]) {
    const a = open(); a.auto(); const r = speakAfterGreeting(a);
    r.onresult(heard("今日は"));
    if (pending) a.el("micBtn").click();
    r.onerror({ error: "network" }); a.go(3000);
    assert.ok(a.state.reviewing && !a.state.recording && !a.state.exchanges);
    assert.strictEqual(a.el("talkInput").value, "今日は");
    a.el("sayAgain").click(); assert.ok(a.state.recording && a.sr() !== r);
  }
});

test("文字を入力したままマイクに戻っても入力欄を隠さない", () => {
  const a = open(); a.quick(); speakAfterGreeting(a);
  const input = a.el("talkInput"); a.el("kbBtn").click();
  input.value = "書きかけ"; input.dispatchEvent({ type: "input" });
  a.el("toMic").click(); a.go(400);
  assert.ok(a.el("screen-talk").classList.contains("kb") && !a.state.recording);
  assert.strictEqual(input.value, "書きかけ");
  input.value = ""; input.dispatchEvent({ type: "input" }); a.el("toMic").click(); a.go(400);
  assert.ok(!a.el("screen-talk").classList.contains("kb") && a.state.recording);
});

test("自動送信をオンにした場合だけ話し終わると送り、返事のあとにまた聞く", async () => {
  const a = open(); a.auto(); a.go(2000);
  assert.strictEqual(a.made.length, 0, "推しが話している間は聞かない");
  a.talkDone(); a.go(400);
  assert.ok(a.state.recording); assert.deepStrictEqual(a.sr().calls, ["start"]);
  a.sr().onresult(heard("今日はね")); a.go(2000); assert.strictEqual(a.state.userTexts.length, 0, "2秒の間では切らない");
  a.sr().onresult(heard("今日はね、雨だったよ", true)); a.go(2600);
  const first = a.sr(); first.onend();
  assert.deepStrictEqual([...a.state.userTexts], ["今日はね、雨だったよ"]);
  a.go(3000); await flush(); a.go(3000); await flush(); a.go(500);
  a.talkDone(); a.go(400);
  assert.ok(a.state.recording && a.sr() !== first, "次の回を自動で聞き始める");
});

test("途中で切れても、前半の言葉を残して続きを聞く", () => {
  const a = open(); a.quick(); a.go(2000); a.talkDone(); a.go(400);
  const r = a.sr(); r.onresult(heard("昨日", true)); r.onend();
  assert.deepStrictEqual(r.calls, ["start", "start"]);
  r.onresult(heard("映画を見た", true)); assert.strictEqual(a.el("talkInput").value, "昨日映画を見た");
});

test("タップで聞き取りを確定し、初期設定では送るまで待つ。何も話していなければやめる", () => {
  const a = open({ mic: false }); a.quick(); a.go(2000); a.talkDone(); a.go(1000);
  assert.ok(!a.state.recording, "声を使わない人には、勝手に聞き始めない");
  a.toggleMic(); assert.ok(a.state.recording && a.state.voice);
  a.sr().onresult(heard("やっほー", true)); a.toggleMic(); a.sr().onend();
  assert.ok(a.state.reviewing && !a.state.exchanges); a.el("sendBtn").click();
  assert.deepStrictEqual([...a.state.userTexts], ["やっほー"]);
  const b = open({ mic: false }); b.quick(); b.go(2000); b.toggleMic(); b.toggleMic();
  assert.ok(!b.state.recording && !b.state.voice);
});

test("推しの返事を待つ間に押しても無視せず、返事のあとに聞き始める", () => {
  const a = open({ mic: false }); a.quick();
  assert.ok(a.state.busy); a.toggleMic(); assert.ok(a.state.voice && !a.state.recording);
  a.go(2000); a.talkDone(); a.go(400); assert.ok(a.state.recording);
});

test("聞いて待つだけの間は黙っている扱いで、推しが声をかける時はマイクを止める", () => {
  const a = open(); a.quick(4); a.go(2000); a.talkDone(); a.go(400); const r = a.sr();
  a.go(21000); a.checkIdle();
  assert.ok(!a.state.recording && a.state.busy); assert.ok(r.calls.includes("abort"));
});

test("別のアプリへ移ると聞くのをやめ、戻ると聞き直す。終わると聞かない", () => {
  const a = open(); a.quick(); a.go(2000); a.talkDone(); a.go(400); a.sr().onresult(heard("あの"));
  a.pauseTalk(); assert.ok(!a.state.recording); a.go(5000); a.resumeTalk(); a.go(400); assert.ok(a.state.recording);
  a.endTalk(); const n = a.made.length; a.go(60000); assert.strictEqual(a.made.length, n); assert.ok(!a.state.recording);
});

test("iPhoneで自動送信を選ぶと自然な区切りで送り、聞き直す前に無音を鳴らす", () => {
  const a = open({ iphone: true }); a.auto(); a.go(2000); a.talkDone(); a.go(400);
  const r = a.sr(); assert.strictEqual(r.continuous, false);
  r.onresult(heard("おはよう", true)); r.onend();
  assert.deepStrictEqual([...a.state.userTexts], ["おはよう"]); assert.deepStrictEqual(r.calls, ["start"], "stop も abort も呼ばない");
  const b = open({ iphone: true }); b.auto(); b.go(2000); b.talkDone(); b.go(400); b.go(5000); b.sr().onend();
  assert.strictEqual(b.order.at(-1), "無音"); b.talkDone(); assert.strictEqual(b.order.at(-1), "start");
  b.sr().onresult(heard("ねえ", true)); b.toggleMic(); assert.ok(!b.sr().calls.includes("stop"), "タップで送る時も、自然に終わるのを少し待つ");
  b.go(1300); assert.ok(b.sr().calls.includes("stop"));
});

test("iPhone：聞こえないまま止まったら一度聞き直し、それでもだめなら文字で話せると伝える", () => {
  const a = open({ iphone: true }); a.quick(4); a.go(2000); a.talkDone(); a.go(400);
  a.go(12100); assert.strictEqual(a.order.at(-1), "無音"); a.talkDone(); const n = a.made.length; assert.strictEqual(n, 2);
  a.go(12100); assert.match(a.el("draft").textContent, /届いていない/); assert.strictEqual(a.made.length, n);
});

test("最初の許可：選んだ物だけ聞き、すぐ止め、断られたら知らせる", async () => {
  const asked = []; let stopped = 0;
  const ok = async (c) => { asked.push(c); return { getTracks: () => [{ stop() { stopped++; } }] }; };
  const a = open({ media: ok, mic: undefined });
  await a.choosePerm(true, true);
  assert.ok(asked[0].audio && asked[0].video && stopped === 1); assert.ok(a.SETTINGS.mic && a.SETTINGS.cam && a.SETTINGS.permAsked);
  await a.choosePerm(true, false); assert.strictEqual(asked[1].video, false); assert.strictEqual(a.SETTINGS.cam, false);
  await a.choosePerm(false, false); assert.strictEqual(asked.length, 2); assert.strictEqual(a.SETTINGS.mic, false);
  const b = open({ media: async () => { throw Object.assign(new Error(), { name: "NotAllowedError" }); } });
  await b.choosePerm(true, true); assert.strictEqual(b.SETTINGS.mic, false); assert.ok(b.media.noMic);
});

test("「使う」と決めた人には、通話がつながる前に1回だけ許可を聞く", async () => {
  let n = 0; const a = open({ media: async () => { n++; return { getTracks: () => [] }; } });
  a.media.asked = false; assert.ok(a.needMedia()); a.quick(); assert.ok(!a.state.running);
  await flush(); assert.ok(a.state.running); assert.strictEqual(n, 1); assert.ok(!a.needMedia());
});
