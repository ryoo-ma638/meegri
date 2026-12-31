// 台本の返事：話の中身に合う返事を返し、聞いたことへの答えを受け、同じ台詞を繰り返さない。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const app = loadApp(["analyze", "generateReply", "state", "MEMBERS", "TOPICS", "FAV_TALK", "ECHO", "SAY", "ASK_SG", "SILENCE_SG", "fill", "selfTalk", "EVENT"]);
const { state, MEMBERS } = app;

function reset(m, more = {}) {
  Object.assign(state, { member: m, userTexts: [], callName: "そら", nickname: "そら", mood: 70, stance: 0, longStreak: 0,
    jokedRomance: false, dodgedPrivate: false, claimedFirst: false, claimedRegular: false,
    usedLines: {}, ask: "", say: [], almostShown: false }, more);
}
const reply = (text) => app.generateReply(text, state.member, app.analyze(text));

for (const m of MEMBERS) {
  test(m.name + "：質問に答え、相手の言葉を拾う", () => {
    const cases = [["何色が好き？", /(ピンク|紫|ミント)/], ["来月誕生日なんだ", /おめでとう/], ["昨日ラーメン食べた", /ラーメン/],
      ["ハートして！", /ハート/], ["猫飼ってる", /猫/], ["ゲームばっかりしてる", /ゲーム/], ["好きなアニメは？", /アニメ/]];
    for (const [text, want] of cases) for (let i = 0; i < 12; i++) { reset(m); assert.match(reply(text).text, want, text); }
  });

  test(m.name + "：「次いつ会える？」に、次のミーグリと答える", () => {
    for (const text of ["次いつ会える？", "次はいつ会えるの？", "今度いつ会える", "またいつ会えるかな？", "次いつ？"]) { reset(m); assert.match(reply(text).text, /次のミーグリ/, text); }
    for (const text of ["次いつライブあるの？", "誕生日はいつ？", "いつも会えるの楽しみ"]) { reset(m); assert.doesNotMatch(reply(text).text, /次のミーグリ/, text); }
  });

  test(m.name + "：聞いたことへの答えを受ける", () => {
    reset(m);
    state.ask = reply("何色が好き？").ask;
    assert.ok(state.ask, "聞き返している");
    assert.match(reply("青が好き").text, /青/);
    reset(m, { ask: "holiday" });
    assert.match(reply("家でゲームしてるよ").text, /ゲーム/);
  });

  test(m.name + "：同じ話を続けても、同じ台詞を返さない", () => {
    reset(m);
    const lines = ["ハートして！", "ハートください", "ハートお願い"].map((t) => reply(t).text);
    assert.strictEqual(new Set(lines.slice(0, 2)).size, 2);
  });

  test(m.name + "：黙り続けても、同じ台詞をくり返さず質問を振る", () => {
    reset(m);
    const lines = [1, 2, 3, 4].map(() => app.selfTalk(m));
    assert.strictEqual(new Set(lines.map((l) => l.text)).size, 4);
    for (const l of lines) assert.ok(l.sg.length === 3 && /[？?]/.test(l.text), l.text);
  });

  test(m.name + "：返しの候補は、どれを押しても減点されない", () => {
    const pool = [].concat(...m.open.map((o) => o[1]), ...app.TOPICS.map((t) => (Array.isArray(t.sg) ? t.sg : t.sg[m.id])),
      ...app.FAV_TALK[m.id].map((t) => t.sg), ...app.ECHO.map((t) => t.sg), app.SAY.first, app.SAY.again, app.SAY.back, app.SAY.mid, app.SAY.last, app.ASK_SG, app.SILENCE_SG[m.id],
      ...Object.values(app.EVENT).map((e) => e.sg));
    for (const raw of pool) {
      reset(m, { ask: "open" });
      const text = app.fill(raw, m), r = reply(text);
      assert.ok(r.aff > 0, text + " → " + r.text);
      assert.ok(text.length <= 13, "長すぎる候補：" + text);
    }
  });

  test(m.name + "：字幕に収まる長さで返す", () => {
    const lines = [].concat(...app.TOPICS.map((t) => t.say[m.id]), ...app.FAV_TALK[m.id].map((t) => t.say), app.ECHO.map((e) => e[m.id]));
    for (const l of lines) assert.ok(app.fill(l, m, "ラーメン").length <= 46, l);
  });
}
