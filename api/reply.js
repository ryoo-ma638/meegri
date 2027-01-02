/* =====================================================================
 * Vercel サーバーレス関数（公開用）  POST /api/reply
 *  - 中身は lib/ai.js（手元の server.js と同じもの）
 *  - APIキーは Vercel の「Environment Variables」に GEMINI_API_KEY を設定する
 *  - 1日の回数は Upstash で数える（つなぐと KV_REST_API_URL と KV_REST_API_TOKEN が入る）。つながっていない間はAIを使わせない
 * ===================================================================== */
const answer = require("../lib/ai.js");
const crypto = require("crypto");

// 同じ実行環境に連打が集中したら、外部の集計先まで届く前に断る。
// 最終的な回線別・全体の枠は全サーバーで共有する。
const salt = crypto.randomBytes(32);
const recent = new Map();
let period = -1;
function flooded(ip) {
  const current = Math.floor(Date.now()/10000);
  if (period !== current) { recent.clear(); period = current; }
  const id = crypto.createHmac("sha256",salt).update(ip).digest("hex").slice(0,32);
  if (!recent.has(id) && recent.size>=4096) return true;
  const n = (recent.get(id)||0)+1;
  recent.set(id,n);
  return n>24;
}

module.exports = async function (req, res) {
  let body = "";
  try { body = req.body; } catch (e) {}   // Vercel は、壊れたJSONを読もうとした所でエラーを投げる。空にして 400 で返す
  const who = String(req.headers["x-real-ip"] || "");   // 相手の回線。Vercel が上書きするので、利用者は偽れない
  res.setHeader?.("Cache-Control","private, no-store");
  if (flooded(who)) {
    res.setHeader?.("Retry-After","10");
    return res.status(429).json({error:"busy"});
  }
  const out = await answer(req.method, body, { who: who, mustCount: true });
  res.status(out.status).json(out.body);
};
