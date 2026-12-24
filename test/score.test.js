// 点数：候補のボタンだけでは高得点にならず、自分の言葉で答えると伸びる。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const { state, MEMBERS, analyze, weigh, capOwn, rankOf, decideEnding } =
  loadApp(["state", "MEMBERS", "analyze", "weigh", "capOwn", "rankOf", "decideEnding"]);

function reset(more = {}) {
  Object.assign(state, { member: MEMBERS[0], userTexts: [], callName: "そら", mood: 70, stance: 0, longStreak: 0,
    jokedRomance: false, dodgedPrivate: false, ask: "", kinds: {}, chipCount: 0, exchanges: 0 }, more);
}
const w = (aff, text, chip) => weigh(aff, text, analyze(text), chip);

test("候補のボタンは加点が半分で、5を超えない", () => {
  reset(); assert.strictEqual(w(12, "ダンスの話がしたい", true), 5);
  reset(); assert.strictEqual(w(6, "楽しい一日だったよ", true), 3);
});

test("聞かれたことに自分の言葉で答えると加点が増える", () => {
  reset({ ask: "color" });
  const own = w(6, "青が好きだよ", false);
  reset({ ask: "color" });
  const chip = w(6, "青が好きだよ", true);
  assert.ok(own > 6 && chip < 6);
});

test("同じ種類の発言は、くり返すほど加点が減る", () => {
  reset();
  const got = ["ハートして！", "ハート見せて", "ハートちょうだい"].map((t) => w(9, t, false));
  assert.ok(got[0] > got[1] && got[1] > got[2], got.join(","));
});

test("減点は軽くならない", () => {
  reset(); assert.strictEqual(w(-14, "ばか", true), -14);
});

test("ボタンだけの通話はBまで。自分の言葉が1回でもあれば上限なし", () => {
  reset({ exchanges: 8, chipCount: 8 }); assert.strictEqual(rankOf(capOwn(100)), "B");
  reset({ exchanges: 8, chipCount: 7 }); assert.strictEqual(capOwn(100), 100);
  reset({ exchanges: 0, chipCount: 0 }); assert.strictEqual(capOwn(10), 10);
});

test("ボタンばかりのコンボでは「大盛り上がり」にならない", () => {
  const base = { event: null, inappropriate: 0, boundary: 0, repeats: 0, contradictions: 0, incoherent: 0, oneSidedCount: 0, silenceFills: 0,
    cutoff: false, mood: 80, minMood: 70, affection: 70, maxCombo: 5, exchanges: 5, crammed: 0, favHits: 0, loyaltyHits: 0, jealousyStrong: false, jokedRomance: false, useMemory: false };
  Object.assign(state, base, { chipCount: 5 }); assert.notStrictEqual(decideEnding(70, "B"), "hype");
  Object.assign(state, base, { chipCount: 1 }); assert.strictEqual(decideEnding(70, "B"), "hype");
});
