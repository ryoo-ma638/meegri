/* =====================================================================
 * 1日の回数を数える。サーバーの一時的なメモリは消えるので、Upstash Redis（外のデータ置き場）に数を残す
 *  - 1人分（回線ごと）と全員分の2つを数え、日本時間の0時に0へ戻る
 *  - 回線の番号（IPアドレス）はそのまま残さず、元に戻せない符号にして、2日で消す
 * ===================================================================== */
const crypto = require("crypto");

const LIMIT = {
  ai:    { person: 150, total: 1000 },   // AIを呼ぶ回数。1人分は「1日5回の通話×約30往復」
  owner: { person: 10,  total: 100 }     // オーナーコードを試せる回数
};
const KEEP_SEC = 2 * 24 * 60 * 60;

// 上限になった人を覚えておき、同じ日はUpstashへ聞きに行かない（断るだけの通信で無料枠を減らさない）
let full = { day: "", keys: new Set() };

// 1つ足して、足した後の数を返す
async function addOne(key, deps) {
  const r = await deps.fetch(deps.env.KV_REST_API_URL.replace(/\/+$/, "") + "/pipeline", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + deps.env.KV_REST_API_TOKEN },
    signal: AbortSignal.timeout(1500),
    body: JSON.stringify([["INCR", key], ["EXPIRE", key, KEEP_SEC]])
  });
  if (!r.ok) throw new Error("status " + r.status);
  const j = await r.json(), n = j && j[0] && j[0].result;
  if (!Number.isInteger(n)) throw new Error("no count");
  return n;
}

// 上限を超えたら "person"（1人分）か "total"（全員分）、まだなら "" を返す
module.exports = async function overLimit(kind, who, deps) {
  const day = new Date((deps.now || Date.now)() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const id = crypto.createHmac("sha256", deps.env.KV_REST_API_TOKEN).update(day + "/" + who).digest("hex").slice(0, 32);
  if (full.day !== day) full = { day: day, keys: new Set() };
  // 1人分を先に見る。上限を超えた人の分で、全員分を減らさないため
  for (const part of ["person", "total"]) {
    const key = ["meegri", kind, day, part === "person" ? id : "total"].join(":");
    if (full.keys.has(key)) return part;
    if (await addOne(key, deps) > LIMIT[kind][part]) { full.keys.add(key); return part; }
  }
  return "";
};
module.exports.LIMIT = LIMIT;
