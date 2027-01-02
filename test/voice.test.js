// 本物のマイクは使わず、聞き取り・送信確認・言い直し・時間切れの順番を検査する。
const test = require("node:test");
const assert = require("node:assert");
const loadApp = require("./load-app");

const NAMES = ["endTalk", "toggleMic", "checkIdle", "pauseTalk", "resumeTalk", "choosePerm", "needMedia", "media", "tts", "faceState", "withoutPlayback", "goBack", "topModal", "screen:()=>screenNow"];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)";
function open({ iphone = false, media, mic = true, delayed = false, delayVoice = false, idolFirst = true } = {}) {
  const made = [], spoken = [], order = [];
  function SR() { made.push(this); this.calls = []; }
  ["start", "stop", "abort"].forEach((k) => { SR.prototype[k] = function () { this.calls.push(k); order.push(k); if (k === "start" && !delayed) this.onstart(); }; });
  const synth = { speaking: false, getVoices: () => [], cancel() { order.push("cancel"); },
    pause() { order.push("pause"); }, resume() { order.push("resume"); },
    speak(u) { spoken.push(u); order.push(u.volume === 0 ? "無音" : "声"); if(!delayVoice) u.onstart?.(); } };
  const navigator = { userAgent: iphone ? IPHONE : "Mozilla/5.0 (Macintosh)" };
  if (media) navigator.mediaDevices = { getUserMedia: media };
  const app = loadApp.practice(NAMES, {
    navigator, speechSynthesis: synth, SpeechSynthesisUtterance: function (t) { this.text = t; },
    window: { addEventListener() {}, SpeechRecognition: SR, speechSynthesis: synth },
  }, { mic, lastName: "そら", idolFirst });
  app.auto = () => { app.el("goTalk").click(); app.el("autoSendToggle").click(); app.el("goQuick").click(); };
  app.media.asked = true;
  app.sr = () => made[made.length - 1];
  app.talkDone = () => { const u = spoken[spoken.length - 1]; u.onend(); };      // 推しが話し終わる
  app.label = () => app.el("micBtn").querySelector(".cl").textContent;
  return Object.assign(app, { made, spoken, order });
}
const heard = (text, isFinal) => ({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: !!isFinal })] });
const flush = () => new Promise((r) => setImmediate(r));

function speakAfterGreeting(a) {
  a.go(2000); a.talkDone(); a.go(400);
  assert.ok(a.state.recording);
  return a.sr();
}

const left = (a) => a.state.endAt - a.sandbox.performance.now();

test("無言の待機中と推しの声だけではマイクが反応せず、返答を止めない", () => {
  const a=open({idolFirst:false}); a.quick(1);
  const r=a.sr(), mic=a.el("micBtn");
  assert.equal(mic.classList.contains("on"),false,"待機中に波を出さない");
  a.go(4000); const count=a.order.length;
  r.onspeechstart(); a.go(240);
  assert.deepEqual(a.order.slice(count),[],"声の検出通知だけでは読み上げを一瞬も止めない");
  for(const text of ["あ","もしか","もしもしき","もしもしキコ"]) r.onresult(heard(text,false));
  r.onresult(heard("もしもし聞こえる",true));
  assert.deepEqual(a.order.slice(count),[],"判別できない仮の文字や推しの声でも止めない");
  assert.equal(mic.classList.contains("on"),false);
  assert.equal(a.el("talkInput").value,"");
  assert.equal(a.state.exchanges,0);
  r.onresult(heard("聞こえるよ",true));
  assert.ok(mic.classList.contains("on"));
  assert.equal(a.el("talkInput").value,"聞こえるよ");
  assert.equal(a.order.at(-1),"cancel");
});

test("台本の返答を待つ時間と音声の準備中は止まり、話し始めてから時間を使う", async()=>{
  const a=open({idolFirst:false,mic:false,delayVoice:true}); a.quick(1);
  a.go(2000); a.el("talkInput").value="今日は何してた？";
  a.el("talkInput").dispatchEvent({type:"input"}); a.el("sendBtn").click();
  assert.ok(a.state.busy); a.go(600); assert.equal(left(a),8000);
  a.go(1100); await flush();
  assert.ok(!a.state.busy && a.state.log.some(l=>l.who==="idol"));
  a.go(420); assert.equal(left(a),8000);
  a.spoken.at(-1).onstart(); a.go(1000); assert.equal(left(a),7000);
  a.talkDone(); a.go(400); assert.equal(left(a),6600);
});

test("開始通知のない読み上げでも時計は再開し、遅れて届いた通知で時間を戻さない", ()=>{
  const a=open({mic:false,delayVoice:true}); a.quick(1);
  a.go(700); const voice=a.spoken.at(-1);
  a.go(1800); assert.equal(left(a),10000);
  a.go(200); assert.equal(left(a),9800);
  voice.onstart(); a.go(200); assert.equal(left(a),9600);
});

test("読み上げがまだ再生待ちなら、開始の通知が遅くても残りを維持する", ()=>{
  const a=open({mic:false,delayVoice:true}); a.quick(1);
  a.sandbox.speechSynthesis.pending=true;
  a.go(3000); assert.equal(left(a),10000);
  a.sandbox.speechSynthesis.pending=false;
  a.spoken.at(-1).onstart(); a.go(300);
  assert.equal(left(a),9700);
});

test("残り1秒でAIがすぐ返しても、消音なら返事が出るまで時間を使わない", async()=>{
  const a=open({mic:false,idolFirst:false}); a.tts.muted=true;
  const calls=fakeClosing(a,async()=>({ok:true,json:async()=>({reply:"やっほー",emotion:"happy",aff:2,mood:1})}));
  a.quick(1); a.go(9000);
  a.el("talkInput").value="会いに来たよ";
  a.el("talkInput").dispatchEvent({type:"input"}); a.el("sendBtn").click();
  await flush(); assert.equal(calls.length,1); assert.ok(a.state.busy && !a.state.aiThinking);
  a.go(2000); assert.equal(left(a),1000);
  await flush(); assert.ok(!a.state.busy);
  a.go(980); assert.ok(a.state.running);
  a.go(20); assert.ok(a.state.timeUp);
});

function fakeClosing(a, reply=async()=>({ok:true,json:async()=>({ emotion:"shy" })})){
  a.SETTINGS.aiConsent=true;
  const calls=[];
  a.sandbox.fetch=async(url,opt)=>{
    calls.push({url,body:JSON.parse(opt.body),signal:opt.signal});
    return reply();
  };
  return calls;
}

test("以前からAI会話を使っている人にも最後の声の送り先を開始前に伝える", ()=>{
  const a=open();
  a.SETTINGS.aiConsent=true;
  a.el("goTalk").click();
  for(const mode of ["chooseQuick","chooseEvent"]){
    a.el(mode).click();
    assert.match(a.el("sendPolicy").textContent,/時間切れは確認中の声もAIへ自動送信/);
  }
  a.el("openRehearsal").click(); a.el("prepNext").click(); a.el("prepNext").click();
  assert.match(a.el("prepHint").innerHTML,/時間切れは確認中の声もAIへ自動送信/);
  const script=open(); script.el("goTalk").click();
  assert.doesNotMatch(script.el("sendPolicy").textContent,/AIへ/);
});

