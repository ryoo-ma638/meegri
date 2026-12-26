// 言葉の途中で折り返さないための区切り
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-app.js");
const app = load(["phrases", "ph", "ENDINGS", "TITLES", "TUT", "LV_GET"]);
const cut = (s) => app.phrases(s).join("|");

test("言葉の途中では区切らない", () => {
  assert.equal(cut("今日はありがとう！"), "今日は|ありがとう！");
  assert.equal(cut("ひとつに決められない"), "ひとつに|決められない");
  assert.equal(cut("推し度をLv.3にする"), "推し度を|Lv.3にする");
  assert.equal(cut("ちゃんとお名前覚えたもん！"), "ちゃんとお名前|覚えたもん！");
});

test("句読点と閉じかっこは行の頭に来ず、開きかっこは行の終わりに残らない", () => {
  const texts = [].concat(app.ENDINGS.flatMap((e) => [e.desc, e.hint]), app.TITLES.map((x) => x.how), app.TUT.map((t) => t.b), app.LV_GET.filter(Boolean));
  for (const t of texts) {
    const p = app.phrases(t);
    assert.equal(p.join(""), t);
    p.forEach((x, i) => {
      if (i) assert.doesNotMatch(x, /^[、。！？…ー〜」』）・：]/, t);
      if (i < p.length - 1) assert.doesNotMatch(x, /[「『（]$/, t);
    });
  }
});

test("名前などに入った記号は、画面の作りとして読まれない", () => {
  assert.doesNotMatch(app.ph("<img src=x onerror=alert(1)>さん、こんにちは"), /<img/);
});

test("区切る機能が無い端末では、文をそのまま出す", () => {
  const old = load(["phrases"], { Intl: {} });
  assert.deepEqual([...old.phrases("今日はありがとう！")], ["今日はありがとう！"]);
});

test("狭いカードに入る長さに収める（長い文節は単語の境目で分ける）", () => {
  assert.equal(cut("ミーグリ初心者あるある。"), "ミーグリ初心者|あるある。");
  for (const e of app.ENDINGS) for (const x of [...app.phrases(e.desc), ...app.phrases(e.hint)]) assert.ok(x.length <= 11, x);
});
