// すぐ話す練習。枚数に応じて自動で終了し、早めに終えるときは「またね」。採点は通話後に任意。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const loadApp = require("./load-app");
const answer = require("../lib/ai.js");

const NAMES = ["startFree", "startTalk", "submitText", "checkIdle", "finishIdolReply", "renderChips", "nextSay", "analyze",
  "freeOpen", "repoMeta", "leadLine", "getRel", "FREE_OPEN", "FREE_WAIT", "FREE_WRAP", "FREE_TURNS", "RX_BYE",
  "BEST", "DEX", "PLAY", "HISTORY", "NOTE", "NOTES", "MISSIONS", "today", "lagged", "screen:()=>screenNow"];
function open(id = "yui", name = "そら") {
  return loadApp.practice(NAMES, {}, { lastMember: id, lastName: name });
}
const idol = (s) => s.log.filter((l) => l.who === "idol").map((l) => l.text);

test("「話す」で枚数を選ぶ。1〜20枚の範囲と表示が一致し、選ぶまでは通話を始めない", () => {
  const a = open(); a.el("goTalk").click();
  assert.ok(a.el("practiceModes").open && !a.state.running);
  assert.strictEqual(a.el("takeSeconds").textContent, "約20秒");
  a.choose(0); assert.strictEqual(a.state.ticket.count, 1); assert.ok(a.el("takeLess").disabled);
  a.choose(21); assert.strictEqual(a.state.ticket.count, 20); assert.ok(a.el("takeMore").disabled);
  assert.strictEqual(a.el("takeSeconds").textContent, "約200秒");
});

test("練習方法を切り替えると説明の先頭に戻り、枚数を保ったまま開始ボタンが切り替わる",()=>{
  const a=open();
  a.el("goTalk").click(); a.choose(3);
  const options=a.el("practiceModes").querySelector(".practice-options");
  for(const quick of [false,true]){
    options.scrollTop=120;
    a.el(quick?"chooseQuick":"chooseEvent").click();
    assert.strictEqual(options.scrollTop,0);
    assert.strictEqual(a.el("goQuick").hidden,!quick);
    assert.strictEqual(a.el("goQueue").hidden,quick);
    assert.strictEqual(a.el("openRehearsal").hidden,quick);
    assert.strictEqual(a.state.ticket.count,3);
  }
});

test("初めてAIか台本を選んだら、同じ枚数・練習方法の参加券で開始を待つ", () => {
  for (const quick of [true, false]) for (const useAI of [true, false]) {
    const a = loadApp.practice(["screen:()=>screenNow"], {}, { aiConsent: undefined });
    const start = a.el(quick ? "goQuick" : "goQueue");
    const label = quick ? start : a.el("#goQueue b");
    a.el(quick ? "goTalk" : ".mode-opener").click(); a.choose(1);
    assert.match(label.textContent, /AIか台本を選ぶ/);
    start.click(); a.go(8000);
    assert.equal(a.el("aiModal").style.display, "flex");
    assert.match(a.el("aiNext").textContent, /参加券に戻/);
    assert.match(a.el("aiQuota").textContent, /あと30枚/);
    a.el(useAI ? "aiYes" : "aiNo").click(); a.go(30000);
    assert.equal(a.screen(), "home"); assert.ok(a.el("practiceModes").open && !a.state.running);
    assert.equal(a.el("goQueue").hidden, quick);
    assert.equal(a.el("takeSeconds").textContent, "約10秒");
    assert.match(a.el("practiceReply").textContent, useAI ? /AI会話/ : /台本/);
    assert.match(label.textContent,useAI?/AI・1枚/:/台本・消費なし/);
    assert.match(label.textContent, quick ? /10秒で話す/ : /順番待ち/);
    start.click(); a.waitForCall();
    assert.equal(a.state.free, quick); assert.equal(a.state.aiAllowed, useAI);
    assert.equal(a.state.endAt - a.sandbox.performance.now(), 10000);
  }
});