test("時間切れはマイクを切り、直前の声だけをAIへ。返すのは表情だけで通話を延ばさない", async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const a=open({idolFirst:false}), calls=fakeClosing(a);
    if(mode==="quick") a.quick(1);
    else{
      a.el(".mode-opener").click(); a.choose(1);
      if(mode==="queue") a.el("goQueue").click();
      else{ a.el("openRehearsal").click(); for(let i=0;i<3;i++) a.el("prepNext").click(); }
      a.waitForCall();
    }
    const r=a.sr(), late=r.onresult;
    r.onspeechstart(); r.onresult(heard("衣装が"));
    a.go(1100); r.onresult(heard("衣装がすごく"));
    a.go(1500); assert.equal(calls.length,0);
    r.onresult(heard("衣装がすごく似合ってて"));
    a.state.endAt=a.sandbox.performance.now()+100;
    a.go(100);
    assert.ok(!a.state.running && !a.state.recording && r.calls.includes("abort"));
    assert.equal(a.state.lastVoice,"listening");
    assert.equal(a.faceState.hand,""); assert.equal(a.faceState.mouth,0);
    assert.ok(a.el("screen-talk").classList.contains("listening-end"));
    late(heard("締め切り後につけた言葉",true)); a.endTalk();
    assert.equal(calls.length,1); assert.equal(calls[0].url,"/api/reply");
    const {ticket,...closing}=calls[0].body;
    assert.equal(ticket.count,1); assert.match(ticket.wallet,/^[0-9a-f]{32}$/);
    assert.deepEqual(closing,{mode:"closing",member:a.state.member.id,user:"衣装がすごく似合ってて",pass:""});
    assert.deepEqual([...a.state.userTexts], ["衣装がすごく似合ってて"]);
    assert.equal(a.state.log.length,1); assert.equal(a.state.log[0].who,"me");
    await flush();
    assert.equal(a.faceState.emotion,"shy");
    assert.equal(a.spoken.length,0);
    a.go(3100); assert.equal(a.screen(),"result");
    assert.match(a.el("repoLog").innerHTML,/衣装/);
    if(mode==="rehearsal") assert.match(a.el("rehearsalRecap").innerHTML,/聞き取れた/);
    assert.equal(calls.length,1);
  }
});

test("確認中に直した最後の挨拶を送り、表情が遅れても笑顔で手を振って時間内に閉じる", async()=>{
  const a=open({iphone:true,idolFirst:false});
  let resolve;
  const calls=fakeClosing(a,()=>new Promise(ok=>{resolve=ok;}));
  a.quick(1); a.talkDone();
  a.sr().onresult(heard("きょうは蟻が",true)); a.sr().onend();
  a.el("talkInput").value="今日はありがとう！"; a.el("talkInput").dispatchEvent({type:"input"});
  a.go(10000); assert.equal(calls.length,1);
  assert.equal(calls[0].body.user,"今日はありがとう！");
  assert.equal(a.state.lastVoice,"bye"); assert.equal(a.faceState.hand,"wave");
  assert.equal(a.faceState.emotion,"happy"); assert.equal(a.spoken.length,1);
  a.go(3100); assert.equal(a.screen(),"result"); assert.ok(calls[0].signal.aborted);
  a.quick(1); const face=a.faceState.emotion;
  resolve({ok:true,json:async()=>({emotion:"sad"})}); await flush();
  assert.equal(a.faceState.emotion,face); assert.equal(a.state.lastVoice,null);
  assert.equal(a.state.exchanges,0);
});

test("台本、文字の下書き、言い直した古い声、声のない終了、手動の終了、退出はAIへ送らない", async()=>{
  for(const step of ["台本","文字","言い直し","空","手動","退出","消去"]){
    const a=open({iphone:true,idolFirst:false,mic:step!=="文字"}), calls=fakeClosing(a);
    if(step==="台本") a.SETTINGS.aiConsent=false;
    a.quick(1);
    if(step==="文字"){
      a.el("talkInput").value="書きかけ"; a.el("talkInput").dispatchEvent({type:"input"});
    }else{
      a.talkDone(); const r=a.sr();
      if(step==="空") r.onspeechstart();
      else{
        r.onresult(heard("またね",true)); r.onend();
        if(step==="言い直し"){ a.el("sayAgain").click(); a.talkDone(); }
        if(step==="消去"){ a.el("talkInput").value=""; a.el("talkInput").dispatchEvent({type:"input"}); }
        if(step==="手動") a.el("byeBtn").click();
        if(step==="退出"){ a.el("leaveBtn").click(); a.el("leaveBtn").click(); }
      }
    }
    a.state.endAt=a.sandbox.performance.now()+100; a.go(160); await flush();
    assert.equal(calls.length,0,step);
    if(step==="台本"){ assert.equal(a.faceState.hand,"wave"); assert.equal(a.state.sentAtZero,true); }
    else assert.equal(a.state.sentAtZero,false,step);
  }
});

test("読み上げだけなら時間切れにもAIへ送らない。重なった返事なら本人の分だけ送る", async()=>{
  for(const reply of ["","聞こえるよ"]){
    const a=open(), calls=fakeClosing(a);
    a.quick(1); a.go(1800);
    const line=a.spoken.at(-1).text;
    a.sr().onresult(heard(line+reply));
    a.state.endAt=a.sandbox.performance.now()+100; a.go(160); await flush();
    assert.equal(calls.length,reply?1:0);
    if(reply) assert.equal(calls[0].body.user,reply);
  }
});

test("認識が取り消した仮の言葉は通常も時間切れも送らず、先に確定した分は残す", async()=>{
  for(const step of ["空の一覧","空の文字","確定待ち","前半あり"]){
    const a=open({idolFirst:false}), calls=fakeClosing(a);
    a.auto();
    const r=a.sr();
    if(step==="前半あり"){ r.onresult(heard("今日は",true)); r.onend(); }
    r.onresult(heard("仮の言葉",false));
    if(step==="確定待ち") a.toggleMic();
    r.onresult(step==="空の文字"?heard(" ",false):{results:[]});
    assert.equal(a.el("talkInput").value,step==="前半あり"?"今日は":"",step);
    if(step==="確定待ち") r.onend();
    a.state.endAt=a.sandbox.performance.now()+120; a.go(160); await flush();
    assert.deepEqual(calls.map(c=>c.body.user),step==="前半あり"?["今日は"]:[],step);
  }
});

test("通常送信を終えた言葉は、時間切れで二重に送らない", async()=>{
  const a=open({iphone:true,idolFirst:false});
  const calls=fakeClosing(a,async()=>({ok:true,json:async()=>({reply:"うれしい！", emotion:"happy", aff:3,mood:1})}));
  a.quick(1); a.talkDone();
  a.sr().onresult(heard("今日はありがとう",true)); a.sr().onend();
  a.el("sendBtn").click(); await flush();
  a.go(1800); await flush(); assert.ok(!a.state.busy);
  a.state.endAt=a.sandbox.performance.now()+100; a.go(140); await flush();
  assert.ok(a.state.timeUp);
  assert.equal(calls.length,1); assert.equal(calls[0].body.mode,undefined);
  assert.equal(calls[0].body.user,"今日はありがとう");
  assert.equal(a.state.sentAtZero,false);
  assert.equal(a.state.exchanges,1);
});

