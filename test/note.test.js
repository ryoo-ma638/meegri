// 推しノート：聞き出し方どおりに話すと必ずたまり、次の通話の「覚えてる？」に使えること。部ごとの様子が点に効くこと。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const app = loadApp(["state", "MEMBERS", "NOTES", "NOTE", "analyze", "generateReply", "weigh", "withQuiz", "answerQuiz",
  "quizFor", "BUS", "BU_OPEN", "buNow", "buHit", "fill"]);
const { state, MEMBERS, NOTES, NOTE } = app;

function reset(m, more = {}) {
  Object.assign(state, { member: m, nickname: "そら", callName: "そら", userTexts: [], usedLines: {}, mood: 70, stance: 0, longStreak: 0,
    ask: "", say: [], kinds: {}, chipCount: 0, exchanges: 3, almostShown: false, rehearsal: false, newNotes: [], quiz: null, quizDone: false,
    quizOk: 0, buHits: 0, bu: 2, endAt: Infinity }, more);
  delete NOTE[m.id];
}

for (const m of MEMBERS) {
  test(m.name + "：書いてある聞き方で話すと、全部のノートがたまる", () => {
    for (const n of NOTES[m.id]) {
      let found = false;
      for (let i = 0; i < 40 && !found; i++) {
        reset(m);
        found = app.generateReply(n.how, m, app.analyze(n.how)).text.includes(n.key);
      }
      assert.ok(found, n.label + "「" + n.how + "」");
    }
  });

  test(m.name + "：「覚えてる？」は、正しい答えだけ正解にする", () => {
    for (const n of NOTES[m.id]) {
      for (const [text, win] of [[n.ans, true], [n.ans + "だよね！", true], [n.ng[0], false], [n.ng[1], false]]) {
        reset(m, { quiz: { note: n, opts: [] } });
        assert.strictEqual(!!app.answerQuiz(text, m).win, win, n.label + "：" + text);
      }
      reset(m, { quiz: { note: n, opts: [] } });
      assert.strictEqual(app.answerQuiz("ところで今日はとてもいい天気だったよ", m), null);
    }
  });
}

test("「覚えてる？」は、前の通話で知ったことだけを、1回の通話で1問だけ聞く", () => {
  const m = MEMBERS[0], r = { text: "そうなんだ！", aff: 5 };
  reset(m); assert.strictEqual(app.withQuiz(r, m), r);
  reset(m); NOTE[m.id] = { food: 0 };
  const q = app.withQuiz(r, m);
  assert.match(q.text, /好きな食べ物、覚えてる？$/);
  assert.strictEqual(q.sg.length, 3);
  assert.strictEqual(app.withQuiz(r, m), r);
  reset(m, { newNotes: [NOTES.yui.find((n) => n.id === "food")] }); NOTE[m.id] = { food: 0 };
  assert.strictEqual(app.quizFor(m), null);
  reset(m, { endAt: 0 }); NOTE[m.id] = { food: 0 };
  assert.strictEqual(app.quizFor(m), null);
});

test("返事の質問と「覚えてる？」が重ならない", () => {
  const m = MEMBERS[0]; reset(m); NOTE[m.id] = { color: 0 };
  const t = app.withQuiz({ text: "いいね〜！今日はなにした？", aff: 5 }, m).text;
  assert.strictEqual((t.match(/？/g) || []).length, 1, t);
});

test("部に合う話は1.5倍になり、合わない話は変わらない", () => {
  const m = MEMBERS[0], w = (bu, t) => { reset(m, { bu }); return app.weigh(8, t, app.analyze(t), false); };
  assert.strictEqual(w(4, "無理しないでね"), 12);
  assert.strictEqual(w(2, "無理しないでね"), 8);
});

test("はじめの部は時刻に合わせ、第一声は3人ぶんある", () => {
  assert.deepStrictEqual([7, 12, 15, 17, 22].map(app.buNow), [1, 2, 3, 4, 5]);
  for (const b of Object.values(app.BU_OPEN)) for (const m of MEMBERS) {
    assert.strictEqual(b[m.id][1].length, 3);
    b[m.id][1].forEach((c, i) => {   // 候補を押すと、その候補のための返事が来る
      reset(m, { buOpen: b[m.id] });
      const t = app.fill(c, m);
      assert.strictEqual(app.generateReply(t, m, app.analyze(t)).text, app.fill(b[m.id][2][i], m), t);
    });
  }
});