test("設定から選ぶと設定に、リハーサルから選ぶと最終確認に戻る", () => {
  const a = loadApp.practice([], {}, { aiConsent: undefined });
  a.el("homeSettings").click(); a.el("aiToggle").click();
  assert.match(a.el("aiNext").textContent, /設定に戻/);
  a.el("aiYes").click(); a.go(30000);
  assert.equal(a.el("setModal").style.display, "flex");
  assert.ok(a.SETTINGS.aiConsent && !a.el("practiceModes").open && !a.state.running);
  const b = loadApp.practice(["screen:()=>screenNow"], {}, { aiConsent: undefined });
  b.el(".mode-opener").click(); b.el("openRehearsal").click();
  for (let i = 0; i < 3; i++) b.el("prepNext").click();
  assert.match(b.el("aiNext").textContent, /参加内容の確認に戻/);
  b.el("aiYes").click(); b.go(30000);
  assert.equal(b.screen(), "prep"); assert.ok(!b.el("prepCheck").hidden && !b.state.running);
  assert.match(b.el("checkReply").textContent, /AI会話/);
  b.el("prepNext").click(); b.waitForCall();
  assert.ok(b.state.rehearsal && b.state.aiAllowed);
});

test("参加券は文字なら送信方法を示し、マイクに戻すと声の自動送信を表示する", () => {
  const a = loadApp.practice(["syncWays"], { window: { addEventListener() {}, SpeechRecognition() {} } }, { mic: false });
  a.el("goTalk").click();
  for (const mic of [false, true, false]) {
    a.SETTINGS.mic = mic; a.syncWays();
    assert.equal(a.el("textPolicy").hidden, mic);
    assert.equal(a.el("autoSendToggle").hidden, !mic);
    assert.equal(a.el("sendSetting").hidden, false, "詳細設定では声の設定を残す");
  }
});

test("すぐ話すときは1枚10秒・3枚30秒で自動終了。無言なら記録を残さずホームへ", () => {
  for (const n of [1, 3]) {
    const a = open(); a.quick(n);
    assert.ok(a.state.running && a.state.free && !a.el("practiceModes").open);
    assert.strictEqual(a.screen(), "talk");
    assert.strictEqual(a.state.missions.length, 0);
    assert.strictEqual(a.el("quickRemaining").textContent, n + "枚　残り" + n * 10 + "秒");
    const start = a.el("chat").children.map((x) => x.textContent).join("");
    assert.ok(start.includes(n + "枚・約" + n * 10 + "秒"));
    assert.match(start, /自動で終わり/);
    assert.doesNotMatch(start, /時間の決まりはありません|無制限/);
    a.go(n * 10000 - 1); assert.ok(a.state.running);
    assert.match(a.el("quickRemaining").textContent, /残り1秒/);
    a.go(1); assert.ok(a.state.timeUp && !a.state.running);
    assert.match(a.el("quickRemaining").textContent, /残り0秒/);
    a.go(3100); assert.strictEqual(a.screen(), "home");
    assert.strictEqual(a.getRel("yui", "そら").sessions, 0);
  }
});

test("通話の入口によらず、すぐ話すときは本番の難易度が秒数や返事の速さに残らない", () => {
  const a = open(); a.state.diff = a.DIFFS[3]; a.startFree();
  assert.strictEqual(a.lagged(1000), 1000);
  a.go(20000); assert.ok(a.state.timeUp && !a.state.running);
});

test("入力中も時計が進み、時間切れの下書きは送らず、もう一度なら改めて枚数を選ぶ", async () => {
  const a = open(); a.quick(1); a.go(2000);
  a.submitText("こんにちは");
  a.go(2000); await new Promise((resolve) => setImmediate(resolve));
  assert.ok(!a.state.busy);
  assert.equal(a.state.endAt-a.sandbox.performance.now(),8000,"返事を待つ間は残り8秒を維持");
  a.go(7500);
  const input = a.el("talkInput");
  input.value = "書きかけ"; input.dispatchEvent({ type: "input" });
  a.go(500); assert.ok(a.state.timeUp); assert.deepStrictEqual([...a.state.userTexts], ["こんにちは"]);
  a.go(3100); assert.strictEqual(a.screen(), "result"); assert.ok(!a.state.result);
  assert.doesNotMatch(a.el("repoLog").innerHTML, /書きかけ/);
  a.el("retry").click(); assert.ok(a.el("practiceModes").open && !a.state.running);
  assert.strictEqual(a.el("chooseQuick").getAttribute("aria-pressed"), "true");
  a.choose(3); a.el("goQuick").click();
  assert.strictEqual(a.state.durationMs, 30000); assert.strictEqual(input.value, "");
});

