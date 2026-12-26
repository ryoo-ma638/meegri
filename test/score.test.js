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

test("好感度は高くなるほど上がりにくく、枚数が多いほど1回の重みが小さい。減点はそのまま", () => {
  const { state: s, gainOf, makeTicket } = loadApp(["state", "gainOf", "makeTicket"]);
  s.ticket = makeTicket(2); s.affection = 50; const low = gainOf(10); s.affection = 85; const high = gainOf(10);
  assert.ok(low > high * 2, low + "," + high);
  s.affection = 50; s.ticket = makeTicket(8); assert.ok(gainOf(10) < low / 2);
  assert.strictEqual(gainOf(-14), -14);
});

test("相づちだけの返事は、聞かれた時の答えとして数えない", () => {
  for (const t of ["うん", "そうなんだ！", "へー", "すごいね", "たしかに〜"]) { reset({ ask: "color" }); assert.ok(w(8, t, false) <= 2, t); }
  reset({ ask: "color" }); assert.ok(w(8, "青が好きだよ", false) > 8);
});

test("いちばん珍しい結末は、減点なしのSランクで、お題もぜんぶ達成した時だけ", () => {
  const { state: s, decideEnding: end, makeTicket } = loadApp(["state", "decideEnding", "makeTicket"]);
  Object.assign(s, { inappropriate: 0, boundary: 0, repeats: 0, contradictions: 0, incoherent: 0, oneSidedCount: 0, cutoff: false, silenceFills: 0, exchanges: 6, ticket: makeTicket(4),
    mood: 80, minMood: 70, affection: 96, loyaltyHits: 0, maxCombo: 3, favHits: 0, missions: [{ done: true }, { done: true }, { done: true }] });
  assert.strictEqual(end(92, "S"), "perfect");
  s.missions[2].done = false; assert.notStrictEqual(end(92, "S"), "perfect");
  s.missions[2].done = true; s.repeats = 1; assert.notStrictEqual(end(92, "S"), "perfect");
});
