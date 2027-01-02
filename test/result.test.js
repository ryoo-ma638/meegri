// 点と記録は通話の終了時に確定し、後から届く講評とは切り離す。通信はすべて模擬。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const NAMES = ["state", "MEMBERS", "HISTORY", "BEST", "DEX", "REL", "ENDING_MAP", "SETTINGS", "decideResult", "decideEnding", "ruleScore", "rankOf", "showResult", "leaveResult",
  "makeTicket", "today", "newPlay", "getPlay:()=>PLAY", "setPlay:(p)=>{PLAY=p}", "screen:()=>screenNow", "showScreen", "goBack", "repoMeta"];
// 良い結末。どれも、62点以上（Bランク以上）の時だけ出てよい
const GOOD = ["perfect", "great", "godtier", "boyfriend", "soulfan", "hype", "okaeri", "recover", "natural", "gachiSafe", "manners", "loyal"];
const FINE_CALL = { result: null, judging: null, event: null, callName: "そら", nickname: "そら", bu: 2, rehearsal: false, exchanges: 6, chipCount: 0, mood: 80, minMood: 70, affection: 90,
  fillerCount: 0, crammed: 0, cutoff: false, inappropriate: 0, boundary: 0, contradictions: 0, repeats: 0, incoherent: 0, silenceFills: 0, oneSidedCount: 0, maxCombo: 2, favHits: 0, loyaltyHits: 0,
  jealousyStrong: false, jokedRomance: false, useMemory: false, quizOk: 0, quizDone: false, newNotes: [], missions: [], userTexts: ["こんにちは"], log: [] };
// その結末の条件を満たす通話（点のほかは）
const CALLS = {
  ふつうに良い: {}, 神対応: { mood: 95, affection: 95 }, 盛り上がり: { maxCombo: 6 }, 好きな話題: { favHits: 3 }, 一途: { loyaltyHits: 2 }, 営業: { jokedRomance: true },
  押せ押せ: { jokedRomance: true, boundary: 1 }, 持ち直し: { minMood: 30 }, 天然: { incoherent: 1 }, 前回の続き: { useMemory: true }, お題ぜんぶ: { missions: [{ done: true, text: "a" }] },
};

// ai＝偽の採点。null はAIの失敗、"wait" は返ってこない。answer() で後から返せる
function setup(call = {}, ai = null) {
  let send; const later = new Promise((r) => { send = r; });
  const fetch = async () => { const v = ai === "wait" ? await later : ai; return v ? { ok: true, json: async () => v } : { ok: false, json: async () => ({}) }; };
  const a = loadApp(NAMES, { fetch, setTimeout: (f, ms) => setTimeout(f, ms).unref() });   // 演出の残りを待たずにテストを終える
  Object.assign(a.state, { member: a.MEMBERS[0], ticket: a.makeTicket(4), aiCounted:true, aiAllowed:true }, FINE_CALL, call);
  // 各発言に対応する推しの返事を用意する。回数や好感度だけで評価は作れない。
  const sent=a.state.exchanges-Number(!!a.state.sentAtZero);
  a.state.beats=Array.from({length:sent},(_,i)=>({
    text:["新曲を聴いたよ","朝の電車で聴いてるよ","今日の髪型も好き","いつかライブで聴きたい","また来るよ","ありがとう"][i],
    prompt:i===1?"いつ聴いたの？":"", chip:i<a.state.chipCount, fromAI:true,
    response:i<(call.replies??sent)?{text:"私も楽しみ！",aff:8,mood:6,emotion:"happy"}:null
  }));
  a.SETTINGS.aiConsent=true;
  a.setPlay(a.newPlay());
  a.HISTORY.push({ role: "user", text: "こんにちは" }, { role: "idol", text: "やっほー" });
  a.answer = async (v) => { send(v); await tick(); };
  a.saved = () => JSON.stringify([a.BEST, a.DEX, a.REL, a.getPlay()]);
  a.oshi = () => Object.values(a.REL).reduce((n, r) => n + r.oshido, 0);
  return a;
}
const tick = () => new Promise((r) => setTimeout(r, 5));
const ev = (score, rank = "S") => ({ score, rank, good: "よい", advice: "次", comment: "またね" });