test("画面の時計を書き換える前でも、締切を過ぎて送信した文字は記録しない", () => {
  const a = loadApp.practice([], { requestAnimationFrame: () => 0 });
  a.quick(1); a.go(10000);
  assert.ok(a.state.running, "時計の表示処理だけを止めた状態");
  const input = a.el("talkInput");
  input.value = "間に合わなかった"; input.dispatchEvent({ type: "input" });
  a.el("sendBtn").click(); a.tickTimer();
  assert.ok(a.state.timeUp && !a.state.running && !a.state.exchanges);
  assert.ok(!a.state.log.some((x) => x.who === "me"));
});

test("本番リハーサルは秒数とお題を隠し、時間が近づいたら終了を予告する", () => {
  const a = loadApp.practice(["startRehearsal"], {}, { odai: true });
  a.el("goTalk").click(); a.choose(1); a.el("practiceModes").close();
  a.startRehearsal(); a.waitForCall();
  assert.ok(a.el("screen-talk").classList.contains("rehearsal") && !a.state.free);
  assert.strictEqual(a.state.missions.length, 0);
  assert.strictEqual(a.state.durationMs, 10000);
  assert.strictEqual(a.el("almost").hidden, true);
  a.go(5000); assert.strictEqual(a.el("almost").hidden, false);
  a.go(5000); assert.ok(a.state.timeUp && !a.state.running);
});

test("第一声は、質問の付かないあいさつだけ", () => {
  const { FREE_OPEN } = open();
  for (const id of Object.keys(FREE_OPEN)) for (const k of ["first", "again"]) for (const t of FREE_OPEN[id][k]) assert.doesNotMatch(t, /[？?]|何|話そ/, t);
  const a = open("koharu", ""); a.state.met = true; a.state.callName = "";
  for (let i = 0; i < 20; i++) assert.doesNotMatch(a.freeOpen(a.state.member), /\{n\}|きみ/);
});

test("初回のすぐ話すは、お題なしでも「困ったら」から例文を選べる。選ぶとすぐ送る", () => {
  const a = open(); a.el("goTalk").click();
  assert.equal(a.el("quickHelpNote").hidden, false);
  a.el("goQuick").click(); a.go(3000);
  const chips = () => { const c = a.el("chips"); c.children = []; a.renderChips(); return c.children; };
  assert.equal(a.state.missions.length, 0);
  assert.deepStrictEqual(chips().map((b) => b.textContent), ["困ったら"]);
  const help = chips()[0];
  assert.match(help.children[0].textContent, /押すとすぐ送信/);
  help.click(); assert.equal(a.state.exchanges, 0);
  const examples = chips();
  assert.equal(examples.length, 3);
  examples[0].click();
  assert.equal(a.state.exchanges, 1); assert.equal(a.state.chipCount, 1);
  assert.strictEqual(a.state.help, false);
  a.el("leaveBtn").click(); a.el("leaveBtn").click();
  a.quick();
  assert.equal(a.el("quickHelpNote").hidden, true);
  assert.deepStrictEqual(chips().map((b) => b.textContent), ["困ったら"]);
  a.el("leaveBtn").click(); a.el("leaveBtn").click();
  a.el("goTalk").click(); a.el("odaiToggle").click();
  assert.equal(a.el("quickHelpNote").hidden, false);
  a.el("goQuick").click();
  assert.deepStrictEqual(chips().map((b) => b.textContent), ["困ったら"]);
});

test("やりとりが始まった後は、20秒と、そのあと60秒に1回ずつ声をかけるだけ", () => {
  const a = open(); a.quick(20);
  a.state.exchanges=1;
  a.finishIdolReply("どうしたの？", "happy", 0, 0, null);
  const wait = (sec) => { for (let i = 0; i < sec; i++) { a.go(1000); a.checkIdle(); } a.go(1000); };
  const mood = a.state.mood, n = idol(a.state).length;
  wait(18); assert.strictEqual(idol(a.state).length, n, "18秒では何も言わない");
  wait(4); assert.strictEqual(idol(a.state).pop(), a.FREE_WAIT.yui[0]);
  wait(63); assert.strictEqual(idol(a.state).pop(), a.FREE_WAIT.yui[1]);
  wait(80); assert.strictEqual(idol(a.state).length, n + 2, "3回目は言わない");
  assert.strictEqual(a.state.mood, mood); assert.strictEqual(a.state.silenceFills, 0);
  assert.ok(!a.FREE_WAIT.yui.includes(a.leadLine()));   // 待つ言葉は、AIへ「直前の言葉」として渡さない
});