test("AIが応答できなくても、声を保存し直したり通話を延ばしたりしない", async()=>{
  for(const status of [429,502]){
    const a=open({idolFirst:false});
    const calls=fakeClosing(a,async()=>({ok:false,status}));
    a.quick(1); a.sr().onresult(heard("じゃあね",false));
    a.state.endAt=a.sandbox.performance.now()+100; a.go(100); await flush();
    assert.equal(a.faceState.hand,"wave");
    assert.equal(a.faceState.emotion,"happy");
    assert.equal(a.spoken.length,0);
    a.go(3200); assert.equal(a.screen(),"result");
    assert.equal(a.state.log.length,1); assert.equal(calls.length,1);
  }
});

test("推しの残響が遅く届いた後と、本人が同じ言葉を改めて話した時を区別する", ()=>{
  for(const repeat of [false,true]){
    const a=open({idolFirst:false}); a.quick(); a.go(4000);
    const line=a.spoken.at(-1).text;
    a.talkDone(); a.go(830);
    if(repeat) a.sr().onspeechstart();
    a.sr().onresult(heard(line,true));
    assert.equal(a.el("talkInput").value,repeat?line:"");
  }
});

test("声かけの途中の聞こえるよを最初のマイクのまま拾う。遅れた読み上げ終了で消さない", () => {
  for (const iphone of [true, false]) {
    const a = open({ iphone, idolFirst: false });
    a.auto(); if (iphone) a.talkDone();
    const r = a.sr();
    a.go(4000);
    const end = a.spoken.at(-1).onend;
    const count=a.order.length;
    r.onspeechstart(); assert.equal(a.order.length,count);
    a.go(120);
    r.onresult(heard("聞こえる")); // 途中までは推しと同じ
    assert.equal(a.order.length,count,"同じ言葉の間は再生を中断しない");
    assert.equal(a.el("talkInput").value, "");
    r.onresult(heard("聞こえるよ", true));
    assert.equal(a.order.at(-1), "cancel");
    assert.equal(a.sr(), r);
    assert.equal(a.el("talkInput").value, "聞こえるよ");
    const remaining = left(a);
    end(); a.go(500);
    assert.equal(left(a), remaining - 500);
    assert.equal(a.sr(), r);
    if (!iphone) a.toggleMic();
    r.onend();
    assert.ok(a.state.reviewing && !a.state.exchanges);
    a.el("sendBtn").click();
    assert.deepEqual([...a.state.userTexts], ["聞こえるよ"]);
  }
});

test("声が重なった結果から推しの部分を除き、別の言葉は表記を変えずに残す", () => {
  const a = open();
  const line = "もしもーし、聞こえる？";
  for (const text of ["もしもし", "モシモシ、キコエル", "もしもーし 聴こえる", "聞こえる？", "もしもし、聞こえた？", line+line]) {
    assert.equal(a.withoutPlayback(text, line), "", text);
  }
  for (const text of ["聞こえるよ", "もしもし、聞こえるよ", "もしもし、聞こえる？聞こえるよ"]) {
    assert.equal(a.withoutPlayback(text, line), "聞こえるよ", text);
  }
  assert.equal(a.withoutPlayback("今日も来たよ！もしもし、聞こえる？", line), "今日も来たよ");
  assert.equal(a.withoutPlayback("えっ！うれしい！ライブが楽しみ", "えっ、うれしい！"), "ライブが楽しみ");
  assert.equal(a.withoutPlayback("うん！", line), "うん！");
  assert.equal(a.withoutPlayback("もしもし、小春だよ", "もしもーし、こはるだよ！"), "");
  assert.equal(a.withoutPlayback("会えて嬉しい", "会えてうれしいよ！",true), "");
  assert.equal(a.withoutPlayback("頑張るね。私も楽しみ", "がんばるね！"), "私も楽しみ");
});

test("自動送信でも読み上げだけでは時計を進めず、表情も往復数も変えない", () => {
  const a = open({ idolFirst: false });
  a.auto(); a.go(4000);
  const r = a.sr(), remain = left(a);
  r.onspeechstart(); a.go(40);
  r.onresult(heard("もしもしきこえる", true)); a.go(700);
  assert.ok(!a.state.heard && !a.state.inSpeech && !a.state.reviewing);
  assert.equal(a.state.exchanges, 0);
  assert.equal(a.el("talkInput").value, "");
  assert.equal(left(a), remain);
  a.talkDone(); a.go(160);
  r.onresult(heard("もしもし聞こえる", true)); r.onend(); a.go(200);
  assert.ok(a.state.recording && a.sr() !== r);
  assert.equal(left(a), remain);
});

test("通常の返事でも、発話の開始通知なしで届いた仮の言葉で推しが止まり、最後まで同じ声を聞く", async () => {
  for (const mode of ["quick", "queue", "rehearsal"]) {
    const a = open({ iphone: true, idolFirst: false });
    if (mode === "quick") a.quick(4);
    else {
      a.el(".mode-opener").click(); a.choose(4);
      if (mode === "queue") a.el("goQueue").click();
      else {
        a.el("openRehearsal").click();
        for (let i=0; i<3; i++) a.el("prepNext").click();
      }
      a.waitForCall();
    }
    a.talkDone();
    a.sr().onresult(heard("今日は会えてうれしい", true)); a.sr().onend();
    a.el("sendBtn").click(); a.go(4000); await flush();
    const r=a.sr(), u=a.spoken.at(-1);
    assert.ok(a.state.recording && !a.state.busy);
    const before=a.order.length;
    r.onspeechstart(); a.go(500);
    assert.equal(a.order.length,before,"言葉のない通知だけでは止めない");
    r.onresult(heard(u.text, true)); assert.equal(a.el("talkInput").value, "");
    r.onresult(heard("ライブの衣装")); assert.equal(a.order.at(-1), "cancel");
    u.onend(); a.go(600); a.checkIdle();
    assert.equal(r, a.sr());
    r.onresult(heard("ライブの衣装が好き", true)); r.onend();
    assert.ok(a.state.reviewing);
    a.el("sendBtn").click();
    assert.deepEqual([...a.state.userTexts], ["今日は会えてうれしい", "ライブの衣装が好き"]);
  }
});

test("読み上げ中に認識が切れた端末でも、マイクを押してすぐ話せる", () => {
  for (const mode of ["end","audio-capture","network","tap"]) {
    const a = open({ iphone:true, idolFirst:false });
    a.quick(2); a.talkDone(); a.go(4000);
    const old = a.sr(), late=old.onresult, finish=a.spoken.at(-1).onend;
    if (mode==="end") old.onend();
    if (mode==="audio-capture" || mode==="network") old.onerror({error:mode});
    a.el("micBtn").click();
    assert.ok(a.state.recording && a.sr()!==old);
    late(heard("古い声",true)); finish(); a.go(500);
    assert.equal(a.el("talkInput").value,"");
    a.sr().onresult(heard("うん、聞こえるよ",true)); a.sr().onend();
    assert.ok(a.state.reviewing);
    assert.equal(a.el("talkInput").value,"うん、聞こえるよ");
  }
});

