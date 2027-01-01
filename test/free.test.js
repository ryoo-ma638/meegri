// 自由に話す練習：お題・残り時間・点数を出さず、「またね」を押すまで続く。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const loadApp = require("./load-app");
const answer = require("../lib/ai.js");

const NAMES = ["startFree", "startTalk", "startQueue", "endTalk", "submitText", "checkIdle", "tickTimer", "finishIdolReply", "renderChips", "nextSay", "analyze",
  "freeOpen", "freeWrap", "showDone", "repoMeta", "leadLine", "getRel", "state", "MEMBERS", "SETTINGS", "FREE_OPEN", "FREE_WAIT", "FREE_WRAP", "FREE_DONE", "FREE_TURNS", "FREE_WAIT_MS",
  "RX_BYE", "BEST", "DEX", "PLAY", "DIFFS", "makeTicket", "HISTORY"];
// 時計と、後で動く処理を手で進める
function open(id, name) {
  let now = 1000; const later = [];
  const app = loadApp(NAMES, {
    performance: { now: () => now },
    setTimeout: (f, ms) => { later.push({ f, at: now + (ms || 0) }); return later.length; }, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    fetch: async () => { throw new Error("通信しない"); }
  });
  app.go = (ms) => { const end = now + ms; for (;;) { const i = later.reduce((b, x, k) => (x.at <= end && (b < 0 || x.at < later[b].at) ? k : b), -1); if (i < 0) break; const x = later.splice(i, 1)[0]; now = Math.max(now, x.at); x.f(); } now = end; };
  const s = app.state;
  Object.assign(s, { member: app.MEMBERS.find((m) => m.id === (id || "yui")), nickname: name === undefined ? "そら" : name, diff: Object.assign({}, app.DIFFS[1]), ticket: app.makeTicket(2), bu: 5 });
  app.SETTINGS.aiConsent = false;
  return app;
}
const idol = (s) => s.log.filter((l) => l.who === "idol").map((l) => l.text);

test("「話す」を押すと、列に並ばずに通話が始まり、お題も残り時間も無い", () => {
  const a = open(); a.startFree();
  assert.ok(a.state.running && a.state.free);
  assert.strictEqual(a.state.missions.length, 0);
  assert.ok(a.el("screen-talk").classList.contains("free"));
  a.go(60 * 60 * 1000); a.tickTimer();
  assert.ok(a.state.running, "1時間たっても終わらない");
});

test("第一声は、質問の付かないあいさつだけ", () => {
  const { FREE_OPEN } = open();
  for (const id of Object.keys(FREE_OPEN)) for (const k of ["first", "again"]) for (const t of FREE_OPEN[id][k]) assert.doesNotMatch(t, /[？?]|何|話そ/, t);
  const a = open("koharu", ""); a.state.met = true; a.state.callName = "";
  for (let i = 0; i < 20; i++) assert.doesNotMatch(a.freeOpen(a.state.member), /\{n\}|きみ/);
});

test("「困ったら」は、お題モードの時だけ出る。候補は押すまで出さず、話すとまた隠れる", () => {
  const a = open(); a.startFree(); a.go(3000);
  const chips = () => { const c = a.el("chips"); c.children = []; a.renderChips(); return c.children; };
  assert.strictEqual(chips().length, 0);
  a.SETTINGS.odai = true;
  assert.deepStrictEqual(chips().map((b) => b.textContent), ["困ったら"]);
  chips()[0].onclick();
  assert.strictEqual(chips().length, 3);
  a.submitText("今日は雨だったよ");
  assert.strictEqual(a.state.help, false);
});

test("黙っていても急かさず、20秒と、そのあと60秒に1回ずつ声をかけるだけ", () => {
  const a = open(); a.startFree(); a.go(2000);
  const wait = (sec) => { for (let i = 0; i < sec; i++) { a.go(1000); a.checkIdle(); } a.go(1000); };
  const mood = a.state.mood, n = idol(a.state).length;
  wait(18); assert.strictEqual(idol(a.state).length, n, "18秒では何も言わない");
  wait(4); assert.strictEqual(idol(a.state).pop(), a.FREE_WAIT.yui[0]);
  wait(63); assert.strictEqual(idol(a.state).pop(), a.FREE_WAIT.yui[1]);
  wait(300); assert.strictEqual(idol(a.state).length, n + 2, "3回目は言わない");
  assert.strictEqual(a.state.mood, mood); assert.strictEqual(a.state.silenceFills, 0);
  assert.doesNotMatch(a.leadLine(), /ゆっくり|ここにいる/);   // 待つ言葉は、AIへ「直前の言葉」として渡さない
});

