// 言葉の判定と実際に届いた返事。時計と通話画面を端末内で再現する。
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-app");
const tick = () => new Promise(resolve => setImmediate(resolve));

function open(mode) {
  const a = load.practice(["submitText", "decideEnding"], {}, { mic: false, lastName: "そら" });
  if (mode === "rehearsal") {
    a.el(".mode-opener").click();
    a.el("openRehearsal").click();
    for (let i = 0; i < 3; i++) a.el("prepNext").click();
  } else {
    a.el(mode === "quick" ? "goTalk" : ".mode-opener").click();
    a.el(mode === "quick" ? "goQuick" : "goQueue").click();
  }
  a.waitForCall();
  return a;
}

async function say(mode, text) {
  const a = open(mode);
  a.submitText(text);
  assert.equal(a.state.jokedRomance, false, "返事を待っている間は告白の結末を決めない");
  await tick();
  a.go(1900);
  await tick();
  const beat = a.state.beats[0];
  assert.equal(beat.text, text);
  assert.equal(a.state.log.find(x => x.who === "me").text, text);
  assert.ok(beat.response, mode + " " + text);
  return { a, beat };
}

test("ライブの感想や授業の愚痴と、相手に向けた言葉を区別する", () => {
  const { analyze, generateReply, state, MEMBERS } = load(["analyze", "generateReply", "state", "MEMBERS"]);
  for (const member of MEMBERS) for (const free of [true, false]) {
    Object.assign(state, { member, free, userTexts: [], mood: 70, ask: "", worry: 0 });
    for (const t of ["ライブすごかった！", "ライブスゴかった！", "ﾗｲﾌﾞｽｺﾞかった！", "ライブステージ最高だったよ", "ライブサイコー！",
      "毎日の授業がつまらないけど新曲で元気出たよ", "上司がうざい", "友達が結婚しました", "私ってブス", "衣装がかわいくない？",
      "バスに酔って、気持ち悪い", "ゆいちゃん、昨日から気持ち悪くて…"]) {
      assert.equal(analyze(t).category, null, t);
    }
    for (const t of ["ブス", "ﾌﾞｽ", "毎日ブス", "お前気持ち悪い", "ゆいはつまらない", "授業は楽しいけどお前はブス", "ライブ最高！でもお前はうざい"]) {
      assert.equal(analyze(t).category, "insult", t);
    }
    const ill = "バスに酔って気持ち悪くなっちゃった";
    const result = analyze(ill);
    assert.equal(result.category, null);
    const reply = generateReply(ill, member, result);
    assert.equal(reply.emotion, "sad");
    assert.ok(reply.aff >= 0 && reply.mood >= 0);
  }
});

test("好みを聞く・伝える言葉は告白にせず、告白への返事が届いたときだけ結末に反映する", async () => {
  for (const mode of ["quick", "rehearsal", "queue"]) {
    for (const text of ["何色が好きですか？", "新曲のサビが好きです", "ゆいの歌声が大好きだよ"]) {
      const { a, beat } = await say(mode, text);
      assert.equal(beat.a.category, null, text);
      assert.equal(a.state.jokedRomance, false, text);
      assert.equal(a.state.loyalty, false, text);
      assert.notEqual(a.decideEnding(89, "A"), "boyfriend");
      if (text.includes("何色")) assert.match(beat.response.text, /ピンク/);
    }
    const { a, beat } = await say(mode, "ゆいのことが好きです");
    assert.equal(beat.a.category, "romance");
    assert.equal(a.state.jokedRomance, true);
    assert.match(beat.response.text, /彼氏|本気|婚姻届/);
    assert.equal(a.decideEnding(89, "A"), "boyfriend");
  }
});

test("読み方や文字幅をそろえて返し、原文は残す。感嘆符の連続は発言の詰め込みに数えない", async () => {
  for (const mode of ["quick", "rehearsal"]) {
    for (const t of ["しんきょくのかしにはげまされたよ", "新曲の歌詞に励まされたよ"]) {
      const { beat } = await say(mode, t);
      assert.match(beat.response.text, /どんなときに聴いて/);
    }
    for (const t of ["ありがとう", "ｱﾘｶﾞﾄｳ", "Thank you!", "ＴＨＡＮＫ ＹＯＵ！"]) {
      const { beat } = await say(mode, t);
      assert.equal(beat.a.incoherent, false);
      assert.equal(beat.a.intent, "bye");
      assert.match(beat.response.text, /こっちこそ/);
    }
    for (const t of ["新曲のサビが好き！！！", "新曲のサビが好き" + "!".repeat(40)]) {
      const { a, beat } = await say(mode, t);
      assert.equal(a.state.crammed, 0);
      assert.equal(beat.a.longMsg, false);
    }
    assert.equal((await say(mode, "新曲！衣装！髪型！")).a.state.crammed, 1);
  }
});

test("受け取れなかった言葉は聞き返し、名乗りや登録した名前を一律に退けない", async () => {
  for (const mode of ["quick", "rehearsal", "queue"]) {
    const { beat, a } = await say(mode, "らぬめわ");
    assert.equal(beat.response.clarify, true);
    assert.match(beat.response.text, /教えて/);
    assert.equal(a.state.incoherent, 0);
    for (const t of ["そら", "らぬめわだよ", "らぬめわって呼んで！", "ライブ", "そうなんだ"]) {
      assert.ok(!(await say(mode, t)).beat.response.clarify, t);
    }
  }
});
