/* =====================================================================
 * Vercel サーバーレス関数（公開用）  POST /api/reply
 *  - 中身は lib/ai.js（手元の server.js と同じもの）
 *  - APIキーは Vercel の「Environment Variables」に GEMINI_API_KEY を設定する
 * ===================================================================== */
const answer = require("../lib/ai.js");

module.exports = async function (req, res) {
  if (req.method !== "POST") { res.status(405).json({ error: "method" }); return; }
  try {
    let body = req.body;
    if (typeof body === "string") body = JSON.parse(body || "{}");
    res.status(200).json(await answer(body || {}));
  } catch (e) { res.status(200).json({ error: "fail" }); }
};