test("音声が重なったまま中断や退出をしても、前の認識や再生を再開しない", () => {
  for(const action of ["中断","退出","文字"]) {
    const a = open({idolFirst:false}); a.quick(); a.go(4000);
    const old=a.sr(), late=old.onresult, end=a.spoken.at(-1).onend;
    old.onspeechstart();
    if(action==="中断") a.pauseTalk();
    if(action==="退出"){ a.el("leaveBtn").click(); a.el("leaveBtn").click(); }
    if(action==="文字") a.el("kbBtn").click();
    const count=a.order.length;
    late(heard("今のは違う")); end(); a.go(5000);
    assert.equal(a.order.length, count, action);
    assert.ok(!a.state.recording && !a.state.reviewing && !a.state.exchanges);
  }
});

test("iPhoneで自分から話すとき、無音の準備・許可・最初の声待ちを持ち時間に含めない", () => {
  const a = open({ iphone: true, delayed: true, idolFirst: false });
  a.quick(1);
  assert.ok(a.state.priming && !a.state.busy);
  a.go(2200); a.checkIdle();
  assert.equal(left(a), 10000);
  a.talkDone(); a.go(5300); a.checkIdle();
  assert.equal(left(a), 10000);
  a.sr().onstart(); a.go(3900);
  assert.ok(a.state.awaitFirstSound);
  assert.equal(left(a), 10000);
  a.sr().onspeechstart(); a.go(600);
  assert.equal(left(a), 9400);
  a.sr().onresult(heard("こんにちは", true)); a.sr().onend();
  a.go(600); assert.equal(left(a), 8800);
  a.el("sayAgain").click(); a.go(2000);
  assert.equal(left(a), 8800, "準備中は止め、使った秒数は返さない");
  a.talkDone(); a.sr().onstart(); a.go(600);
  assert.equal(left(a), 8200);
  assert.equal(a.state.exchanges, 0);
});

test("4秒無音ならひと言だけ声をかけて聞き直す。2度目は再試行か文字を選ぶ", () => {
  for (const text of [true, false]) {
    const a = open({ idolFirst: false });
    a.quick(1);
    const first = a.sr(), help = a.el("voiceHelp");
    a.go(4000); a.checkIdle();
    assert.deepEqual(first.calls, ["start"], "最初の声待ちから同じ聞き取りを続ける");
    assert.ok(help.hidden);
    assert.match(a.spoken.at(-1).text, /聞こえる/);
    assert.equal(a.state.log.length, 1);
    assert.equal(a.state.exchanges, 0);
    a.go(1200); assert.ok(a.state.recording && a.sr() === first);
    assert.equal(a.label(), "止めて話す");
    a.talkDone(); a.go(300);
    assert.ok(a.state.recording && a.sr() === first);
    a.go(4000);
    assert.equal(a.state.log.length, 1);
    assert.ok(!help.hidden);
    assert.match(help.querySelector("strong").textContent, /声を確認/);
    a.go(15000); a.checkIdle();
    assert.equal(left(a), 10000); assert.equal(a.state.silenceFills, 0);
    if (text) {
      help.querySelector(".useText").click(); a.go(1000);
      assert.equal(left(a), 9000);
      assert.ok(!a.state.recording);
    } else {
      help.querySelector(".retryVoice").click(); a.go(1800);
      assert.equal(left(a), 10000);
      a.sr().onresult(heard("届いた")); a.go(400);
      assert.equal(left(a), 9600);
    }
  }
});

test("本番の流れで最初の声を拾えなければ、声かけ中も聞く。自動送信でも推しの声は送らない", async () => {
  const a = open({ idolFirst: false, iphone: true });
  a.el(".mode-opener").click(); a.choose(1); a.el("autoSendToggle").click();
  a.el("goQueue").click(); a.waitForCall(); a.talkDone();
  const first = a.sr(), late = first.onresult;
  a.go(1800); first.onspeechstart(); first.onend();
  assert.equal(a.state.log.length, 1);
  assert.equal(a.state.log[0].who, "idol");
  assert.ok(a.state.recording && a.sr() !== first);
  late(heard("もしもし", true)); a.go(1800);
  assert.equal(a.state.exchanges, 0);
  a.talkDone(); a.go(300); assert.ok(a.state.recording);
  assert.equal(left(a), 10000);
  a.sr().onresult(heard("聞こえるよ", true)); a.sr().onend();
  assert.deepEqual([...a.state.userTexts], ["聞こえるよ"]);
  a.go(2000); await flush();
  assert.match(a.state.log.at(-1).text, /よかった/);
});

test("リハーサルの最初の声が届かないときは推しが話さず、再試行を待つ", () => {
  const a = open({ idolFirst: false });
  a.el(".mode-opener").click(); a.choose(1); a.el("openRehearsal").click();
  for (let i = 0; i < 3; i++) a.el("prepNext").click();
  a.waitForCall(); a.go(8000); a.checkIdle();
  assert.equal(a.state.log.length, 0);
  assert.ok(!a.el("voiceHelp").hidden);
  assert.equal(left(a), 10000);
  a.el("voiceHelp").querySelector(".retryVoice").click();
  a.sr().onresult(heard("こんにちは"));
  assert.equal(a.el("talkInput").value, "こんにちは");
});

test("声かけ中に文字に切り替えたら、読み上げの終了が遅れても聞き取りを始めない", () => {
  const a = open({ idolFirst: false });
  a.quick(1); a.go(4100); assert.ok(a.state.recording);
  const finish = a.spoken.at(-1).onend;
  a.el("kbBtn").click(); finish(); a.go(1000);
  assert.equal(left(a), 9000);
  assert.equal(a.made.length, 1);
  assert.ok(a.sr().calls.includes("abort"));
  assert.ok(!a.state.recording);
});

test("文字の声かけ中も入力でき、推しの短い読み上げを持ち時間から引かない", () => {
  const a = open({ mic: false, idolFirst: false });
  a.quick(1); a.go(3000);
  assert.equal(a.spoken.length, 1);
  a.go(1500); assert.equal(left(a), 7000);
  a.el("talkInput").value = "やっほー";
  a.el("talkInput").dispatchEvent({ type: "input" });
  a.el("sendBtn").click(); assert.equal(a.state.exchanges, 1);
  a.go(500); assert.equal(left(a), 7000,"送った後の待ち時間も減らない");
});

test("準備中のマイクをもう一度押すと取り消し。遅れて準備が終わっても再開しない", () => {
  const a = open({ iphone: true, idolFirst: false });
  a.quick(1); a.go(1000); a.toggleMic();
  a.talkDone(); a.go(3000); a.talkDone(); a.go(1000);
  assert.equal(a.made.length, 0);
  assert.equal(left(a), 6000);
  assert.ok(!a.state.priming && !a.state.voice);
  a.toggleMic(); a.toggleMic();
  a.toggleMic(); a.go(1200);
  assert.equal(left(a), 6000);
  a.el("kbBtn").click(); a.go(1000);
  assert.equal(left(a), 5000);
  assert.ok(!a.state.recording && !a.state.priming);
});