test("台本と同じ採点で、講評の数値やランクを変えても結末・記録は一致する", () => {
  for (const [name, call] of Object.entries(CALLS)){
    const ref=setup(call), original=ref.decideResult(null);
    for(const score of [0,42,61,98,100]){
      const a=setup(call), r=a.decideResult(ev(score,"D"));
      assert.equal(r.eid,original.eid,name);
      assert.equal(r.total,original.total);
      assert.equal(r.rank,original.rank);
      assert.equal(a.saved(),ref.saved());
    }
    for(const n of [0,44,45,61]) assert.ok(!GOOD.includes(setup(call).decideEnding(n,ref.rankOf(n))));
  }
});

test("会話の内容が良ければ、好感度だけで良い結末を取り消さない", () => {
  for (const [name, call] of Object.entries(CALLS)) {
    const a = setup({ affection: 50, ...call }), r = a.decideResult(ev(92));
    if(call.boundary){ assert.ok(r.total<=61); assert.ok(!GOOD.includes(r.eid)); }
    else { assert.strictEqual(r.rank, "S"); assert.ok(GOOD.includes(r.eid), name + " " + r.eid); }
  }
});

test("暴言があった回は、AIが高い点を付けても、ルールの点より上にしない", () => {
  const a = setup({ inappropriate: 1, affection: 60 }), r = a.decideResult(ev(92));
  assert.strictEqual(r.total, a.ruleScore()); assert.strictEqual(r.rank, a.rankOf(r.total)); assert.ok(r.total < 62); assert.strictEqual(a.BEST.yui.score, r.total);
  assert.strictEqual(setup({ inappropriate: 1, affection: 90 }).decideResult(ev(10)).total, r.total);
});

test("推し度・自己ベスト・目標・称号には同じ会話の本体の点を使う", () => {
  const run = (call,score) => {
    const a = setup(call); a.today().goals = [{ id: "score", v: 0, n: 0 }];
    const r = a.decideResult(ev(score)); return { a, r };
  };
  const low=run({replies:0},100), high=run({},0);
  assert.equal(low.a.oshi(),0);
  assert.equal(high.a.oshi(),4);
  assert.deepStrictEqual([low.a.BEST.yui.rank,high.a.BEST.yui.rank],["D","S"]);
  assert.deepStrictEqual([low.a.today().goals[0].n,high.a.today().goals[0].n],[0,1]);
  assert.ok(!low.a.getPlay().titles.rankA && high.a.getPlay().titles.rankS);
  assert.ok(!low.r.gift.join().includes("推しの特別") && high.r.gift.join().includes("推しの特別"));
});

test("ボタンだけの通話は、AIが何点を付けても75点・Bまで", () => {
  const r = setup({ chipCount: 6 }).decideResult(ev(98));
  assert.strictEqual(r.total, 75); assert.strictEqual(r.rank, "B");
});

test("AIが使えない時は、ルールの点で決まる", async () => {
  for (const bad of [null, { score: "たかい", rank: "S" }]) {
    const a = setup({}, bad), rule = a.ruleScore();
    a.showResult(); await tick();
    assert.strictEqual(a.state.result.total, rule); assert.strictEqual(a.state.result.ev, null);
    assert.strictEqual(a.el("rank").textContent, a.rankOf(rule));
  }
});

test("講評が遅くても点と結末をすぐ表示し、講評到着で保存も表示もやり直さない", async () => {
  const a=setup({},"wait");
  a.showResult(); await tick();
  assert.equal(a.el("gradeWait").hidden,true);
  assert.equal(a.el("askCoach").hidden,false); a.el("askCoach").click(); await tick();
  assert.equal(a.el("gradeWait").hidden,false);
  assert.equal(a.el("rank").textContent,a.rankOf(a.ruleScore()));
  assert.ok(a.el("endingCard").innerHTML.replace(/<wbr>/g,"").includes(a.ENDING_MAP[a.state.result.eid].name));
  const after=a.saved();
  a.el("screen-result").scrollTop=220;
  await a.answer(ev(42));
  assert.equal(a.el("gradeWait").hidden,true);
  assert.equal(a.el("screen-result").scrollTop,220);
  assert.ok(a.el("items").innerHTML.includes("AIの講評"));
  assert.equal(a.state.result.total,a.ruleScore());
  a.decideResult(ev(95));
  assert.equal(a.saved(),after);
  assert.equal(a.getPlay().calls,1);
});