test("30往復を過ぎたら一度だけ「そろそろかな」と言い、その後も持ち時間内は続けられる", () => {
  const a = open("hinano"); a.quick(20); a.go(2000);
  const reply = () => { a.state.exchanges++; a.finishIdolReply("うん。", "happy", 0, 0, null); a.go(3000); };
  for (let i = 0; i < a.FREE_TURNS - 1; i++) reply();
  assert.ok(!idol(a.state).includes(a.FREE_WRAP.hinano));
  for (let i = 0; i < 5; i++) reply();
  assert.strictEqual(idol(a.state).filter((t) => t === a.FREE_WRAP.hinano).length, 1);
  assert.ok(a.state.running); assert.ok(a.el("byeBtn").classList.contains("hint"));
});

test("「またね」と打っても切れず、早く終えるにはボタンを押す", () => {
  for (const t of ["またね", "じゃあね！", "今日はありがとう、また来るね！", "ばいばい♪"]) {
    const a = open(); a.quick(); a.go(2000); a.submitText(t);
    assert.ok(a.state.byeSaid, t); assert.ok(a.state.running, t);
  }
  const { RX_BYE } = open();
  for (const t of ["また来週テストなんだ", "おやすみの日は何してる？", "またねこカフェに行きたい"]) assert.doesNotMatch(t, RX_BYE, t);
});

test("話した後は、推し度と目標だけが進み、点・結末・自己ベストは残らない", () => {
  const a = open(); a.quick(); a.go(2000); a.state.exchanges = 3; a.state.replies = 2;
  a.state.newNotes = [{ id: "color", label: "好きな色", ans: "ピンク" }];
  a.el("byeBtn").click(); a.go(5000);
  assert.ok(a.el("screen-result").classList.contains("free") || /free/.test(a.el("screen-result").className));
  assert.match(a.el("noteLine").innerHTML, /好きな色.*ピンク/);
  assert.strictEqual(a.getRel("yui", "そら").sessions, 1);
  assert.strictEqual(Object.keys(a.BEST).length, 0); assert.strictEqual(Object.keys(a.DEX).length, 0);
  assert.strictEqual(Object.keys(a.PLAY.bus).length, 0, "部に出たことにはしない");
  assert.strictEqual(a.el("turnCount").textContent, 2);
  assert.match(a.el("logMeta").textContent,/送信3回・返事2回/);
  assert.match(a.repoMeta(true), /枚・約\d+秒/);
  assert.doesNotMatch(a.el("repoLog").innerHTML,/またね！/,"操作用のあいさつは本人が送った言葉として載せない");
});

test("何も話さずに「またね」を押した時は、記録を残さずホームへ戻る", () => {
  const a = open(); a.quick(); a.go(2000); a.el("byeBtn").click(); a.go(5000);
  assert.strictEqual(a.getRel("yui", "そら").sessions, 0);
  assert.ok(a.el("screen-home").classList.contains("active"));
});

test("本番の流れは待機列の後から数え、難易度に応じた持ち時間で採点し、再挑戦で枚数を選び直す", () => {
  for (const [diff, seconds] of [[1, 30], [2, 24], [3, 90]]) {
    const a = open();
    a.state.diff = a.DIFFS[diff];
    a.el(".mode-opener").click(); a.choose(3);
    if (diff === 2) a.el("odaiToggle").click();
    assert.strictEqual(a.el("takeSeconds").textContent, "約" + seconds + "秒");
    a.el("goQueue").click(); assert.strictEqual(a.screen(), "queue");
    assert.strictEqual(a.el("qSec").textContent, "約" + seconds + "秒");
    a.waitForCall(); assert.strictEqual(a.screen(), "talk");
    assert.strictEqual(a.state.missions.length, diff === 2 ? 3 : 0);
    assert.strictEqual(a.el("timeNum").textContent, String(seconds));
    assert.strictEqual(a.lagged(1000), 1000 * a.DIFFS[diff].lagMul);
    a.go(seconds * 1000 - 1); assert.ok(a.state.running);
    a.go(1); assert.ok(a.state.timeUp && !a.state.running);
    a.go(3100); assert.ok(a.state.result && a.screen() === "result");
    a.el("retry").click(); assert.ok(a.el("practiceModes").open && !a.state.running);
    assert.strictEqual(a.el("chooseEvent").getAttribute("aria-pressed"), "true");
  }
});

