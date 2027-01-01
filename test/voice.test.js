// 声で話す：最初の許可、押さずに続く会話、押した時に必ず反応すること、iPhone向けの始め方
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const NAMES = ["startFree", "startTalk", "endTalk", "toggleMic", "checkIdle", "pauseTalk", "resumeTalk", "choosePerm", "needMedia", "startQueue", "state", "media", "tts", "MEMBERS", "SETTINGS", "DIFFS", "makeTicket"];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)";
function open({ iphone = false, media, mic = true } = {}) {
  let now = 1000, seq = 0; const jobs = new Map(), made = [], spoken = [], order = [];
  function SR() { made.push(this); this.calls = []; }
  ["start", "stop", "abort"].forEach((k) => { SR.prototype[k] = function () { this.calls.push(k); order.push(k); }; });
  const synth = { speaking: false, getVoices: () => [], cancel() {}, speak(u) { spoken.push(u); order.push(u.volume === 0 ? "無音" : "声"); } };
  const navigator = { userAgent: iphone ? IPHONE : "Mozilla/5.0 (Macintosh)" };
  if (media) navigator.mediaDevices = { getUserMedia: media };
  const app = loadApp(NAMES, {
    navigator, speechSynthesis: synth, SpeechSynthesisUtterance: function (t) { this.text = t; },
    window: { addEventListener() {}, SpeechRecognition: SR, speechSynthesis: synth },
    performance: { now: () => now }, setInterval: () => 0, clearInterval() {},
    setTimeout: (f, ms) => { jobs.set(++seq, { f, at: now + (ms || 0) }); return seq; }, clearTimeout: (id) => jobs.delete(id),
    fetch: async () => { throw new Error("通信しない"); }
  });
  app.go = (ms) => {
    const end = now + ms;
    for (;;) { let id = 0; jobs.forEach((j, k) => { if (j.at <= end && (!id || j.at < jobs.get(id).at)) id = k; }); if (!id) break; const j = jobs.get(id); jobs.delete(id); now = Math.max(now, j.at); j.f(); }
    now = end;
  };
  Object.assign(app.state, { member: app.MEMBERS[0], nickname: "そら", diff: { ...app.DIFFS[1] }, ticket: app.makeTicket(2), bu: 5 });
  Object.assign(app.SETTINGS, { aiConsent: false, mic, permAsked: true });
  app.media.asked = true;
  app.sr = () => made[made.length - 1];
  app.talkDone = () => { const u = spoken[spoken.length - 1]; u.onend(); };      // 推しが話し終わる
  app.label = () => app.el("micLabel").textContent;
  return Object.assign(app, { made, spoken, order });
}
const heard = (text, isFinal) => ({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: !!isFinal })] });
const flush = () => new Promise((r) => setImmediate(r));

test("推しが話し終わると自動で聞き始め、話し終わると自動で送り、返事のあとにまた聞く", async () => {
  const a = open(); a.startFree(); a.go(2000);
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
  const a = open(); a.startFree(); a.go(2000); a.talkDone(); a.go(400);
  const r = a.sr(); r.onresult(heard("昨日", true)); r.onend();
  assert.deepStrictEqual(r.calls, ["start", "start"]);
  r.onresult(heard("映画を見た", true)); assert.strictEqual(a.el("talkInput").value, "昨日映画を見た");
});

test("タップ：始める、話した後はすぐ送る、何も話していなければやめる", () => {
  const a = open({ mic: false }); a.startFree(); a.go(2000); a.talkDone(); a.go(1000);
  assert.ok(!a.state.recording, "声を使わない人には、勝手に聞き始めない");
  a.toggleMic(); assert.ok(a.state.recording && a.state.voice);
  a.sr().onresult(heard("やっほー", true)); a.toggleMic(); a.sr().onend();
  assert.deepStrictEqual([...a.state.userTexts], ["やっほー"]);
  const b = open({ mic: false }); b.startFree(); b.go(2000); b.toggleMic(); b.toggleMic();
  assert.ok(!b.state.recording && !b.state.voice);
});

test("推しの返事を待つ間に押しても無視せず、返事のあとに聞き始める", () => {
  const a = open({ mic: false }); a.startFree();
  assert.ok(a.state.busy); a.toggleMic(); assert.ok(a.state.voice && !a.state.recording);
  a.go(2000); a.talkDone(); a.go(400); assert.ok(a.state.recording);
});

test("聞いて待つだけの間は黙っている扱いで、推しが声をかける時はマイクを止める", () => {
  const a = open(); a.startFree(); a.go(2000); a.talkDone(); a.go(400); const r = a.sr();
  a.go(21000); a.checkIdle();
  assert.ok(!a.state.recording && a.state.busy); assert.ok(r.calls.includes("abort"));
});

test("別のアプリへ移ると聞くのをやめ、戻ると聞き直す。終わると聞かない", () => {
  const a = open(); a.startFree(); a.go(2000); a.talkDone(); a.go(400); a.sr().onresult(heard("あの"));
  a.pauseTalk(); assert.ok(!a.state.recording); a.go(5000); a.resumeTalk(); a.go(400); assert.ok(a.state.recording);
  a.endTalk(); const n = a.made.length; a.go(60000); assert.strictEqual(a.made.length, n); assert.ok(!a.state.recording);
});

test("iPhone：1回ずつ区切り、自然に終わったら切らずに送り、聞き直す前に無音を鳴らす", () => {
  const a = open({ iphone: true }); a.startFree(); a.go(2000); a.talkDone(); a.go(400);
  const r = a.sr(); assert.strictEqual(r.continuous, false);
  r.onresult(heard("おはよう", true)); r.onend();
  assert.deepStrictEqual([...a.state.userTexts], ["おはよう"]); assert.deepStrictEqual(r.calls, ["start"], "stop も abort も呼ばない");
  const b = open({ iphone: true }); b.startFree(); b.go(2000); b.talkDone(); b.go(400); b.go(5000); b.sr().onend();
  assert.strictEqual(b.order.at(-1), "無音"); b.talkDone(); assert.strictEqual(b.order.at(-1), "start");
  b.sr().onresult(heard("ねえ", true)); b.toggleMic(); assert.ok(!b.sr().calls.includes("stop"), "タップで送る時も、自然に終わるのを少し待つ");
  b.go(1300); assert.ok(b.sr().calls.includes("stop"));
});

test("iPhone：聞こえないまま止まったら一度聞き直し、それでもだめなら文字で話せると伝える", () => {
  const a = open({ iphone: true }); a.startFree(); a.go(2000); a.talkDone(); a.go(400);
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
  a.media.asked = false; assert.ok(a.needMedia()); a.startFree(); assert.ok(!a.state.running);
  await flush(); assert.ok(a.state.running); assert.strictEqual(n, 1); assert.ok(!a.needMedia());
});
