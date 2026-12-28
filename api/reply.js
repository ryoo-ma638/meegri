/* =====================================================================
 * Vercel サーバーレス関数（公開用）  POST /api/reply
 *  - 中身は lib/ai.js（手元の server.js と同じもの）
 *  - APIキーは Vercel の「Environment Variables」に GEMINI_API_KEY を設定する
 *  - 1日の回数は Upstash で数える（つなぐと KV_REST_API_URL と KV_REST_API_TOKEN が入る）。つながっていない間はAIを使わせない
 * ===================================================================== */
const answer = require("../lib/ai.js");

module.exports = async function (req, res) {
  let body = "";
  try { body = req.body; } catch (e) {}   // Vercel は、壊れたJSONを読もうとした所でエラーを投げる。空にして 400 で返す
  const who = String(req.headers["x-real-ip"] || "");   // 相手の回線。Vercel が上書きするので、利用者は偽れない
  const out = await answer(req.method, body, { who: who, mustCount: true });
  res.status(out.status).json(out.body);
};
