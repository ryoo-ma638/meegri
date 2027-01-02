// 一般向けのビルドと受付は同じ条件で判定する。プレビューは常に台本。
function reviewed(env) {
  return env.VERCEL_ENV==="production" && env.MEEGRI_AUDIENCE==="adult" &&
    env.MEEGRI_PROJECT_CHECKED==="1" && (!env.GEMINI_MODEL || env.GEMINI_MODEL==="gemini-3.5-flash-lite");
}
module.exports={reviewed};