test("相手の音が聞こえないとき、声を試してから下書きと残り時間を保って再開できる", () => {
  const a = open({ idolFirst: false });
  a.quick(1); a.sr().onresult(heard("ひと言")); a.go(800);
  a.el("moreBtn").click(); a.el("soundTrouble").click();
  assert.ok(a.state.paused && !a.state.recording && !a.el("soundCheck").hidden);
  a.el("trySound").click(); a.go(30000); a.el("pauseGo").click();
  assert.equal(left(a), 9200);
  assert.ok(a.state.reviewing && !a.state.exchanges);
  assert.equal(a.el("talkInput").value, "ひと言");
});

test("リハーサルの聞き取り確定で時刻を巻き戻さず、通話中に音が途切れたら再試行できる", () => {
  const a = open({ iphone: true });
  a.el(".mode-opener").click(); a.choose(1); a.el("openRehearsal").click();
  for (let i = 0; i < 3; i++) a.el("prepNext").click();
  a.waitForCall(); a.talkDone(); a.go(1000);
  assert.equal(left(a), 10000);
  a.sr().onresult(heard("こんにちは", true));
  a.go(4100); assert.equal(left(a), 5900);
  a.sr().onend(); a.el("sayAgain").click(); a.talkDone();
  a.go(200); a.sr().onerror({ error: "no-speech" }); a.go(3000);
  assert.equal(left(a), 5700);
  assert.ok(!a.el("voiceHelp").hidden && !a.state.recording);
});

test("初期設定では両方の練習で送信前に確認し、言い直して直した文だけを送る", () => {
  for (const quick of [true, false]) {
    const a = open({ iphone: true });
    a.el("goTalk").click();
    assert.strictEqual(a.el("autoSendToggle").getAttribute("aria-checked"), "false");
    if (!quick) a.el("chooseEvent").click();
    a.el(quick ? "goQuick" : "goQueue").click(); a.waitForCall();
    const first = speakAfterGreeting(a);
    first.onresult(heard("今日は合えて", true));
    assert.strictEqual(a.label(), "聞き取りを終える");
    first.onend(); a.go(1000);
    assert.ok(a.state.reviewing && !a.el("voiceCheck").hidden && !a.state.recording);
    assert.strictEqual(a.state.exchanges, 0);
    a.el("sayAgain").click();
    assert.strictEqual(a.el("talkInput").value, "");
    a.talkDone(); const second = a.sr();
    assert.notStrictEqual(second, first);
    second.onresult(heard("今日は会えた", true)); second.onend();
    const input = a.el("talkInput"); input.value = "会えてうれしい！";
    input.dispatchEvent({ type: "input" }); a.el("sendBtn").click();
    assert.deepStrictEqual([...a.state.userTexts], ["会えてうれしい！"]);
    assert.ok(!a.state.reviewing && a.el("voiceCheck").hidden);
  }
});

test("時間切れは確認中・確定待ちの最後の声を一度だけ届ける。言い直しで破棄した声は除く", () => {
  for (const step of ["確認", "言い直し", "確定待ち", "自動送信の確定待ち"]) {
    const a = open({ iphone: true });
    a.el("goTalk").click(); a.choose(1);
    if (step.startsWith("自動")) a.el("autoSendToggle").click();
    a.el("goQuick").click();
    const r = speakAfterGreeting(a);
    a.go(left(a)-300); r.onresult(heard("また会いに来るね", true));
    if (step.endsWith("確定待ち")) a.el("micBtn").click();
    else {
      r.onend(); assert.ok(a.state.reviewing);
      if (step === "言い直し") {
        a.el("sayAgain").click();
        a.go(600); assert.ok(a.state.running, "準備中に時間切れにしない");
        a.talkDone();
      }
    }
    const lateResult = r.onresult, lateEnd = r.onend;
    a.go(300); assert.ok(a.state.timeUp && !a.state.running, step);
    const retry = step === "言い直し";
    assert.ok(!a.state.reviewing && !a.state.recording);
    assert.deepEqual([...a.state.userTexts], retry ? [] : ["また会いに来るね"]);
    assert.equal(a.state.exchanges, retry ? 0 : 1);
    a.go(3100); assert.strictEqual(a.screen(), retry ? "home" : "result");
    a.quick(1); a.go(2000);
    lateResult?.(heard("前の通話の続き", true)); lateEnd?.();
    assert.strictEqual(a.el("talkInput").value, "");
    assert.ok(!a.state.exchanges && !a.state.reviewing);
  }
});

test("本番で許可を待つ間は時間と無言判定が止まり、長引いたら文字で続けられる", () => {
  const a = open({ iphone: true, delayed: true });
  a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click(); a.waitForCall();
  const r = speakAfterGreeting(a);
  const left = () => a.state.endAt - a.sandbox.performance.now();
  const before = left();
  a.go(10000); a.checkIdle();
  assert.ok(a.state.recording && !a.state.silenceFills);
  a.go(12000); a.checkIdle();
  const help = a.el("voiceHelp");
  assert.ok(!help.hidden && r.calls.includes("abort"));
  assert.strictEqual(left(), before); assert.strictEqual(a.state.silenceFills, 0);
  help.querySelector(".useText").click();
  assert.ok(help.hidden && a.el("screen-talk").classList.contains("kb"));
  a.el("talkInput").value = "こんにちは"; a.el("talkInput").dispatchEvent({ type: "input" });
  a.el("sendBtn").click(); a.go(1000);
  assert.strictEqual(left(), before); assert.strictEqual(a.state.exchanges, 1);
});

test("通話前に許可を取り直せなかったら、案内のあと再試行できる", async () => {
  const a = open({ media: async () => { throw Object.assign(new Error(), { name: "NotAllowedError" }); } });
  a.media.asked = false; a.quick(1); await flush();
  const help = a.el("voiceHelp");
  a.go(11000); assert.ok(!help.hidden && a.state.running && !a.state.recording);
  assert.strictEqual(a.el("quickRemaining").textContent, "1枚　残り10秒");
  help.querySelector(".retryVoice").click();
  assert.ok(help.hidden && a.state.recording && !a.media.noMic);
  a.sr().onerror({ error: "not-allowed" });
  assert.ok(!help.hidden && !a.state.recording);
  help.querySelector(".retryVoice").click(); assert.ok(a.state.recording);
});

test("音声認識を拒否されたら再試行。途中まで聞けた場合は下書きを確認できる", () => {
  const a = open({ iphone: true }); a.quick();
  const r = speakAfterGreeting(a), help = a.el("voiceHelp");
  r.onerror({ error: "service-not-allowed" });
  assert.ok(!help.hidden); assert.match(help.querySelector("strong").textContent, /音声認識/);
  help.querySelector(".retryVoice").click(); a.talkDone();
  a.sr().onresult(heard("聞きかけ")); a.sr().onerror({ error: "not-allowed" });
  assert.strictEqual(help.querySelector(".retryVoice").textContent, "下書きを確認");
  help.querySelector(".retryVoice").click();
  assert.ok(a.state.reviewing && !a.state.exchanges);
  assert.strictEqual(a.el("talkInput").value, "聞きかけ");
});

