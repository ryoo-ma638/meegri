// 第一声と、その直後の返事の候補がかみ合う。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const names = ["state", "SETTINGS", "MEMBERS", "EVENT", "SAY", "TOPICS", "BDAY", "startTalk", "nextSay", "makeTicket", "DIFFS", "relAddSession", "analyze", "generateReply", "fill"];

// 通話を始める。第一声の予約は動かさず、つながる前に出る候補を読む
function start(m, { date = "2026-05-10", sessions = 0, memory = false, rehearsal = false } = {}) {
  class Day extends Date { constructor(...a) { super(...(a.length ? a : [date + "T12:00:00"])); } }
  const app = loadApp(names, { setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} });
  app.sandbox.Date = Day;
  for (let i = 0; i < sessions; i++) app.relAddSession(m.id, "そら", 0);
  const member = app.MEMBERS.find((x) => x.id === m.id);
  app.sandbox.getMem = () => (memory ? { lines: [{ role: "user", text: "またね" }] } : null);
  app.sandbox.touchMem = () => {};
  Object.assign(app.state, { member, ticket: app.makeTicket(3), diff: app.DIFFS[1], nickname: "そら", bu: 2, rehearsal, useMemory: memory, missions: [] });
  app.SETTINGS.rememberChats = memory;
  app.SETTINGS.idolFirst = true; // 詳細設定で推しから話しかけてもらう場合
  app.startTalk();
  return app;
}
const chips = (app) => Array.from(app.nextSay());

const { MEMBERS, EVENT, SAY } = loadApp(names);
const plain = (a) => Array.from(a);
const DAYS = { xmas: "2026-12-25", valentine: "2027-02-14", halloween: "2026-10-31", newyear: "2027-01-01", tanabata: "2026-07-07" };

for (const m of MEMBERS) {
  test(m.name + "：「おかえり」の後は、帰ってきた人の返事を出す", () => {
    const app = start(m, { memory: true, sessions: 1 });
    assert.deepStrictEqual(chips(app), plain(SAY.back));
    app.state.say = [];
    assert.deepStrictEqual(chips(app), plain(SAY.back));
    const rehearsal = start(m, { memory: true, sessions: 1, rehearsal: true });
    assert.ok(!rehearsal.state.busy && !rehearsal.state.backHome);
    assert.equal(rehearsal.el("chips").children.length, 0);
  });

  test(m.name + "：前に通話した相手には、「はじめまして！」を出さない", () => {
    const app = start(m, { sessions: 1 });
    assert.ok(!chips(app).includes("はじめまして！"));
    app.state.say = [];
    assert.deepStrictEqual(chips(app), plain(SAY.again));
    const fresh = start(m);
    fresh.state.say = [];
    assert.deepStrictEqual(chips(fresh), plain(SAY.first));
  });

  test(m.name + "：記念日は、その日の第一声に合う返事を出し、押すと話がつながる", () => {
    const loaded = loadApp(names);
    const [mo, d] = loaded.BDAY[m.id];
    const days = { ...DAYS, birthday: `2026-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
    if (days.birthday === days.tanabata) delete days.tanabata;   // ゆいは七夕が誕生日（誕生日が先）
    for (const [key, date] of Object.entries(days)) {
      const app = start(m, { date, sessions: 1, memory: true });
      assert.strictEqual(app.state.event, key);
      assert.deepStrictEqual(chips(app), plain(EVENT[key].sg), key);
      const member = app.state.member;
      for (const raw of EVENT[key].sg) {
        Object.assign(app.state, { userTexts: [], usedLines: {}, ask: "", callName: "そら" });
        const text = app.fill(raw, member), r = app.generateReply(text, member, app.analyze(text));
        const lines = [].concat(...app.TOPICS.map((t) => t.say[m.id])).map((l) => app.fill(l, member));
        assert.ok(lines.includes(r.text), key + "：" + text + " → " + r.text);
      }
    }
  });
}

test("「ただいま！」には「おかえり」と言い直さず、次の話を聞く", () => {
  for (const m of MEMBERS) {
    const app = start(m, { memory: true, sessions: 1 });
    app.state.usedLines = {};
    const r = app.generateReply("ただいま！", app.state.member, app.analyze("ただいま！"));
    assert.match(r.text, /ただいま.*[？?]/, m.name);
    assert.doesNotMatch(r.text, /おかえり/);
  }
});