test("採点を待つ間に画面を離れたら、ルールの点で1回だけ記録し、後から届いた採点は使わない", async () => {
  const a = setup({}, "wait"), rule = a.ruleScore();
  a.showResult(); a.el("askCoach").click(); await tick(); a.leaveResult();
  assert.strictEqual(a.BEST.yui.score, rule);
  const after = a.saved(); a.state.member = a.MEMBERS[1];
  await a.answer(ev(12));
  assert.strictEqual(a.saved(), after); assert.strictEqual(a.getPlay().calls, 1);
});

test("「記録を残す」を切っている時は、結果は出すが保存しない", async () => {
  const a = setup({}, ev(80)); a.SETTINGS.saveRecords = false; const before = a.saved();
  a.showResult(); await tick();
  assert.strictEqual(a.state.result.rank, a.rankOf(a.ruleScore())); assert.strictEqual(a.saved(), before);
  assert.ok(a.el("bestLine").innerHTML.includes("設定で記録をオフ中"));
});

test("暴言・無言・時間切れなどの結末は、点に関係なく起きた事で決まる", () => {
  for (const [call, eid] of [[{ inappropriate: 1 }, "creep"], [{ exchanges: 0 }, "blank"], [{ mood: 20 }, "salt"], [{ oneSidedCount: 2 }, "oneway"], [{ incoherent: 2 }, "nazo"], [{ cutoff: true }, "maki"]])
    for (const score of [30, 70]) assert.strictEqual(setup(call).decideResult(ev(score)).eid, eid);
});

// ---- 結果画面の並びと、出す文 ----
const html = require("fs").readFileSync(require("path").join(__dirname, "..", "app", "index.html"), "utf8");

test("見せる順：点→推しの一言→完走と約束→記憶→お題→採点→次のヒント→ノート→結末と保存・共有→進んだ物→話したこと", () => {
  const at = ["totalScore", "idolFb", "promiseHint", "memoryChoice", "rememberToggle", "missionCount", "repoMissions", "quickScore", "scoreGuide", "items", "nextTip", "noteLine", "endingCard", "saveRepo", "shareBtn", "oshiLine", "dayLine", "repoLog", "retry"].map((id) => html.indexOf('id="' + id + '"'));
  assert.ok(at.every((x) => x > 0)); assert.deepStrictEqual(at, [...at].sort((x, y) => x - y));
});

const texts = require("./load-app")(["RESULT_SAY", "MEMBERS", "phrases"]);
test("結果の一言は、3人の話し方で、起きた事ごとに全部ある", () => {
  const keys = ["S", "A", "B", "C", "D", "rude", "push", "quiet", "gaps", "oneway", "moody", "jealous"];
  for (const m of texts.MEMBERS) {
    const say = texts.RESULT_SAY[m.id];
    assert.deepStrictEqual(Object.keys(say).sort(), [...keys].sort());
    for (const t of Object.values(say)) {
      assert.ok(t.length <= 36, t);
      for (const me of ["わたし", "うち", "こはる"]) if (me !== m.ich) assert.ok(!t.includes(me), m.id + " " + t);
      if (m.id === "hinano") assert.ok(!t.includes("！"), t);   // ひなのは「！」をほとんど使わない
    }
  }
});

function show(call, ev) { const a = setup(call, ev); a.showResult(); if(!a.el("askCoach").hidden) a.el("askCoach").click(); return tick().then(() => a); }
test("次の目標は1つ。詳しい採点の中でAIの講評も読める", async () => {
  const tip = async (call, e) => (await show(call, e)).el("nextTip").innerHTML.replace(/<wbr>/g, "");
  const ai = (await show({},ev(80))).el("items").innerHTML.replace(/<wbr>/g,"");
  assert.ok(ai.includes("AIの講評") && ai.includes("次</span>") && ai.includes("よかった所"),ai.slice(0,200));
  assert.match(await tip({ exchanges: 0 }), /最初のひと言/);
  const withHints = setup({ exchanges: 0 });
  withHints.SETTINGS.odai = true; withHints.showResult(); await tick();
  assert.match(withHints.el("nextTip").innerHTML.replace(/<wbr>/g, ""), /候補を押すだけ/);
  assert.ok((await tip({ crammed: 2 })).includes("1回に話すことを1つ"));
  assert.ok(!(await tip({ crammed: 2 })).includes("AIの講評"));
  assert.ok((await tip({ crammed: 1, cutoff: true })).includes("残り5秒"));   // ○より△を先に
  assert.match(await tip({}), /次の目標/);
  assert.ok(((await show({}, { ...ev(80), advice: "" })).el("items").innerHTML.replace(/<wbr>/g,"")).includes("よかった所"));
});

