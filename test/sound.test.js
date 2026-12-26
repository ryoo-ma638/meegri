// 音：設定で切れること、マイクが拾わないよう録音中は音楽が消えること、場面ごとに曲が替わること
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const node = () => ({ connect() {}, start() {}, stop() {}, type: "", frequency: {}, threshold: {}, ratio: {},
  gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} } });
function setup() {
  let made = 0;
  class AudioContext {
    constructor() { this.currentTime = 1; this.state = "running"; this.destination = {}; }
    createOscillator() { made++; return node(); }
    createGain() { return node(); }
    createDynamicsCompressor() { return node(); }
  }
  const app = loadApp(["SETTINGS", "state", "MEMBERS", "SE", "SONGS", "CHORDS", "se", "music", "musicLevel", "playMusic", "showScreen", "songStep"],
    { window: { addEventListener() {}, AudioContext }, setInterval: () => 1, clearInterval() {} });
  return { ...app, made: () => made };
}

test("効果音は、設定を切ると1つも鳴らない", () => {
  const a = setup(); a.SETTINGS.sfx = false; a.se("win"); assert.strictEqual(a.made(), 0);
  a.SETTINGS.sfx = true; a.se("win"); assert.strictEqual(a.made(), a.SE.win.length);
  a.se("win"); assert.strictEqual(a.made(), a.SE.win.length, "同じ瞬間の重なりは1回にまとめる");
});

test("音楽は、録音中と、設定を切った時に消える", () => {
  const a = setup(); a.SETTINGS.bgm = true; a.playMusic("yui");
  assert.strictEqual(a.musicLevel(), 1);
  a.state.recording = true; assert.strictEqual(a.musicLevel(), 0);
  a.state.recording = false; a.SETTINGS.bgm = false; assert.strictEqual(a.musicLevel(), 0);
});

test("通話は推しごとの曲、結果は無音、ホームはホームの曲", () => {
  const a = setup();
  for (const m of a.MEMBERS) { a.state.member = m; a.showScreen("talk"); assert.ok(a.SONGS[a.music.song], m.name); assert.strictEqual(a.music.song, m.id); }
  a.showScreen("result"); assert.strictEqual(a.music.song, "");
  a.showScreen("home"); assert.strictEqual(a.music.song, "home");
});
