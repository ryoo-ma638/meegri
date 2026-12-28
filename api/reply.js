/* =====================================================================
 * Vercel サーバーレス関数（公開用）  POST /api/reply
 *  - 中身は lib/ai.js（手元の server.js と同じもの）
 *  - APIキーは Vercel の「Environment Variables」に GEMINI_API_KEY を設定する
 * ===================================================================== */
const answer = require("../lib/ai.js");

module.exports = async function (req, res) {
  let body = "";
  try { body = req.body; } catch (e) {}   // Vercel は、壊れたJSONを読もうとした所でエラーを投げる。空にして 400 で返す
  const out = await answer(req.method, body);
  res.status(out.status).json(out.body);
};