test("自動送信がオンでも、音声認識が通信エラーで途切れたら下書きを残して確認する", () => {
  for (const pending of [false, true]) {
    const a = open(); a.auto(); const r = speakAfterGreeting(a);
    r.onresult(heard("今日は"));
    if (pending) a.el("micBtn").click();
    r.onerror({ error: "network" }); a.go(3000);
    assert.ok(a.state.reviewing && !a.state.recording && !a.state.exchanges);
    assert.strictEqual(a.el("talkInput").value, "今日は");
    a.el("sayAgain").click(); assert.ok(a.state.recording && a.sr() !== r);
  }
});

test("途中の声をキーボードや許可エラーから文字に切り替えても、時間切れの注意と取り消しが残る",()=>{
  for(const via of ["キーボード","許可エラー","パソコンの許可エラー"]){
    for(const action of ["そのまま","打ち直す","取り消す"]){
      const a=open({iphone:true}); a.quick(1);
      if(via.startsWith("パソコン")) a.sandbox.window.matchMedia=()=>({matches:true});
      const r=speakAfterGreeting(a), late=r.onresult;
      r.onresult(heard("あのね"));
      if(via==="キーボード") a.el("kbBtn").click();
      else{
        r.onerror({error:"service-not-allowed"});
        a.el("voiceHelp").querySelector(".useText").click();
      }
      late(heard("後から来た言葉",true));
      const input=a.el("talkInput");
      assert.equal(input.value,"あのね");
      assert.ok(!a.state.recording && a.state.reviewing && !a.el("voiceCheck").hidden);
      assert.match(a.el("voiceCheck").querySelector("label").textContent,/時間切れ.*送信/);
      if(action==="取り消す") a.el("discardVoice").click();
      if(action==="打ち直す"){
        input.value="文字で書き直したよ"; input.dispatchEvent({type:"input"});
      }
      if(action!=="そのまま") assert.ok(!a.state.voiceDraft && !a.state.reviewing);
      a.go(left(a)+100);
      assert.deepEqual([...a.state.userTexts],action==="そのまま"?["あのね"]:[],via+action);
    }
  }
});

test("文字に切り替えて聞き取り候補を選んだ後、書き足した文字は時間切れで送らない",()=>{
  for(const edit of [true,false]){
    const a=open({iphone:true}); a.quick(1);
    const r=speakAfterGreeting(a);
    r.onresult(heard("めっちゃエーブイ！")); a.el("kbBtn").click();
    assert.equal(a.el("voiceCorrection").hidden,false);
    a.el("voiceCorrection").click();
    const input=a.el("talkInput");
    assert.equal(input.value,"めっちゃえぐい！");
    assert.equal(a.el("voiceCorrection").hidden,true);
    if(edit){ input.value+="まだ書きかけ"; input.dispatchEvent({type:"input"}); }
    a.go(left(a)+100);
    assert.deepEqual([...a.state.userTexts],edit?[]:["めっちゃえぐい！"]);
  }
});

test("文字を入力したままマイクに戻っても入力欄を隠さない", () => {
  const a = open(); a.quick(); speakAfterGreeting(a);
  const input = a.el("talkInput"); a.el("kbBtn").click();
  input.value = "書きかけ"; input.dispatchEvent({ type: "input" });
  a.el("toMic").click(); a.go(400);
  assert.ok(a.el("screen-talk").classList.contains("kb") && !a.state.recording);
  assert.strictEqual(input.value, "書きかけ");
  input.value = ""; input.dispatchEvent({ type: "input" }); a.el("toMic").click(); a.go(400);
  assert.ok(!a.el("screen-talk").classList.contains("kb") && a.state.recording);
});

test("自動送信をオンにした場合だけ話し終わると送り、返事のあとにまた聞く", async () => {
  const a = open(); a.auto(); a.go(2000);
  assert.strictEqual(a.made.length, 1, "推しが話している間も聞く");
  a.talkDone(); a.go(400);
  assert.ok(a.state.recording); assert.deepStrictEqual(a.sr().calls, ["start"]);
  a.sr().onresult(heard("今日はね")); a.go(2000); assert.strictEqual(a.state.userTexts.length, 0, "2秒の間では切らない");
  a.sr().onresult(heard("今日はね、雨だったよ", true)); a.go(2600);
  const first = a.sr(); first.onend();
  assert.deepStrictEqual([...a.state.userTexts], ["今日はね、雨だったよ"]);
  a.go(3000); await flush(); a.go(3000); await flush(); a.go(500);
  a.talkDone(); a.go(400);
  assert.ok(a.state.recording && a.sr() !== first, "次の回を自動で聞き始める");
});

test("途中で切れても、前半の言葉を残して続きを聞く", () => {
  const a = open(); a.quick(); a.go(2000); a.talkDone(); a.go(400);
  const r = a.sr(); r.onresult(heard("昨日", true)); r.onend();
  assert.deepStrictEqual(r.calls, ["start", "start"]);
  r.onresult(heard("映画を見た", true)); assert.strictEqual(a.el("talkInput").value, "昨日映画を見た");
});

test("タップで聞き取りを確定し、初期設定では送るまで待つ。何も話していなければやめる", () => {
  const a = open({ mic: false }); a.quick(); a.go(2000); a.talkDone(); a.go(1000);
  assert.ok(!a.state.recording, "声を使わない人には、勝手に聞き始めない");
  a.toggleMic(); assert.ok(a.state.recording && a.state.voice);
  a.sr().onresult(heard("やっほー", true)); a.toggleMic(); a.sr().onend();
  assert.ok(a.state.reviewing && !a.state.exchanges); a.el("sendBtn").click();
  assert.deepStrictEqual([...a.state.userTexts], ["やっほー"]);
  const b = open({ mic: false }); b.quick(); b.go(2000); b.toggleMic(); b.toggleMic();
  assert.ok(!b.state.recording && !b.state.voice);
});

test("推しの返事を待つ間に押しても無視せず、返事のあとに聞き始める", () => {
  const a = open({ mic: false }); a.quick();
  assert.ok(a.state.busy); a.toggleMic(); assert.ok(a.state.voice && !a.state.recording);
  a.go(2000); a.talkDone(); a.go(400); assert.ok(a.state.recording);
});

test("聞いて待つだけの間は黙っている扱いで、推しが声をかける時はマイクを止める", () => {
  const a = open(); a.quick(4); a.go(2000); a.talkDone(); a.go(400); const r = a.sr();
  a.go(21000); a.checkIdle();
  assert.ok(!a.state.recording && a.state.busy); assert.ok(r.calls.includes("abort"));
});

test("未入力で別のアプリに移ると聞くのをやめ、戻ると聞き直す。終わると聞かない", () => {
  const a = open(); a.quick(); a.go(2000); a.talkDone(); a.go(400);
  a.pauseTalk(); assert.ok(!a.state.recording); a.go(5000); a.resumeTalk(); a.go(400); assert.ok(a.state.recording);
  a.endTalk(); const n = a.made.length; a.go(60000); assert.strictEqual(a.made.length, n); assert.ok(!a.state.recording);
});

