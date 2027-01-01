// きょうの目標・来場スタンプ・称号・推し度で開く物
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const names = ["state", "MEMBERS", "NOTES", "NOTE", "REL", "BEST", "DEX", "SETTINGS", "GOALS", "TITLES", "CALLS", "LV_OPEN", "LV_BYE", "SECRET", "dayGoals", "recordPlay",
  "today", "goalDone", "titleName", "callNick", "secretReply", "generateReply", "analyze", "fill", "lvNow", "relAddSession", "pkey"];
function setup() {
  const a = loadApp([...names, "getPlay:()=>PLAY", "setPlay:(p)=>{PLAY=p}", "newPlay"]);
  a.call = (m, more = {}) => Object.assign(a.state, { member: m, callName: "そら", nickname: "そら", exchanges: 4, chipCount: 0, maxCombo: 2, quizOk: 0, newNotes: [],
    missions: [], userTexts: ["こんにちは"], bu: 2, rehearsal: false, usedLines: {}, kinds: {}, say: [], ask: "", mood: 70, stance: 0, longStreak: 0 }, more);
  return a;
}
const at = (a, d) => { const p = a.getPlay(); p.today = null; a.sandbox.Date = class extends Date { constructor(...x) { super(...(x.length ? x : [d + "T12:00:00"])); } }; };

test("目標は毎日3つ、かぶらず、同じ日なら同じ、日が替われば替わる", () => {
  const a = setup(), seen = new Set();
  for (let i = 1; i <= 28; i++) {
    const d = "2027-01-" + String(i).padStart(2, "0"), g = a.dayGoals(d);
    assert.strictEqual(new Set(g.map((x) => x.id)).size, 3);
    assert.strictEqual(JSON.stringify(g), JSON.stringify(a.dayGoals(d)));
    g.forEach((x) => { seen.add(x.id); assert.ok(a.GOALS[x.id].text(x.v).length > 3); });
  }
  assert.ok(seen.size >= 7, [...seen].join());
});

test("スタンプは1日1つ。3つの目標がそろうと金になり、休んでも減らない", () => {
  const a = setup(); at(a, "2027-01-10"); a.call(a.MEMBERS[0]);
  assert.strictEqual(a.recordPlay(60).stamp, true);
  assert.strictEqual(a.recordPlay(60).stamp, false);
  a.today().goals.forEach((g) => { g.n = a.GOALS[g.id].need; });
  assert.strictEqual(a.recordPlay(60).gold, true);
  assert.strictEqual(a.recordPlay(60).gold, false);
  at(a, "2027-02-20");
  assert.strictEqual(a.recordPlay(60).stamp, true);
  assert.strictEqual(a.getPlay().days.length, 2);
});

test("無言の通話では、目標が進まない", () => {
  const a = setup(); at(a, "2027-01-10"); a.call(a.MEMBERS[0], { exchanges: 0 });
  a.recordPlay(0);
  assert.ok(a.today().goals.every((g) => g.n === 0));
});

test("目標は、どれも実際に達成できる", () => {
  for (const id of Object.keys(setup().GOALS)) for (let v = 0; v < 15; v++) {
    const a = setup(); at(a, "2027-01-10");
    a.today().goals = [{ id, v, n: 0 }];
    for (let i = 0; i < 6 && !a.goalDone(a.today().goals[0]); i++) {
      a.call(a.MEMBERS[id === "who" ? v % 3 : i % 3], { bu: v % 5 + 1, maxCombo: 4, quizOk: 1, newNotes: [{}], userTexts: ["またね！"], missions: [{ done: true }, { done: true }] });
      a.recordPlay(80);
    }
    assert.ok(a.goalDone(a.today().goals[0]), id + v);
  }
});

test("称号は20種。条件を満たすともらえ、最初の1つは自動で付く", () => {
  const a = setup(); assert.strictEqual(a.TITLES.length, 20); assert.strictEqual(new Set(a.TITLES.map((t) => t.id)).size, 20);
  at(a, "2027-01-10"); a.call(a.MEMBERS[0]);
  assert.strictEqual(a.titleName(), "");
  assert.deepStrictEqual(Array.from(a.recordPlay(60).titles, (t) => t.id), ["first"]);
  assert.strictEqual(a.titleName(), "はじめての通話");
  // 全部の条件を満たした状態で、20種すべてがもらえる
  const p = a.getPlay(); p.calls = 60; p.wins = 9; p.combo = 6; p.pure = 6; for (let i = 1; i <= 5; i++) p.bus[i] = 1;
  for (let i = 0; i < 31; i++) p.days.unshift({ d: "x" + i, m: "yui" });
  for (const m of a.MEMBERS) { a.relAddSession(m.id, "そら", 200); a.NOTE[m.id] = {}; for (const n of a.NOTES[m.id]) a.NOTE[m.id][n.id] = 0; }
  a.BEST.yui = { score: 95, rank: "S" }; for (let i = 0; i < 23; i++) a.DEX[["perfect","godtier","great","good","manners","maki","fastmaki","blank","salt","creep","nazo","oneway","caught","recover","loyal","hype","soulfan"][i % 17]] = 1;
  a.recordPlay(90);
  assert.strictEqual(Object.keys(a.getPlay().titles).length, 20);
});

for (const [lv, pts] of [[1, 0], [2, 10], [3, 25], [4, 50], [6, 150]]) {
  test("推し度Lv." + lv + "：呼ばれ方とひみつの話が、段どおりに開く", () => {
    const a = setup(), m = a.MEMBERS[0]; a.call(m); a.relAddSession(m.id, "そら", pts);
    assert.strictEqual(a.lvNow(), lv);
    for (const c of a.CALLS) { a.SETTINGS.callAs = c[1]; assert.strictEqual(a.callNick(), "そら" + (lv >= c[2] ? c[1] : "")); }
    a.SETTINGS.callAs = "";
    const t = a.generateReply("ひみつ、教えて？", m, a.analyze("ひみつ、教えて？")).text;
    assert.strictEqual(a.SECRET[m.id].map((x) => a.fill(x, m)).includes(t), lv >= 4, t);
  });
}

test("段ごとの第一声と別れのあいさつが、3人ぶんそろっている", () => {
  const a = setup();
  for (const m of a.MEMBERS) {
    assert.ok(a.LV_BYE[m.id]);
    for (const lv of [2, 4]) { const o = a.LV_OPEN[lv][m.id]; assert.strictEqual(o[1].length, 3); assert.strictEqual(o[2].length, 3); }
  }
});