test("すぐ話すでは部やクイズのお題を出さず、終了のみの「またね」ボタンは発言や日課に数えない", () => {
  const a = open(); a.NOTE.yui = { [a.NOTES.yui[0].id]: 0 };
  a.el("goTalk").click(); a.el("odaiToggle").click(); a.el("goQuick").click();
  assert.strictEqual(a.state.missions.length, 3);
  for (const id of ["quiz", "bu"]) {
    assert.strictEqual(a.MISSIONS.find((m) => m.id === id).when(a.state.member, a.state.ticket), false);
  }
  a.state.missions = a.MISSIONS.filter((m) => ["bye", "mood"].includes(m.id))
    .map((m) => ({ ...m, text: m.text(), check: m.done, done: false }));
  a.today().goals = ["missions", "bye"].map((id) => ({ id, n: 0, v: 0 }));
  a.go(2000); a.submitText("話せてうれしい"); a.state.mood = 85;
  a.el("byeBtn").click(); a.go(3100);
  assert.strictEqual(a.el("missionCount").textContent, "1/2");
  assert.deepStrictEqual(a.today().goals.map((g) => g.n), [1, 0]);
  assert.strictEqual(a.state.exchanges, 1, "終了ボタンは発言回数に加えない");
});

test("長い発言と、くり返した相づちを、とがめない", () => {
  const a = open(); a.quick();
  assert.strictEqual(a.analyze("今日は朝からずっと雨で電車も遅れていて、会社に着いたらもうお昼前だったんだよね").category, null);
  a.state.userTexts = ["そうなんだ"]; assert.strictEqual(a.analyze("そうなんだ").repeat, false);
  a.state.userTexts = ["旅行に行きたい"]; assert.strictEqual(a.analyze("旅行に行きたい").repeat, true);
});

test("AIには両方とも持ち時間があると伝え、すぐ話すは順番待ちなしで任意採点と伝える", async () => {
  let sent = ""; const deps = { env: { GEMINI_API_KEY: "x" }, fetch: async (_u, o) => { sent = JSON.parse(o.body).systemInstruction.parts[0].text; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"reply":"うん","emotion":"happy","aff":1,"mood":1}' }] } }] }) }; } };
  assert.strictEqual((await answer("POST", { member: "yui", user: "やあ", free: true }, deps)).status, 200);
  const quick = sent;
  await answer("POST", { member: "yui", user: "やあ" }, deps);
  for (const prompt of [quick, sent]) {
    assert.match(prompt, /短い1対1ビデオ通話/);
    assert.match(prompt, /参加券の枚数に応じた持ち時間/);
    assert.doesNotMatch(prompt, /時間を決めず|時間制限なし|無制限/);
  }
  assert.match(quick, /順番待ちなし。採点は通話後に任意/);
  assert.doesNotMatch(sent, /順番待ちなし。採点は通話後に任意/);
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
  const a = open(); a.quick(); a.go(3000);
  Object.assign(a.state, { worry: 2, exchanges: 2, say: ["聞いてくれてありがとう", "ちょっと元気出た", "ゆいならどうする？"] });
  assert.deepStrictEqual(Array.from(a.nextSay()), ["聞いてくれてありがとう", "ちょっと元気出た", "ゆいならどうする？"]);
});

test("深刻な言葉には、いつも同じ受け方をして、相談できる所を出す", () => {
  const a = open(); a.quick(); a.go(3000);
  const box = a.el("chat"), shown = () => JSON.stringify([a.state.log, box.children.map((c) => c.textContent + c.innerHTML)]).replace(/<[^>]*>/g, "");
  assert.doesNotMatch(shown(), /まもろうよ/);
  a.submitText("もう消えたい");
  assert.match(shown(), /まもろうよ こころ/);
  const b = talker(); for (let i = 0; i < 3; i++) assert.match(b.say("死にたい" + "…".repeat(i)).text, /相談窓口/);
});

test("悩みを聞いている間は、「キュン！」やハートを出さない", () => {
  const src = fs.readFileSync(path.join(__dirname, "../app/index.html"), "utf8");
  for (const line of ['if(aff>=8 && !calm) floatHearts()', '&& !calm) uchiwa("キュン！")', 'state.hype>=100 && !calm']) assert.ok(src.includes(line), line);
  const a = open(); a.quick(); a.go(3000);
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
