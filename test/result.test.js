// 結果：AIの採点が決まってから、点・ランク・結末・推し度・目標・もらった物を1回で決める。AIは偽物。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const NAMES = ["state", "MEMBERS", "HISTORY", "BEST", "DEX", "REL", "ENDING_MAP", "SETTINGS", "decideResult", "decideEnding", "ruleScore", "rankOf", "showResult", "leaveResult",
  "makeTicket", "today", "newPlay", "getPlay:()=>PLAY", "setPlay:(p)=>{PLAY=p}", "screen:()=>screenNow"];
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
  Object.assign(a.state, { member: a.MEMBERS[0], ticket: a.makeTicket(4) }, FINE_CALL, call);
  a.setPlay(a.newPlay());
  a.HISTORY.push({ role: "user", text: "こんにちは" }, { role: "idol", text: "やっほー" });
  a.answer = async (v) => { send(v); await tick(); };
  a.saved = () => JSON.stringify([a.BEST, a.DEX, a.REL, a.getPlay()]);
  a.oshi = () => Object.values(a.REL).reduce((n, r) => n + r.oshido, 0);
  return a;
}
const tick = () => new Promise((r) => setTimeout(r, 5));
const ev = (score, rank = "S") => ({ score, rank, good: "よい", advice: "次", comment: "またね" });

test("AIの点が低い時は、どんな通話でも良い結末にならない", () => {
  for (const [name, call] of Object.entries(CALLS)) for (const score of [0, 20, 42, 44, 45, 61]) {
    const a = setup(call), r = a.decideResult(ev(score));
    assert.ok(!GOOD.includes(r.eid), name + " " + score + "点で " + r.eid);
    assert.strictEqual(r.total, score); assert.strictEqual(r.rank, a.rankOf(score));
    assert.strictEqual(JSON.stringify(a.DEX), JSON.stringify({ [r.eid]: 1 }));
  }
});

test("AIの点が高ければ、ルールの点が低くても良い結末になる", () => {
  for (const [name, call] of Object.entries(CALLS)) {
    const a = setup({ affection: 50, ...call }), r = a.decideResult(ev(92));
    assert.strictEqual(r.rank, "S"); assert.ok(GOOD.includes(r.eid), name + " " + r.eid);
  }
});

test("暴言があった回は、AIが高い点を付けても、ルールの点より上にしない", () => {
  const a = setup({ inappropriate: 1, affection: 60 }), r = a.decideResult(ev(92));
  assert.strictEqual(r.total, a.ruleScore()); assert.strictEqual(r.rank, a.rankOf(r.total)); assert.ok(r.total < 62); assert.strictEqual(a.BEST.yui.score, r.total);
  assert.strictEqual(setup({ inappropriate: 1, affection: 90 }).decideResult(ev(10)).total, 10);   // AIのほうが低ければ、AIの点
});

test("AIの点とAIのランクが食い違ったら、点のほうからランクを決める", () => {
  const r = setup().decideResult(ev(42, "S"));
  assert.strictEqual(r.rank, "D"); assert.strictEqual(r.eid, "good");
});

test("推し度・自己ベスト・目標・称号も、AIの点で決まる", () => {
  const run = (score) => { const a = setup(); a.today().goals = [{ id: "score", v: 0, n: 0 }]; const r = a.decideResult(ev(score)); return { a, r }; };
  const low = run(42), high = run(92);
  assert.strictEqual(high.a.oshi() - low.a.oshi(), 4);   // Sは+4、Dは+0
  assert.deepStrictEqual([low.a.BEST.yui.score, low.a.BEST.yui.rank, high.a.BEST.yui.rank], [42, "D", "S"]);
  assert.deepStrictEqual([low.a.today().goals[0].n, high.a.today().goals[0].n], [0, 1]);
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

test("採点を待つ間は何も保存せず、結末も出さない。決まったら1回だけ保存する", async () => {
  const a = setup({}, "wait"), before = a.saved();
  a.showResult(); await tick();
  assert.strictEqual(a.saved(), before); assert.strictEqual(a.el("endingCard").innerHTML, "");
  assert.ok(a.el("screen-result").classList.contains("judging"));
  await a.answer(ev(42));
  assert.ok(!a.el("screen-result").classList.contains("judging"));
  assert.strictEqual(a.el("rank").textContent, "D"); assert.ok(a.el("endingCard").innerHTML.includes(a.ENDING_MAP.good.name));
  const after = a.saved(); a.decideResult(ev(95)); assert.strictEqual(a.saved(), after);
  assert.strictEqual(a.getPlay().calls, 1);
});

test("採点を待つ間に画面を離れたら、ルールの点で1回だけ記録し、後から届いた採点は使わない", async () => {
  const a = setup({}, "wait"), rule = a.ruleScore();
  a.showResult(); await tick(); a.leaveResult();
  assert.strictEqual(a.BEST.yui.score, rule);
  const after = a.saved(); a.state.member = a.MEMBERS[1];
  await a.answer(ev(12));
  assert.strictEqual(a.saved(), after); assert.strictEqual(a.getPlay().calls, 1);
});

test("「記録を残す」を切っている時は、結果は出すが保存しない", async () => {
  const a = setup({}, ev(80)); a.SETTINGS.saveRecords = false; const before = a.saved();
  a.showResult(); await tick();
  assert.strictEqual(a.state.result.rank, "A"); assert.strictEqual(a.saved(), before);
  assert.ok(a.el("bestLine").innerHTML.includes("記録していません"));
});

test("暴言・無言・時間切れなどの結末は、点に関係なく起きた事で決まる", () => {
  for (const [call, eid] of [[{ inappropriate: 1 }, "creep"], [{ exchanges: 0 }, "blank"], [{ mood: 20 }, "salt"], [{ oneSidedCount: 2 }, "oneway"], [{ incoherent: 2 }, "nazo"], [{ cutoff: true }, "maki"]])
    for (const score of [30, 70]) assert.strictEqual(setup(call).decideResult(ev(score)).eid, eid);
});
