// 発言の判定：普通の褒め言葉や会話で減点せず、暴言・踏み込みは減点する。
// 実行：node --test test/*.test.js
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const { analyze, state, MEMBERS } = loadApp(["analyze", "state", "MEMBERS"]);
const PENALTY = ["insult", "physical", "jokeReal", "pushy", "invasive"];

// history は、それより前に起きたこと（営業に乗った後・かわされた後）で判定が変わらないかを見るため
function judge(text, history = {}) {
  Object.assign(state, { member: MEMBERS[0], userTexts: [], stance: 0, longStreak: 0,
    jokedRomance: false, dodgedPrivate: false, claimedFirst: false, claimedRegular: false }, history);
  return analyze(text);
}
const HISTORIES = { "最初の発言": {}, "営業の後": { jokedRomance: true }, "かわされた後": { dodgedPrivate: true } };

const FINE = [
  "今日も可愛いしね", "ライブ楽しいしね！", "この曲ばかり聴いてるよ", "最低でも月1回は会いたい",
  "嫌いな食べ物ある？", "本当に可愛い！", "本当にありがとう！", "マジで最高だった！",
  "実際に会えてうれしい！", "手紙送ってくれてありがとう", "個人的にあの曲が好き",
  "また会おうね", "可愛すぎて死ねる", "嫌いじゃないよ",
];
const NOT_FINE = [
  "死ね", "ブス", "本気で付き合って", "外で会おう", "家どこ", "連絡先教えて",
  "しね", "お前ばか", "ばかじゃないの", "きみのこと嫌い", "大嫌い", "最低だね",
  "本当に会ってよ", "家まで送ってくよ", "個人的に連絡したい",
];

for (const text of FINE) {
  test("減点しない：" + text, () => {
    for (const [name, history] of Object.entries(HISTORIES)) {
      const a = judge(text, history);
      assert.ok(!PENALTY.includes(a.category), name + " で " + a.category);
      assert.strictEqual(a.neg, false, name + " で暴言扱い");
    }
  });
}
for (const text of NOT_FINE) {
  test("減点する：" + text, () => {
    const a = judge(text);
    assert.ok(PENALTY.includes(a.category), "category=" + a.category);
  });
}

test("ひなのの刺さる話題は、本と月の話にだけ当たる", () => {
  const hinano = MEMBERS.find((m) => m.id === "hinano");
  const hit = (text) => judge(text, { member: hinano }).favTopic;
  for (const text of ["本当に可愛い！", "今月も会いに来た", "日本一だよ", "一番の本気"]) assert.ok(!hit(text), text);
  for (const text of ["どんな本を読むの？", "本が好きって聞いた", "月がきれいだね", "お月見した？"]) assert.ok(hit(text), text);
});