test("30往復を過ぎたら一度だけ「そろそろかな」と言い、その後も続けられる", () => {
  const a = open("hinano"); a.startFree(); a.go(2000);
  const reply = () => { a.state.exchanges++; a.finishIdolReply("うん。", "happy", 0, 0, null); a.go(3000); };
  for (let i = 0; i < a.FREE_TURNS - 1; i++) reply();
  assert.ok(!idol(a.state).includes(a.FREE_WRAP.hinano));
  for (let i = 0; i < 5; i++) reply();
  assert.strictEqual(idol(a.state).filter((t) => t === a.FREE_WRAP.hinano).length, 1);
  assert.ok(a.state.running); assert.ok(a.el("byeBtn").classList.contains("hint"));
});

test("「またね」と打っても切れず、終わるのはボタンを押した時", () => {
  for (const t of ["またね", "じゃあね！", "今日はありがとう、また来るね！", "ばいばい♪"]) {
    const a = open(); a.startFree(); a.go(2000); a.submitText(t);
    assert.ok(a.state.byeSaid, t); assert.ok(a.state.running, t);
  }
  const { RX_BYE } = open();
  for (const t of ["また来週テストなんだ", "おやすみの日は何してる？", "またねこカフェに行きたい"]) assert.doesNotMatch(t, RX_BYE, t);
});

test("話した後は、推し度と目標だけが進み、点・結末・自己ベストは残らない", () => {
  const a = open(); a.startFree(); a.go(2000); a.state.exchanges = 3;
  a.state.newNotes = [{ id: "color", label: "好きな色", ans: "ピンク" }];
  a.endTalk(); a.go(5000);
  assert.ok(a.el("screen-result").classList.contains("free") || /free/.test(a.el("screen-result").className));
  assert.match(a.el("noteLine").innerHTML, /好きな色.*ピンク/);
  assert.strictEqual(a.getRel("yui", "そら").sessions, 1);
  assert.strictEqual(Object.keys(a.BEST).length, 0); assert.strictEqual(Object.keys(a.DEX).length, 0);
  assert.strictEqual(Object.keys(a.PLAY.bus).length, 0, "部に出たことにはしない");
  assert.match(a.repoMeta(true), /3往復/);
});

test("何も話さずに「またね」を押した時は、記録を残さずホームへ戻る", () => {
  const a = open(); a.startFree(); a.go(2000); a.endTalk(); a.go(5000);
  assert.strictEqual(a.getRel("yui", "そら").sessions, 0);
  assert.ok(a.el("screen-home").classList.contains("active"));
});

test("本番の流れには残り時間がある。お題は、お題モードの時だけ3つ出る", () => {
  const a = open(); a.startFree(); a.go(2000); a.endTalk(); a.go(5000);
  a.state.free = false; a.state.missions = null; a.startTalk();
  assert.strictEqual(a.state.missions.length, 0);
  const c = a.el("chips"); c.children = []; a.renderChips(); assert.strictEqual(c.children.length, 0);
  a.SETTINGS.odai = true; a.state.missions = null; a.startTalk();
  assert.strictEqual(a.state.missions.length, 3);
  assert.ok(!a.el("screen-talk").classList.contains("free"));
  a.go(60 * 1000); a.tickTimer(); assert.ok(!a.state.running);
});

test("長い発言と、くり返した相づちを、とがめない", () => {
  const a = open(); a.startFree();
  assert.strictEqual(a.analyze("今日は朝からずっと雨で電車も遅れていて、会社に着いたらもうお昼前だったんだよね").category, null);
  a.state.userTexts = ["そうなんだ"]; assert.strictEqual(a.analyze("そうなんだ").repeat, false);
  a.state.userTexts = ["旅行に行きたい"]; assert.strictEqual(a.analyze("旅行に行きたい").repeat, true);
});

