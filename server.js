/* =====================================================================
 * meegri ローカルサーバー（依存ゼロ・Node 18+）
 *  - app/ を静的配信
 *  - POST /api/reply で Gemini を呼ぶ（中身は公開版と同じ lib/ai.js。APIキーは .env からサーバー側だけで使用）
 *  - ブラウザ（公開されるHTML）にはキーは一切渡さない
 *
 * 使い方:
 *   1) .env.example をコピーして .env を作り、GEMINI_API_KEY=自分のキー を書く
 *      （キーは https://aistudio.google.com/apikey で無料取得）
 *   2) node server.js
 *   3) ブラウザで http://localhost:8753 を開く
 * ===================================================================== */
const http = require("http");
const fs   = require("fs");
const path = require("path");
const url  = require("url");
const answer = require("./lib/ai.js");

const ROOT = path.join(__dirname, "app");
const PORT = process.env.PORT || 8753;

// --- .env を手動ロード（依存ゼロ）---
try {
  fs.readFileSync(path.join(__dirname, ".env"), "utf8").split("\n").forEach(function (line) {
    const m = line.match(/^\s*([A-Za-z0-9_.-]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  });
} catch (e) { /* .env が無くてもOK（台本モードで動く）*/ }

const KEY = process.env.GEMINI_API_KEY || "";   // 起動時の表示に使うだけ。AIを呼ぶのは lib/ai.js

const MIME = { ".html":"text/html; charset=utf-8", ".js":"text/javascript", ".css":"text/css",
  ".png":"image/png", ".jpg":"image/jpeg", ".mp3":"audio/mpeg", ".svg":"image/svg+xml", ".json":"application/json", ".ico":"image/x-icon" };

http.createServer(function (req, res) {
  // --- API ---
  if (req.method === "POST" && req.url === "/api/reply") {
    let data = "";
    req.on("data", function (c) { data += c; if (data.length > 12000) req.destroy(); });
    req.on("end", async function () {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      try {
        res.end(JSON.stringify(await answer(JSON.parse(data || "{}"))));
      } catch (e) { res.end(JSON.stringify({ error: "fail" })); }
    });
    return;
  }
  // --- 静的配信 ---
  let p = decodeURIComponent(url.parse(req.url).pathname);
  if (p === "/") p = "/index.html";
  const fp = path.normalize(path.join(ROOT, p));
  if (!fp.startsWith(ROOT)) { res.statusCode = 403; res.end("forbidden"); return; }
  fs.readFile(fp, function (err, buf) {
    if (err) { res.statusCode = 404; res.end("not found"); return; }
    res.setHeader("Content-Type", MIME[path.extname(fp)] || "application/octet-stream");
    res.end(buf);
  });
}).listen(PORT, function () {
  console.log("meegri → http://localhost:" + PORT + (KEY ? "   [Gemini: ON]" : "   [Gemini: OFF（.env に GEMINI_API_KEY を設定すると本物のAI会話に）]"));
});