test("iPhoneで自動送信を選ぶと自然な区切りで送り、聞き直す前に無音を鳴らす", () => {
  const a = open({ iphone: true }); a.auto(); a.go(2000); a.talkDone(); a.go(400);
  const r = a.sr(); assert.strictEqual(r.continuous, false);
  r.onresult(heard("おはよう", true)); r.onend();
  assert.deepStrictEqual([...a.state.userTexts], ["おはよう"]); assert.deepStrictEqual(r.calls, ["start"], "stop も abort も呼ばない");
  const b = open({ iphone: true }); b.auto(); b.go(2000); b.talkDone(); b.go(400); b.go(5000); b.sr().onend();
  assert.strictEqual(b.order.at(-1), "無音"); b.talkDone(); assert.strictEqual(b.order.at(-1), "start");
  b.sr().onresult(heard("ねえ", true)); b.toggleMic();
  assert.deepEqual(b.sr().calls,["start","stop"],"タップした時はすぐに止める");
  b.sr().onresult(heard("ねえ！",true)); b.sr().onend();
  assert.deepEqual([...b.state.userTexts],["ねえ！"],"句読点の変化だけなら自動送信");
  const c=open({iphone:true}); c.auto(); const quiet=speakAfterGreeting(c);
  quiet.onresult(heard("こんにちは")); c.go(4100);
  assert.deepEqual(quiet.calls,["start"],"自動で区切る時だけ自然に終わるのを待つ");
  c.go(1100); assert.deepEqual(quiet.calls,["start","stop"]);
});

test("タップ後に別の言葉が混ざったらタップ時の文で確認し、時間切れでも追加部分を送らない",()=>{
  for(const action of ["時間切れ","送る","取り消す","終了通知なし"]){
    const a=open({iphone:true}); a.auto();
    const r=speakAfterGreeting(a); r.onresult(heard("あのね"));
    a.el("micBtn").click(); assert.deepEqual(r.calls,["start","stop"]);
    a.go(1100); r.onresult(heard("あのねいまのなし"));
    assert.ok(a.state.reviewing && !a.el("voiceCheck").hidden);
    assert.match(a.el("voiceCheck").querySelector("label").textContent,/タップ時/);
    r.onresult(heard("あのね今のなし",true));
    if(action!=="終了通知なし") r.onend();
    else a.go(1800);
    assert.equal(a.el("talkInput").value,"あのね");
    assert.equal(a.state.exchanges,0);
    if(action==="取り消す") a.el("discardVoice").click();
    if(action==="送る") a.el("sendBtn").click();
    else a.go(left(a)+100);
    assert.deepEqual([...a.state.userTexts],action==="取り消す"?[]:["あのね"]);
  }
});

test("確定待ちの途中で内容が変わっても、すぐ取り消しや言い直しができ、前の通知では戻らない",()=>{
  for(const action of ["取り消す","言い直す"]){
    const a=open({iphone:true}); a.auto();
    const r=speakAfterGreeting(a); r.onresult(heard("あのね")); a.toggleMic();
    const end=r.onend, late=r.onresult;
    late(heard("またね",true)); r.onerror({error:"not-allowed"});
    assert.ok(a.state.reviewing && a.el("voiceHelp").hidden);
    a.el(action==="取り消す"?"discardVoice":"sayAgain").click();
    late(heard("前の言葉",true)); end();
    assert.ok(!a.state.reviewing && !a.state.voiceDraft && !a.state.exchanges);
    assert.equal(a.el("talkInput").value,"");
    if(action==="言い直す"){ a.talkDone(); assert.ok(a.state.recording && a.sr()!==r); }
  }
});

test("エービー型やエイビーシーを勝手に書き換えず、曖昧な聞き取りは選んだ場合だけ直す",()=>{
  for(const auto of [true,false]){
    for(const text of ["私はエービー型だよ","エイビーシーの歌","AV機器を買った","DVDとAVケーブル"]){
      const a=open({iphone:true}); if(auto) a.auto(); else a.quick();
      const r=speakAfterGreeting(a); r.onresult(heard(text,true)); r.onend();
      if(!auto){
        assert.equal(a.el("talkInput").value,text);
        assert.ok(a.el("voiceCorrection").hidden);
        a.el("sendBtn").click();
      }
      assert.deepEqual([...a.state.userTexts],[text]);
    }
    for(const fix of [true,false]){
      const a=open({iphone:true}); if(auto) a.auto(); else a.quick();
      const r=speakAfterGreeting(a); r.onresult(heard("めっちゃエーブイ！",true)); r.onend();
      assert.ok(a.state.reviewing && !a.el("voiceCorrection").hidden && !a.state.exchanges);
      assert.equal(a.el("talkInput").value,"めっちゃエーブイ！");
      if(fix) a.el("voiceCorrection").click();
      a.el("sendBtn").click();
      assert.deepEqual([...a.state.userTexts],[fix?"めっちゃえぐい！":"めっちゃエーブイ！"]);
    }
  }
});

test("iPhone：聞こえないまま止まったら一度聞き直し、それでもだめなら文字で話せると伝える", () => {
  const a = open({ iphone: true }); a.quick(4); a.go(2000); a.talkDone(); a.go(400);
  const before = a.made.length;
  a.go(12100); assert.strictEqual(a.order.at(-1), "無音"); a.talkDone(); const n = a.made.length; assert.strictEqual(n, before + 1);
  a.go(12100); assert.match(a.el("draft").textContent, /届いていない/); assert.strictEqual(a.made.length, n);
});

test("最初の許可：選んだ物だけ聞き、すぐ止め、断られたら知らせる", async () => {
  const asked = []; let stopped = 0;
  const ok = async (c) => { asked.push(c); return { getTracks: () => [{ stop() { stopped++; } }] }; };
  const a = open({ media: ok, mic: undefined });
  await a.choosePerm(true, true);
  assert.ok(asked[0].audio && asked[0].video && stopped === 1); assert.ok(a.SETTINGS.mic && a.SETTINGS.cam && a.SETTINGS.permAsked);
  await a.choosePerm(true, false); assert.strictEqual(asked[1].video, false); assert.strictEqual(a.SETTINGS.cam, false);
  await a.choosePerm(false, false); assert.strictEqual(asked.length, 2); assert.strictEqual(a.SETTINGS.mic, false);
  const b = open({ media: async () => { throw Object.assign(new Error(), { name: "NotAllowedError" }); } });
  await b.choosePerm(true, true); assert.strictEqual(b.SETTINGS.mic, false); assert.ok(b.media.noMic);
});

test("「使う」と決めた人には、通話がつながる前に1回だけ許可を聞く", async () => {
  let n = 0; const a = open({ media: async () => { n++; return { getTracks: () => [] }; } });
  a.media.asked = false; assert.ok(a.needMedia()); a.quick(); assert.ok(!a.state.running);
  await flush(); assert.ok(a.state.running); assert.strictEqual(n, 1); assert.ok(!a.needMedia());
});

function delayedMedia(){
  const requests=[], tracks=[];
  const a=open({idolFirst:false,media:constraints=>new Promise((resolve,reject)=>{
    requests.push({constraints,reject,allow:()=>resolve({getTracks:()=>[{stop(){tracks.push("stop");}}]})});
  })});
  a.media.asked=false;
  return Object.assign(a,{requests,tracks});
}