test("暴言の回は、AIの褒め言葉も助言も出さない", async () => {
  const a = await show({ inappropriate: 1 }, { ...ev(92), good: "とても自然でした", comment: "だいすき" });
  assert.ok(!a.el("nextTip").innerHTML.includes("自然")); assert.ok(!a.el("idolFb").innerHTML.includes("だいすき"));
  assert.ok(a.el("nextTip").innerHTML.replace(/<wbr>/g, "").includes("きつい言葉"));
});

test("もらった物は窓で見せているので、結果画面では畳んでおく", async () => {
  const day = (await show({}, ev(92))).el("dayLine").innerHTML;
  assert.ok(day.startsWith("<details") && !day.includes("<details open") && day.includes("きょうの目標"));
});

test("初回と図鑑で付け替えた後の称号は画像と同じで、図鑑からだけ読んでいた位置に戻る", async () => {
  const a = await show({}, ev(92)), report = a.el("reportBody");
  assert.ok(a.el("repoMeta").innerHTML.includes("はじめての通話") && a.repoMeta().includes("はじめての通話"));
  report.scrollTop = 318;
  a.showScreen("dex");
  report.scrollTop = 0;
  a.getPlay().title = "rankA";
  a.goBack();
  assert.strictEqual(a.screen(), "result");
  assert.strictEqual(report.scrollTop, 318);
  assert.ok(a.el("repoMeta").innerHTML.includes("話し上手") && a.repoMeta().includes("話し上手"));
  a.showScreen("home"); a.showScreen("result");
  assert.strictEqual(report.scrollTop, 0);
});

test("記録後、講評が届くまでに日付が変わっても、目標の数は記録した日と同じ", async () => {
  const a = setup({}, "wait");
  a.today().goals = ["talk", "score", "own"].map(id => ({ id, n: 0 }));
  a.showResult(); a.el("askCoach").click(); await tick();
  a.decideResult(null);   // 採点を待つ間に裏へ回った
  a.getPlay().today = null;   // 次の日の目標は未達成
  a.today();
  await a.answer(ev(90));
  assert.strictEqual(a.el("scoreSource").textContent,"端末で採点","後からAIの講評が届いても採点元を取り違えない");
  const day = a.el("dayLine").innerHTML;
  assert.ok(day.includes("きょうの目標 2/3") && day.includes("自分の言葉で8回話す"));
  assert.strictEqual((day.match(/class="done"/g) || []).length, 2);
});

test("おかえりエンドは最初の1回だけ。2回目からは、点に合った結末になる", () => {
  const unrelated = setup({useMemory:true});
  assert.notStrictEqual(unrelated.decideResult(ev(70)).eid, "okaeri");
  const a = setup({useMemory:true});
  a.state.beats[0].response.reunion=true;
  assert.strictEqual(a.decideResult(ev(70)).eid, "okaeri");
  a.state.result = null; assert.notStrictEqual(a.decideResult(ev(70)).eid, "okaeri");
});

test("採点の項目と一言は、起きた事に合わせる", async () => {
  const items = async (call) => (await show(call)).el("items").innerHTML.replace(/<wbr>/g, "");
  const quiet = await items({ exchanges: 0, cutoff: true });
  assert.ok(quiet.includes("やりとり") && !quiet.includes("時間切れ") && !quiet.includes("ちょうどいい"));   // 話していない回に、話し方の評価を出さない
  assert.ok(!quiet.includes("下に出る候補"), "お題モードがオフなら候補は出ない");
  assert.ok((await items({ chipCount: 3 })).includes("半分より多く自分の言葉"));   // 最後の2回は締め。本題4回のうち3回が候補
  assert.ok((await items({ chipCount: 6 })).includes("1回でも自分の言葉"));
  const next = async call=>(await show(call)).el("nextTip").innerHTML.replace(/<wbr>/g,"");
  const rehearsal = await next({ rehearsal: true, cutoff: true });
  assert.match(rehearsal, /まもなくお時間です/);
  assert.doesNotMatch(rehearsal, /残り5秒/);
  assert.match(await next({ cutoff: true }), /残り5秒/);
  const other = await show({ jealousyStrong: true, mood: 50 });
  assert.ok(other.el("idolFb").innerHTML.replace(/<wbr>/g, "").includes("ほかの子の話") && other.el("nextTip").innerHTML.replace(/<wbr>/g, "").includes("ほかの推しの名前"));
});

