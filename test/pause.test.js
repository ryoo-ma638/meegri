// 別のアプリへ移っている間は、残り時間が減らない。通話していない時は何もしない
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

test("中断した時間のぶんだけ、終わりの時刻が後ろへずれる", () => {
  let now = 1000;
  const { state, pauseTalk, resumeTalk, submitText, MEMBERS, makeTicket } = loadApp(["state", "pauseTalk", "resumeTalk", "submitText", "MEMBERS", "makeTicket"], { performance: { now: () => now } });
  pauseTalk(); assert.ok(!state.paused);
  Object.assign(state, { running: true, busy: false, endAt: 21000, lastSendAt: 900, lastActivityAt: 900, member: MEMBERS[0], ticket: makeTicket(2), exchanges: 0 });
  pauseTalk(); now = 61000;
  submitText("こんにちは"); assert.strictEqual(state.exchanges, 0, "止まっている間は送れない");
  resumeTalk();
  assert.strictEqual(state.endAt, 81000);
  assert.strictEqual(state.lastActivityAt, 61000);
  assert.ok(!state.paused);
});