test("初回に文字を選び直したら、前の許可が遅れても設定を戻さず、別の機器を再要求しない",async()=>{
  for(const result of ["許可","機器なし"]){
    const a=delayedMedia(); a.el("permBoth").click(); a.el("permMic").click();
    assert.equal(a.requests.length,1);
    assert.ok(!a.el("permWaiting").hidden && a.el("permBoth").disabled);
    a.el("permNo").click();
    assert.ok(a.el("permWaiting").hidden && !a.SETTINGS.mic && !a.SETTINGS.cam);
    if(result==="許可") a.requests[0].allow();
    else a.requests[0].reject({name:"NotFoundError"});
    await flush();
    assert.ok(!a.SETTINGS.mic && !a.SETTINGS.cam && !a.media.noMic);
    assert.equal(a.requests.length,1);
    assert.equal(a.tracks.length,result==="許可"?1:0);
  }
});

test("再訪の許可待ちでは連打しても通話は一度だけ。文字で続けた後に届く許可で一言目を消さない",async()=>{
  for(const via of ["許可を待つ","文字で続ける"]){
    const a=delayedMedia(); a.quick(1); a.quick(1);
    assert.equal(a.topModal(),"mediaWait");
    assert.equal(a.requests.length,1); assert.ok(!a.state.running);
    if(via==="許可を待つ"){
      a.requests[0].allow(); await flush();
      assert.ok(a.state.running && a.state.voice);
    }else{
      a.el("mediaText").click(); a.el("mediaText").click();
      assert.ok(a.state.running && !a.state.voice && a.SETTINGS.mic);
      const id=a.state.callId;
      a.el("talkInput").value="最初のひとこと"; a.el("talkInput").dispatchEvent({type:"input"});
      a.el("sendBtn").click(); assert.equal(a.state.exchanges,1);
      a.requests[0].allow(); await flush();
      assert.equal(a.state.callId,id);
      assert.deepEqual([...a.state.userTexts],["最初のひとこと"]);
    }
    assert.equal(a.topModal(),"");
    assert.equal(a.tracks.length,1);
  }
});

test("許可待ちから戻って選び直したら、前の拒否や成功は新しい許可待ち・通話を上書きしない",async()=>{
  for(const mode of ["すぐ話す","本番","リハーサル"]){
    const a=delayedMedia();
    if(mode==="すぐ話す") a.quick();
    else{
      a.el(".mode-opener").click();
      if(mode==="本番") a.el("goQueue").click();
      else{ a.el("openRehearsal").click(); for(let i=0;i<3;i++) a.el("prepNext").click(); }
    }
    assert.equal(a.topModal(),"mediaWait");
    a.goBack(); assert.equal(a.topModal(),"");
    if(mode==="リハーサル"){
      assert.equal(a.screen(),"prep"); a.el("prepNext").click();
    }else a.quick();
    assert.equal(a.requests.length,2);
    a.requests[0].reject({name:"NotAllowedError"}); await flush();
    assert.ok(!a.media.noMic && !a.state.running);
    assert.equal(a.topModal(),"mediaWait");
    a.requests[1].allow(); await flush(); a.waitForCall();
    assert.ok(a.state.voice && a.el("voiceHelp").hidden);
  }
});

test("文字で始めた通話は文字入力が主役。確認中の取り消しや全消去で未送信の声を残さない",()=>{
  const text=open({mic:false,idolFirst:false}); text.quick();
  assert.ok(text.el("screen-talk").classList.contains("text-first"));
  for(const action of ["取り消し","全消去"]){
    const a=open({iphone:true}); a.quick(1);
    const first=speakAfterGreeting(a);
    first.onresult(heard("送らない言葉",true)); first.onend();
    assert.ok(a.state.reviewing);
    const input=a.el("talkInput");
    if(action==="取り消し"){
      a.el("discardVoice").click();
      assert.ok(!a.state.voice && !a.state.recording);
    }else{
      input.value=""; input.dispatchEvent({type:"input"});
      assert.ok(a.el("screen-talk").classList.contains("kb"));
      input.value="書きかけ"; input.dispatchEvent({type:"input"});
    }
    assert.ok(!a.state.reviewing && !a.state.voiceDraft);
    a.go(14000);
    assert.deepStrictEqual([...a.state.userTexts],[]);
  }
});

test("第一声の前は、中断と再開を繰り返しても1枚の10秒を削らない",()=>{
  const a=open({iphone:true,idolFirst:false});
  a.quick(1); a.talkDone(); a.go(2000);
  for(let i=0;i<3;i++){
    a.pauseTalk(); a.go(1000); a.resumeTalk(); a.go(420);
    assert.equal(left(a),10000); assert.ok(a.state.awaitFirstSound && a.state.recording);
  }
  a.sr().onresult(heard("こんにちは",false)); a.go(600);
  assert.ok(left(a)<9600);
});

test("途中で離れた声は再開後に確認でき、自動送信を選んでいても勝手に確定しない",()=>{
  for(const auto of [true,false]){
    const a=open({iphone:true,idolFirst:false}); a.SETTINGS.autoSend=auto;
    a.quick(1); a.talkDone(); a.go(300);
    a.sr().onresult(heard("この話を伝えたい",false)); a.go(50);
    a.pauseTalk(); a.go(6000); a.resumeTalk(); a.go(800);
    assert.equal(a.el("talkInput").value,"この話を伝えたい");
    assert.ok(a.state.voiceDraft && a.state.reviewing && !a.state.recording);
    assert.equal(a.state.exchanges,0);
    a.el("talkInput").value="言い直したよ"; a.el("sendBtn").click();
    assert.deepStrictEqual([...a.state.userTexts],["言い直したよ"]);
  }
});

test("パソコンで書きかけの文字を消した直後もマイクは一度で起動する",()=>{
  const a=open({mic:false,idolFirst:false});
  a.sandbox.window.matchMedia=q=>({matches:q.includes("760px")});
  a.quick(1); const input=a.el("talkInput");
  input.value="書きかけ"; input.dispatchEvent({type:"input"}); a.el("micBtn").click();
  assert.equal(a.made.length,0);
  input.value=""; input.dispatchEvent({type:"input"}); input.dispatchEvent({type:"blur"});
  a.go(70); a.el("micBtn").click(); a.go(800);
  assert.ok(a.state.recording); assert.equal(a.made.length,1);
});

test("音の確認中も含め、画面を離れた時点で映像を止める。通話を再開しても勝手に映さない",()=>{
  for(const sound of [false,true]){
    const a=loadApp.practice(["cam","pauseTalk","resumeTalk"],{},{mic:false,cam:false});
    a.quick(1); let stopped=0;
    Object.assign(a.cam,{on:true,stream:{getTracks:()=>[{stop(){stopped++;}}]}});
    if(sound) a.pauseTalk(true);
    a.sandbox.document.hidden=true; a.pauseTalk(); a.pauseTalk();
    assert.equal(stopped,1); assert.ok(!a.cam.on && !a.cam.stream);
    a.sandbox.document.hidden=false; a.resumeTalk(); a.go(1000);
    assert.ok(!a.cam.on);
  }
});