test("自己ベスト更新は、前の記録を超えた時だけ出す", async () => {
  const first = await show({}, ev(80));
  assert.ok(first.el("bestLine").innerHTML.includes("はじめての記録"));
  const b = setup({}, ev(90)); b.BEST.yui = { score: 50, rank: "C" }; b.showResult(); await tick();
  assert.ok(b.el("bestLine").innerHTML.includes("自己ベスト更新"));
});

test("本番の採点元とランクの境界は、確定した点と一致する",async()=>{
  for(const [score,rank] of [[0,"D"],[44,"D"],[45,"C"],[61,"C"],[62,"B"],[75,"B"],[76,"A"],[89,"A"],[90,"S"],[100,"S"]]){
    assert.equal(setup().rankOf(score),rank);
  }
  for(const opts of [{},{chipCount:6},{inappropriate:1},{boundary:1}]){
    const a=await show(opts,ev(98));
    assert.equal(a.el("scoreSource").textContent,"端末で採点");
    const rank=a.rankOf(a.ruleScore());
    assert.equal(a.el("rank").textContent,rank);
    assert.ok(a.el("scoreGuide").innerHTML.includes('aria-current="true"><b>'+rank+'</b>'));
    assert.doesNotMatch(a.el("scoreGuide").innerHTML,/低い方/);
  }
  const c=await show({exchanges:3, replies:1, sentAtZero:true});
  assert.match(c.el("items").innerHTML.replace(/<wbr>/g,""),/送信2回・返事1回/);
  assert.match(c.el("scoreGuide").innerHTML.replace(/<[^>]*>/g,""),/最後の声は点数に含めません/);
  assert.equal(c.el("scoreSource").textContent,"端末で採点");
});

test("画像の会話は画面と同じ順で、待機の声かけを除き最後の発言まで載せる",()=>{
  const a=loadApp(["state","reportMessages","reportLines","MEMBERS"]);
  const g={measureText:text=>({width:text.length*28})};
  a.state.log=Array.from({length:20},(_,i)=>({who:i%2?"idol":"me",text:"発言"+(i+1),wait:i===1}));
  const lines=a.reportLines(g,a.MEMBERS[0]);
  assert.equal(lines.length,19);
  assert.deepStrictEqual(Array.from(lines,l=>l.text),Array.from(a.reportMessages(),l=>l.text));
  assert.equal(lines.at(-1).text,"発言20");
  const short=a.reportLines(g,a.MEMBERS[0],4);
  assert.match(short[0].text,/最初の15件を省略/);
  assert.deepStrictEqual(Array.from(short.slice(1),l=>l.text),["発言17","発言18","発言19","発言20"]);
});

test("保存用の画像は幅1080pxで、作り始めたレポのランクと点数を描く",()=>{
  const drawn=[], canvas={getContext:()=>g,toBlob(){}};
  const g=new Proxy({measureText:t=>({width:t.length*22}),fillText:t=>drawn.push(t)},{
    get:(o,k)=>o[k]??(()=>{})
  });
  let img;
  const a=loadApp(["state","MEMBERS","makeTicket","saveRepoImage"],{Image:function(){img=this;}});
  Object.assign(a.state,{member:a.MEMBERS[0],ticket:a.makeTicket(3),repoScore:86,log:[{who:"me",text:"またね"}]});
  a.el("rank").textContent="A";
  a.sandbox.document.createElement=()=>canvas;
  a.state.missions=[{text:"特定のお題",done:true}];
  a.saveRepoImage(false,()=>{}); img.onload();
  assert.ok(drawn.includes("86 / 100点"));
  assert.ok(!drawn.includes("またね") && !drawn.some(t=>String(t).includes("特定のお題")));
  drawn.length=0;
  a.saveRepoImage(true,()=>{});
  a.state.repoScore=0; a.el("rank").textContent="D"; img.onload();
  assert.equal(canvas.width,1080); assert.ok(canvas.height>700);
  assert.ok(drawn.includes("86 / 100点") && drawn.includes("A") && drawn.includes("またね"));
});
