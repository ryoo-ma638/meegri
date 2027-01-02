// 推しノート：聞き出し方どおりに話すと必ずたまり、次の通話の「覚えてる？」に使えること。部ごとの様子が点に効くこと。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const app = loadApp(["state", "MEMBERS", "NOTES", "NOTE", "analyze", "generateReply", "weigh", "withQuiz", "answerQuiz",
  "quizFor", "takeNote", "BUS", "BU_OPEN", "buNow", "buHit", "fill"]);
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

// AIの返事は言い回しが決まらない。[メンバー, あなたの言葉, AIの返事, 書かれるノート]。上の3つは、本物のAIが返した文
const AI_SAID = [
  ["yui", "好きな色は？", "好きな色はね、ピンクだよ！", "color"], ["hinano", "好きな色は？", "好きな色は、紫。綺麗だなって思うの。", "color"], ["koharu", "好きな色は？", "こはるの好きな色はミント色だよ。そらも好き？", "color"],
  ["yui", "好きな食べ物は？", "唐揚げ！毎日でもいけるよ〜！", "food"], ["yui", "休みの日は何してる？", "友だちとバドミントンしてるよ！", "holiday"], ["yui", "将来の夢は？", "いちばん後ろの席まで手を振ること！", "dream"],
  ["hinano", "誕生日はいつ？", "11月8日だよ。覚えててくれる？", "bday"], ["hinano", "休みの日は何してる？", "喫茶店で本を読んでるよ。", "holiday"], ["koharu", "ぬいぐるみ好き？", "お部屋にうさぎさんが5匹いるの！", "plush"],
  ["yui", "ライブ楽しみ！", "わたしもライブ大好きだよ！", null], ["yui", "新曲のダンスすごい", "何回も練習したんだよ！", null], ["yui", "今日の衣装かわいい", "ありがとう！ピンクのリボンだよ！", null],
  ["hinano", "今日お休みなんだ", "本当？ゆっくりしてね。", null], ["koharu", "会えて夢みたい！", "夢じゃないの！プリン半分あげるね♡", null], ["yui", "最前の席で夢みたいだった", "いい席だったじゃん！", null],
  ["koharu", "普段は何してるの？", "お部屋でお菓子づくりしてるよ♡", "holiday"], ["hinano", "いつも何飲んでるの？", "紅茶だよ。", "drink"],
  ["hinano", "眠いなあ", "紅茶でも飲む？", null], ["koharu", "プリン食べたい", "半分あげるの！", null], ["yui", "好きな色は？", "それはひみつ！", null],
];
test("AIが自分の言い方で答えても、聞いた事の答えならノートに書き、関係ない話では書かない", () => {
  for (const [id, asked, said, want] of AI_SAID) {
    const m = MEMBERS.find((x) => x.id === id); reset(m); app.takeNote(said, m, asked);
    assert.deepStrictEqual(Array.from(state.newNotes, (n) => n.id), want ? [want] : [], asked + " → " + said);
  }
});

test("「覚えてる？」の問いに出た言葉は、推しの答えとして数えない", () => {
  const m = MEMBERS.find((x) => x.id === "koharu"), said = "サンドイッチなの！", text = said + "もんだいなの！こはるの一度に食べられるプリンの数は、なーんだ？";
  reset(m); app.takeNote(text, m, "お昼何食べた？", said); assert.strictEqual(state.newNotes.length, 0);
  reset(m); app.takeNote("プリンなの！" + text, m, "お昼何食べた？", "プリンなの！"); assert.strictEqual(state.newNotes[0].id, "food");
});

test("どのノートも、書いてある聞き方で聞いて答えを言われれば、AIの返事でも書ける", () => {
  for (const m of MEMBERS) for (const n of NOTES[m.id]) {
    const said = n.id === "view" ? "ライブで見える景色だよ" : n.ans;
    assert.ok(n.q.test(n.how) && (n.got || n.ok || new RegExp(n.ans)).test(said), m.name + "の" + n.label);
  }
});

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

test("通話の中でAIが答えた時も、ノートに書く（AIは偽物）", async () => {
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ reply: "好きな色はね、ピンクだよ！", emotion: "happy", aff: 2, mood: 2 }) });
  const a = loadApp(["state", "MEMBERS", "NOTE", "analyze", "respond", "makeTicket", "SETTINGS"], { fetch, setTimeout: (f, ms) => { const t = setTimeout(f, Math.min(ms, 5)); t.unref(); return t; } });
  a.SETTINGS.aiConsent=true;
  Object.assign(a.state, { member: a.MEMBERS[0], ticket: a.makeTicket(4), nickname: "そら", callName: "そら", running: true, aiAllowed: true, mood: 70, affection: 50, exchanges: 1, combo: 0,
    userTexts: ["好きな色は？"], usedLines: {}, kinds: {}, say: [], newNotes: [], missions: [], log: [], bu: 2, endAt: Infinity });
  const keep = setTimeout(() => {}, 5000);
  await a.respond("好きな色は？", a.analyze("好きな色は？"), false); clearTimeout(keep);
  assert.deepStrictEqual(Array.from(a.state.newNotes, (n) => n.id), ["color"]);
  assert.strictEqual(a.NOTE.yui.color, 0);
});