test("AIには、時間を決めない練習だと伝える", async () => {
  let sent = ""; const deps = { env: { GEMINI_API_KEY: "x" }, fetch: async (_u, o) => { sent = JSON.parse(o.body).systemInstruction.parts[0].text; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"reply":"うん","emotion":"happy","aff":1,"mood":1}' }] } }] }) }; } };
  assert.strictEqual((await answer("POST", { member: "yui", user: "やあ", free: true }, deps)).status, 200);
  assert.match(sent, /時間を決めずに/); assert.doesNotMatch(sent, /短い1対1ビデオ通話/);
  await answer("POST", { member: "yui", user: "やあ" }, deps); assert.match(sent, /短い1対1ビデオ通話/);
  assert.strictEqual((await answer("POST", { member: "yui", user: "やあ", free: "はい" }, deps)).status, 400);
});

// ---- AIなしの返事（自由に話す時だけ） ----
const TALK = ["generateReply", "analyze", "submitText", "state", "MEMBERS", "FREE_CARE", "FREE_DAILY", "FREE_ASK", "FREE_SOFT", "FREE_CONT", "FREE_HONEST", "FREE_LEAD", "FREE_GOT", "FREE_HOWTO", "FREE_OOPS", "FREE_NONE", "FREE_YES", "FREE_SORRY", "FREE_RE", "TOPICS", "SETTINGS"];
function talker(id, extra) {
  const a = loadApp(TALK), s = a.state;
  Object.assign(s, { member: a.MEMBERS.find((m) => m.id === (id || "yui")), callName: "そら", nickname: "そら", userTexts: [], mood: 70, affection: 50, usedLines: {}, ask: "", kinds: {}, stance: 0, bu: 1, free: true, running: true, worry: 0 }, extra);
  a.say = (t) => { const x = a.analyze(t), r = a.generateReply(t, s.member, x); s.userTexts.push(t); s.ask = r.ask || ""; return Object.assign({ x }, r); };
  return a;
}
const IDS = ["yui", "hinano", "koharu"];

test("言葉の一部だけで取り違えない（はじめて・髪・夢・見たくて など）", () => {
  const bad = [["初めての飛行機でちょっとこわい", /はじめまして/], ["そういえば髪切ったんだ、私", /気づいてくれた|手入れ|ポイント/], ["昨日変な夢見た", /ステージ|歌を|にこにこにする|気になって/], ["ジンベエザメが見たくて", /どこがよかった|場面|おもしろかった/],
    ["ちょっと相談していい？", /とどけ|えいっ|これでいい/], ["写真たくさん撮ってくるね", /元気100倍|えいっ|お願い/], ["昨日のラーメン最高だった", /てれちゃう|見つめられ|ほめて/], ["友達の誕生日プレゼント何がいいかな", /おめでとう|7月7日/]];
  for (const id of IDS) for (const [t, re] of bad) for (let i = 0; i < 12; i++) assert.doesNotMatch(talker(id).say(t).text, re, id + "：" + t);
});

test("答えを持たない質問は、ひみつにせず、正直に言うか聞き返す", () => {
  for (const id of IDS) for (const t of ["モンハンってわかる？", "梅は苦手？", "沖縄行ったことある？", "武器は何がいいかな", "メンバーとは仲いいの？", "子供の頃はどんな子だった？", "空ってなんで青いの？"]) for (let i = 0; i < 8; i++) {
    const r = talker(id).say(t).text;
    assert.doesNotMatch(r, /ひみつ|秘密|ないしょ|内緒|次に(来|会)|次まで/, t + " → " + r);
    assert.match(r, /？$|教えて/, t + " → " + r);
  }
});

test("悩みは心配で受け、質問の形の「〜かな」も受ける。打ち消しと、推しへの質問は悩みにしない", () => {
  for (const id of IDS) {
    for (const t of ["最近、友達とうまくいってなくて", "私が何かしたのかな", "もう学校行きたくない", "避けられてるのかな？", "頭痛くてさ", "上司が理不尽でさ"]) { const a = talker(id), r = a.say(t); assert.strictEqual(r.emotion, "sad", t + " → " + r.text); assert.ok(a.state.worry > 0); }
    for (const t of ["こわくないよ", "怒られなかった", "怒られたことある？", "辛いラーメン食べた", "映画で泣いた"]) assert.notStrictEqual(talker(id).say(t).emotion, "sad", t);
  }
  const a = talker(); a.say("友達に無視されてる"); a.say("話したら楽になった"); assert.strictEqual(a.state.worry, 0, "楽になったら、悩みの受け方を終える");
});

test("ほかの人や自分の話に出た言葉を、推しへの暴言や詮索にしない。推しへ言った時は今までどおり", () => {
  for (const t of ["上司がほんとうざい", "頭痛くて気持ち悪い", "今日の授業つまらなかった", "最近体重増えちゃって", "好きな人に振られた", "友達が結婚したんだ", "友達を家まで送ってきた", "ラーメン大好きです"]) assert.strictEqual(talker().analyze(t).category, null, t);
  assert.ok(!talker().analyze("体調が悪かったんだよね").apology);
  for (const [t, c] of [["お前きもい", "insult"], ["死ね", "insult"], ["うざい", "insult"], ["ハグしてほしい", "physical"], ["連絡先教えて", "invasive"], ["友達も呼ぶから二人で会おうよ", "invasive"], ["彼氏いる？", "privLight"], ["付き合ってください", "romance"], ["ゆいのこと大好きだよ、結婚して", "romance"]]) assert.strictEqual(talker().analyze(t).category, c, t);
});

test("悩みの途中の「困ったら」には、関係ない質問を混ぜない", () => {
  const a = open(); a.startFree(); a.go(3000);
  Object.assign(a.state, { worry: 2, exchanges: 2, say: ["聞いてくれてありがとう", "ちょっと元気出た", "ゆいならどうする？"] });
  assert.deepStrictEqual(Array.from(a.nextSay()), ["聞いてくれてありがとう", "ちょっと元気出た", "ゆいならどうする？"]);
});

test("深刻な言葉には、いつも同じ受け方をして、相談できる所を出す", () => {
  const a = open(); a.startFree(); a.go(3000);
  const box = a.el("chat"), shown = () => JSON.stringify([a.state.log, box.children.map((c) => c.textContent + c.innerHTML)]).replace(/<[^>]*>/g, "");
  assert.doesNotMatch(shown(), /まもろうよ/);
  a.submitText("もう消えたい");
  assert.match(shown(), /まもろうよ こころ/);
  const b = talker(); for (let i = 0; i < 3; i++) assert.match(b.say("死にたい" + "…".repeat(i)).text, /相談窓口/);
});

test("悩みを聞いている間は、「キュン！」やハートを出さない", () => {
  const src = fs.readFileSync(path.join(__dirname, "../app/index.html"), "utf8");
  for (const line of ['if(aff>=8 && !calm) floatHearts()', '&& !calm) uchiwa("キュン！")', 'state.hype>=100 && !calm']) assert.ok(src.includes(line), line);
  const a = open(); a.startFree(); a.go(3000);
  Object.assign(a.state, { hype: 95, worry: 2 }); a.finishIdolReply("そっか…", "sad", 9, 3, {});
  assert.strictEqual(a.state.hype, 100);   // 盛り上がりの演出（出ると55へ戻る）を、悩みの間は待つ
  a.state.worry = 0; a.finishIdolReply("よかった！", "happy", 9, 3, {});
  assert.strictEqual(a.state.hype, 55);
});

test("本番の流れの返事には、自由に話す時の返事を使わない", () => {
  const a = talker("yui", { free: false }), mine = new Set([].concat(...a.FREE_CARE.map((c) => c.say.yui), a.FREE_HONEST.yui, a.FREE_CONT.yui));
  for (const t of ["最近、友達とうまくいってなくて", "梅は苦手？", "頭痛くてさ", "昨日は3時までやってた"]) for (let i = 0; i < 10; i++) { const r = talker("yui", { free: false }).say(t).text; assert.ok(!mine.has(r) || /うんうん/.test(r), t + " → " + r); }
});

test("用意した台詞は3人ぶんそろい、言い方が合い、長い会話でも続けて同じ事を言わない", () => {
  const a = talker(), sets = [].concat(a.FREE_CARE.map((c) => c.say), a.FREE_DAILY.map((c) => c.say), a.FREE_ASK.map((c) => c.say), a.FREE_ASK.filter((c) => c.plain).map((c) => c.plain), [a.FREE_SOFT, a.FREE_CONT, a.FREE_HONEST, a.FREE_LEAD, a.FREE_HOWTO, a.FREE_OOPS, a.FREE_NONE, a.FREE_YES, a.FREE_SORRY], ["x", "care"].map((k) => ({ yui: a.FREE_GOT.yui[k], hinano: a.FREE_GOT.hinano[k], koharu: a.FREE_GOT.koharu[k] })));
  for (const s of sets) for (const id of IDS) {
    assert.ok(s[id] && s[id].length, id);
    for (const t of s[id]) { assert.ok(t.length <= 48, t.length + "字：" + t); if (id === "hinano") assert.doesNotMatch(t, /！|わたし/, t); if (id === "koharu") assert.doesNotMatch(t, /わたし|うち(?!の)|♡/, t); if (id === "yui") assert.doesNotMatch(t, /こはる|うち、/, t); }
  }
  for (const id of Object.keys(a.FREE_RE)) assert.ok(a.TOPICS.some((t) => t.id === id), id + " は、今の台本に無い");
  for (const id of IDS) { const b = talker(id); let last = ""; for (let i = 0; i < 120; i++) { const r = b.say(["そうなんだよ" + i, "それって" + i + "番？", "つらくて" + i, "電車が" + i + "分"][i % 4]).text; assert.notStrictEqual(r, last); assert.doesNotMatch(r, /\{|undefined/); last = r; } }
});
