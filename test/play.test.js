// きょうの目標・来場スタンプ・称号・推し度で開く物
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const names = ["state", "MEMBERS", "NOTES", "NOTE", "REL", "BEST", "DEX", "SETTINGS", "GOALS", "TITLES", "CALLS", "LV_OPEN", "LV_BYE", "SECRET", "dayGoals", "recordPlay",
  "today", "takeNote", "goalDone", "goalHtml", "titleName", "callNick", "secretReply", "generateReply", "analyze", "fill", "lvNow", "relAddSession", "pkey"];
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

test("月や年をまたいでも前日の目標を繰り返さず、2つ目まで必ずすぐ話すで進められる", () => {
  const a = setup();
  for (const notes of [0, 1, 24]) {
    if (notes === 1) a.NOTE.yui = { color: 0 };
    if (notes === 24) for (const m of a.MEMBERS) a.NOTE[m.id] = Object.fromEntries(a.NOTES[m.id].map(n => [n.id, 0]));
    for (const odai of [true, false]) {
      a.SETTINGS.odai = odai;
      const seen = new Set();
      let prev;
      for (let day = 1; day <= 75; day++) {
        const d = new Date(Date.UTC(2026, 11, day)).toISOString().slice(0, 10);
        const goals = a.dayGoals(d), ids = Array.from(goals, g => g.id);
        assert.strictEqual(ids[0], "talk");
        assert.ok(["who", "bye", "two", "note"].includes(ids[1]));
        for (const id of ids.slice(1)) {
          assert.ok(!prev?.includes(id), d + " " + id);
          seen.add(id);
        }
        prev = ids;
      }
      assert.strictEqual(seen.has("missions"), odai);
      assert.strictEqual(seen.has("note"), notes < 24);
      assert.strictEqual(seen.has("quiz"), notes > 0);
    }
  }
});

test("クイズの遊び方と推しを表示し、部とクイズは本番の流れでだけ達成する", () => {
  const a = setup();
  a.NOTE.yui = { color: 0 };
  const goals = a.today().goals = ["bu", "quiz"].map(id => ({ id, v: 1, n: 0 }));
  assert.match(a.goalHtml(goals[1], true), /本番の流れ.*前に話した推し.*ゆい.*2回.*7秒/);
  for (const mode of [{ free: true }, { rehearsal: true }, {}]) {
    a.call(a.MEMBERS[0], { free: false, quizOk: 1, ...mode });
    a.recordPlay(80);
    assert.deepStrictEqual(goals.map(g => g.n), mode.free || mode.rehearsal ? [0, 0] : [1, 1]);
  }
});

test("再開時は今日書いた件数だけを反映し、記録を切った通話ではノートを増やさない", () => {
  const a = setup();
  a.NOTE.yui = { color: 0 };
  const t = a.today();
  t.goals = [{ id: "note", n: 0, v: 0 }];
  a.call(a.MEMBERS[0]);
  a.SETTINGS.saveRecords = false;
  a.takeNote(a.NOTES.yui[1].key, a.MEMBERS[0]);
  assert.strictEqual(a.today().goals[0].n, 0);
  assert.deepStrictEqual(Object.keys(a.NOTE.yui), ["color"]);
  a.SETTINGS.saveRecords = true;
  a.NOTE.yui.food = 0;
  assert.strictEqual(a.today().goals[0].n, 1);
});

test("最後のノートを聞いて結果前に退出しても、日課と金のスタンプが保存される", () => {
  const a = loadApp.practice(["today", "NOTE", "NOTES", "takeNote", "savePlay", "PLAY"], {}, { mic: false });
  for (const m of a.MEMBERS) a.NOTE[m.id] = Object.fromEntries(a.NOTES[m.id].map(n => [n.id, 0]));
  delete a.NOTE.yui.color;
  a.PLAY.today = null;
  const t = a.today();
  t.goals = ["talk", "note", "own"].map((id, i) => ({ id, v: 0, n: [1, 0, 8][i] }));
  a.PLAY.days.push({ d: t.d, m: "yui" });
  a.savePlay();
  const before = a.store.get("meegri_play_v1");
  a.quick(); a.go(2000);
  a.takeNote(a.NOTES.yui[0].key, a.MEMBERS[0]);
  a.el("leaveBtn").click(); a.el("leaveBtn").click();
  assert.strictEqual(a.el("homeDayCount").textContent, "3/3");
  const saved = JSON.parse(a.store.get("meegri_play_v1"));
  assert.strictEqual(saved.today.goals[1].n, 1);
  assert.strictEqual(saved.days[0].g, 1);
  assert.strictEqual(saved.calls, 0);
  // ノートを書いた直後、日課を書き戻す前に中断した場合。開始件数のない旧版も救済する。
  for (const legacy of [false, true]) {
    const stale = JSON.parse(before);
    if (legacy) delete stale.today.notesAtStart;
    a.store.set("meegri_play_v1", JSON.stringify(stale));
    const b = loadApp(["today", "noteTotal"], { localStorage: a.sandbox.localStorage });
    assert.strictEqual(b.noteTotal(), 24);
    assert.strictEqual(b.today().goals[1].n, 1);
  }
});

test("日課は届いた自分の言葉、称号はさらに返事のある往復、初回は送信で達成", async () => {
  const good = ["新曲の歌詞に励まされたよ", "毎朝、学校に行く前に聴いてるよ！", "衣装のリボンがかわいいね", "ダンスがかっこよかったよ", "また会いに来るね"];
  async function run(words, wait = true, chip = false) {
    const a = loadApp.practice(["today", "PLAY", "submitText", "MISSIONS"], {}, { mic: false });
    const goals = a.today().goals = ["talk", "own"].map(id => ({ id, v: 0, n: 0 }));
    a.quick(3); a.go(2000);
    for (const [i, text] of words.entries()) {
      a.submitText(text, i === 0 && chip);
      if (wait || i + 1 < words.length) {
        a.go(1900); await new Promise(resolve => setImmediate(resolve));
      }
    }
    a.el("byeBtn").click(); a.go(3500);
    assert.match(a.el("noteLine").innerHTML, /きょうの目標/);
    assert.ok(a.PLAY.titles.first && goals[0].n === 1);
    assert.strictEqual(a.MISSIONS.find(m => m.id === "own").done(), goals[1].n >= 3);
    return [goals[1].n, a.PLAY.pure, !!a.PLAY.titles.pure];
  }
  assert.deepStrictEqual(await run(good, false), [5, 4, false]);
  assert.deepStrictEqual(await run(good), [5, 5, true]);
  assert.deepStrictEqual(await run(good, true, true), [4, 0, false]);
  assert.deepStrictEqual(await run(Array(8).fill("ああああ")), [0, 0, false]);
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
    a.SETTINGS.odai = true;
    if (id === "quiz") a.NOTE.yui = { color: 0 };
    a.today().goals = [{ id, v, n: 0 }];
    for (let i = 0; i < 6 && !a.goalDone(a.today().goals[0]); i++) {
      const userTexts = ["こんにちは", "新曲の歌詞に励まされたよ", "好きな色は？", "またね！"];
      a.call(a.MEMBERS[id === "who" ? v % 3 : i % 3], { bu: v % 5 + 1, maxCombo: 4, quizOk: 1, userTexts,
        beats: userTexts.map(text => ({ text })), missions: [{ done: true }, { done: true }] });
      if (id === "note") a.takeNote(a.NOTES.yui[0].key, a.MEMBERS[0]);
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
