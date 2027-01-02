// 端末での練習と本番に同じ基準を使い、前回の成績・記憶の境界を確認する。
const test=require("node:test");
const assert=require("node:assert/strict");
const load=require("./load-app");
const tick=()=>new Promise(r=>setImmediate(r));
const song="新曲の歌詞に励まされたよ", morning="毎朝、学校に行く前に聴いてるよ！", bye="ありがとう、またね！";
function open(settings={},index=0){
  const a=load.practice(["selectMember","submitText","quickAssessment","conversationGrade","checkIdle","getRel","getMem",
    "decideEnding","callMode","saidBye","today","TRY_GOALS","chooseMemory","screen:()=>screenNow","BEST","REL"],
    {},{mic:false,cam:false,rememberChats:false,...settings});
  a.selectMember(a.MEMBERS[index],false);
  return a;
}
function start(a,mode="quick",n=1,retry=false){
  const e=a.el;
  if(retry) a.takeGoal();
  else e(mode==="quick"?"goTalk":".mode-opener").click();
  if(mode==="rehearsal"){
    if(!retry){ a.choose(n); e("openRehearsal").click(); }
    for(let i=0;i<3;i++) e("prepNext").click();
  }else{
    a.choose(n);
    e(mode==="quick"?"goQuick":"goQueue").click();
  }
  if(!a.state.running) a.waitForCall();
  assert.equal(a.callMode(),mode);
}
async function speak(a,words){
  for(const raw of words){
    const before=a.state.exchanges;
    a.submitText(Array.isArray(raw)?raw[0]:raw,Array.isArray(raw));
    await tick(); a.go(1900); await tick();
    assert.equal(a.state.exchanges,before+1);
  }
}
async function finish(a,early=true){
  if(early && a.state.free) a.el("byeBtn").click();
  a.go(a.state.durationMs+3800);await tick();
  assert.equal(a.screen(),"result");
  if(!a.state.free) return a.state.result.grade;
  const box=a.el("quickScore");box.open=true; box.ontoggle();
  return a.quickAssessment(a.state);
}
async function play(words,opts={}){
  const a=opts.app||open(opts.settings,opts.index);
  start(a,opts.mode,opts.count,opts.retry); await speak(a,words);
  const g=await finish(a);
  return {a,g};
}

test("1枚の冒頭は話題、気持ち、具体的な感想で差がつく。十分伝えれば一言でもS",async()=>{
  for(const [word,target] of [["ライブ",67],["大好き！",85],["会えてうれしい",85],["こんにちは",71],["今日の髪型すごく似合ってる",92],[song,92]]){
    for(const mode of ["quick","rehearsal"]){
      const {g}=await play([word],{mode});
      assert.equal(g.total,target,word);
    }
  }
  const {g}=await play(["らぬめわ"],{mode:"rehearsal"});
  assert.ok(g.total<45); assert.equal(g.met.send,false);
});

test("締めは本題の点に混ぜない。お礼の位置、例文、最後の声、終了ボタンを区別",async()=>{
  for(const last of ["またね！","また来ます","また会いに来るね",bye,["今日はありがとう！"]]){
    const {g,a}=await play([song,morning,last]);
    assert.equal(g.total,100);assert.equal(g.met.bye,true);assert.ok(a.saidBye());
    assert.notEqual(g.next,"bye"); assert.equal(g.rows[0].score,25);
  }
  assert.equal((await play([song,"またね！"])).g.total,92);
  const {g,a}=await play(["ありがとう",song]);
  assert.ok(!g.met.bye && !a.saidBye());
  const b=open();start(b);
  await speak(b,[song,morning]); b.state.voiceDraft=true; b.el("talkInput").value="またね";
  const grade=await finish(b,false);
  assert.ok(b.state.sentAtZero && grade.met.bye && b.saidBye());
  assert.equal(grade.total,100);assert.notEqual(grade.next,"bye");
});

test("同じ途中の言葉で時間切れなら、手入力・声のどちらでも話の区切りは同じ",async()=>{
  for(const voice of [true,false]){
    const a=open();start(a);await speak(a,[song,morning]);
    a.state.voiceDraft=voice;a.state.inSpeech=voice;a.el("talkInput").value="衣装が";
    const g=await finish(a,false);
    assert.equal(!!a.state.sentAtZero,voice);assert.equal(g.total,90);
    assert.equal(g.rows[4].score,5);assert.match(g.rows[4].value,/途中/);
  }
});

test("届いた答えは返事待ちで終了しても目標に反映。推しの反応は届いた分だけ",async()=>{
  const a=open();start(a);await speak(a,[song]);a.submitText(morning,false);
  const g=await finish(a);
  assert.ok(g.met.catch);assert.equal(g.returned,1);assert.notEqual(g.next,"catch");
  assert.equal(g.moment.text,song);
});

test("同じ相づちだけでSにならず、話題を深めた場合は推しが質問しなくても拾える",async()=>{
  for(let index=0;index<3;index++){
    const {g}=await play(["うん","うん","うん"],{index});
    assert.ok(g.total<76);
    const {g:story}=await play([song,morning],{index});
    assert.ok(story.met.catch);
  }
});

test("長い放置はどの方法でも満点にならない。入力中や返事待ちは除外", async()=>{
  for(const mode of ["quick","rehearsal","queue"]){
    const a=open();start(a,mode,3);await speak(a,[song]);
    for(let n=0;n<28;n++){a.go(1000);a.checkIdle();}
    const g=await finish(a,false);
    assert.ok(g.rows[4].score<15 && g.total<=75,mode);
    assert.equal(g.next,"pace");
  }
  const a=open();start(a,"quick",3);await speak(a,[song]);
  a.el("talkInput").value="書いている";
  for(let i=0;i<18;i++){a.go(1000);a.checkIdle()}
  a.el("talkInput").value="";
  assert.equal((await finish(a)).rows[4].score,15);
});

test("推し度は返事前の退出で増えず、再挑戦の目標を外しても会話分は減らない。達成済みの二つの目標に戻らない",async()=>{
  const a=open();start(a);a.submitText("こんにちは");await finish(a);
  assert.equal(a.getRel("yui","").oshido,0);
  const b=open();const goals=new Set();
  for(let i=0;i<4;i++){
    const {g}=await play([song,morning,bye],{app:b,retry:i>0});
    assert.equal(g.total,100);assert.equal(g.met[g.next],false);
    assert.notEqual(g.next,b.state.challenge); goals.add(g.next);
    if(i===0) assert.equal(b.getRel("yui","").oshido,4);
  }
  assert.ok(goals.size>=3);assert.equal(b.getRel("yui","").oshido,16);
  assert.equal(b.BEST.yui,undefined);assert.equal(b.getMem("yui",""),null);
  assert.doesNotMatch(JSON.stringify(b.REL),/歌詞|聴いて|score|recent/);
});

test("記憶に残した場面を使って次の一言に反応する。オフでは過去の話を持ち込まない",async()=>{
  for(const rememberChats of [false,true]){
    const {a,g}=await play([song,morning,bye],{settings:{rememberChats}});
    assert.equal(g.next,rememberChats?"returnTalk":"ask");
    const {g:next}=await play(["今日も一緒に登校したよ！"],{app:a,retry:true});
    assert.equal(!!a.state.beats[0].response.reunion,rememberChats);
    if(rememberChats){
      assert.equal(next.met.returnTalk,true);
      assert.match(a.el("quickGrade").innerHTML,/達成/);
      assert.match(a.state.beats[0].response.text,/イヤホン/);
    }
  }
});

test("聞き手になる目標で例示した質問に、3人がそれぞれ答え、さらに話を続けられる",async()=>{
  const all=new Set();
  for(let i=0;i<3;i++){
    const {a,g}=await play(["朝、何を聴いてる？","私も明日、聴いてみる！"],{index:i});
    assert.ok(g.met.ask && g.met.catch);all.add(a.state.beats[0].response.text);
  }
  assert.equal(all.size,3);
});

test("同じ推しと枚数の前回を比較し、自己ベストを下げない。記録オフでは残らない",async()=>{
  for(const saveRecords of [false,true]){
    const a=open({saveRecords});
    await play([song,morning],{app:a,mode:"rehearsal"});
    await play(["こんにちは"],{app:a,mode:"rehearsal",retry:true});
    assert.equal(a.el("oshiLine").innerHTML.includes("前回"),saveRecords);
    assert.equal(a.BEST.yui?.score,saveRecords?100:undefined);
    if(!saveRecords) assert.equal(Object.keys(a.REL).length,0);
    assert.doesNotMatch(JSON.stringify(a.REL),/歌詞|朝、/);
  }
});

test("運命の一番星は図鑑どおり失敗なしのSと全お題達成で出る。枚数分の送信は不要",()=>{
  const a=open();start(a,"queue",8);
  Object.assign(a.state,{event:null,exchanges:6,missions:[{done:true},{done:true},{done:true}],cutoff:false});
  assert.equal(a.decideEnding(99,"S"),"perfect");
  a.state.missions[2].done=false;
  assert.notEqual(a.decideEnding(99,"S"),"perfect");
});


test("今回だけ記憶を取り消せば、再挑戦で前の登校の話が出ず、続きの目標も引き継がない",async()=>{
  const {a}=await play([song,morning,bye],{settings:{rememberChats:true}});
  assert.equal(a.state.nextGoal,"returnTalk");
  a.el("rememberToggle").click();
  assert.equal(a.getMem("yui",""),null);
  assert.notEqual(a.state.nextGoal,"returnTalk");
  await play(["今日も一緒に登校したよ！"],{app:a,retry:true});
  assert.ok(!a.state.beats[0].response.reunion);
});

test("目標を一周してから今回の記憶を取り消しても、続きの目標は復活しない",async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const {a}=await play([song,morning,bye],{mode,settings:{rememberChats:true}});
    const panel=a.el(mode==="quick"?"quickGrade":"nextTip");
    const button=panel.querySelector(".try-other");
    button.closest=()=>panel.querySelector(".try-next");
    const change=()=>panel.dispatchEvent({type:"click",target:{closest:()=>button}});
    assert.equal(a.state.nextGoal,"returnTalk",mode);
    change();
    assert.notEqual(a.state.nextGoal,"returnTalk");
    for(let i=0;i<6 && a.state.nextGoal!=="returnTalk";i++) change();
    assert.equal(a.state.nextGoal,"returnTalk");
    a.el("rememberToggle").click();
    assert.equal(a.getMem("yui",""),null);
    for(let i=0;i<6;i++){
      assert.notEqual(a.state.nextGoal,"returnTalk",mode);
      change();
    }
  }
});

test("リハーサルの目標は受付で案内し、取りやめた後の新しい回には残さない",async()=>{
  const {a}=await play([song,morning],{mode:"rehearsal"});
  a.takeGoal();
  assert.equal(a.el("prepGoal").hidden,false);
  assert.match(a.el("prepGoal").textContent,/お別れ/);
  a.el("prepClose").click();
  assert.equal(a.screen(),"home");
  start(a,"rehearsal");
  assert.equal(a.state.challenge,null);
  assert.equal(a.el("prepGoal").hidden,true);
});

test("目標を達成したあと、時間切れの助言に同じ課題を並べない",async()=>{
  const {a}=await play([song,morning]);
  assert.equal(a.state.nextGoal,"bye");
  start(a,"quick",1,true);await speak(a,[song,morning,bye]);
  a.el("talkInput").value="途中";
  const g=await finish(a,false);
  assert.equal(g.met.bye,true);
  assert.match(a.el("quickGrade").innerHTML,/達成　お別れ/);
  assert.equal(g.next,"pace");
});

test("同じ感想を7回。採点を開いても、目標を見ても、挑戦して未達でも、推し度は同じ",async()=>{
  for(const path of ["closed","open","change","try"]){
    const a=open();
    for(let i=0;i<7;i++){
      if(!i) start(a);
      else{
        if(path==="try") a.takeGoal(); else a.el("retry").click();
        a.el("goQuick").click();
        if(path!=="try") assert.equal(a.state.challenge,null);
      }
      await speak(a,[song]);
      if(path==="closed"){ a.el("byeBtn").click();a.go(14000);await tick(); }
      else{
        const g=await finish(a);
        assert.equal(g.total,92);
        if(path==="change"){
          const panel=a.el("quickGrade"),button=panel.querySelector(".try-other");
          button.closest=()=>panel.querySelector(".try-next");
          panel.dispatchEvent({type:"click",target:{closest:()=>button}});
          assert.notEqual(a.state.nextGoal,g.next);
        }
      }
      assert.equal(a.getRel("yui","").oshido,3*(i+1),path);
    }
    assert.equal(a.el("further").hidden,true);
  }
});

test("練習点を保存せず、同じ条件で一往復深まったときだけ前回と比べる。受付では選んだ目標の例が読める",async()=>{
  const {a}=await play([song]);
  assert.equal(a.el("further").hidden,true);
  a.takeGoal();
  assert.match(a.el("retryNote").textContent,/返事を拾う.*\n「学校に行く前/);
  a.el("goQuick").click();
  assert.equal(a.state.challenge,"catch");
  await speak(a,[song,"朝"]);
  const g=await finish(a);
  assert.equal(g.met.catch,true);
  assert.equal(a.getRel("yui","").oshido,7);
  const el=a.el("further");
  assert.equal(el.hidden,false);
  assert.match(el.querySelector("span").textContent,/いつ聴いているか/);
  assert.match(a.el("quickGrade").innerHTML,/どんなときに聴いて.*朝.*歌ってよかった.*達成/);
  assert.doesNotMatch(JSON.stringify(a.REL),/歌詞|聴いて|朝|score|recent/);
  assert.equal(a.getMem("yui",""),null);
  a.el("toHome").click();
  await play([song,morning,bye],{app:a,count:2});
  assert.equal(el.hidden,true);
  a.el("toHome").click();
  await play([song,morning,bye],{app:a,mode:"queue"});
  assert.equal(el.hidden,true);
});

test("記憶を選んだら、前回の曲の話はあいさつの後でも続く。サビの答えに同じ質問を重ねない",async()=>{
  for(let index=0;index<3;index++){
    const {a,g}=await play([song],{index,count:2,settings:{rememberChats:true}});
    assert.equal(g.next,"returnTalk");
    const {g:again}=await play(["こんにちは","この前の曲、今朝も聴いたよ！","サビが大好きだよ！"],{app:a,count:2,retry:true});
    assert.equal(again.met.returnTalk,true);
    assert.equal(again.connected,2);
    assert.match(a.el("further").querySelector("b").textContent,/前の話がつながった/);
    assert.equal(a.state.beats[1].response.reunion,true);
    assert.doesNotMatch(a.state.beats[2].response.text,/どこが|どんなところ/);
  }
});

test("受付で前の話を使わないと、続きの課題は外れ、代わりに質問を選べる",async()=>{
  for(const mode of ["quick","queue","rehearsal"]) for(const swap of [false,true]){
    const {a}=await play([song,morning,bye],{mode,count:3,settings:{rememberChats:true}});
    const prep=mode==="rehearsal";a.takeGoal();
    if(prep){ a.el("prepNext").click(); a.el("prepNext").click(); }
    a.el(prep?"prepMemory":"memToggle").click();
    assert.match(a.el(prep?"prepGoal":"retryNote").textContent,/目標なし/);
    const button=a.el(prep?"prepSwapGoal":"swapGoal");
    assert.equal(button.hidden,false);
    if(swap) button.click();
    a.el(prep?"prepNext":mode==="quick"?"goQuick":"goQueue").click();
    if(!a.state.running) a.waitForCall();
    assert.equal(a.state.challenge,swap?"ask":null);
    await speak(a,["今日も一緒に登校したよ！"]);
    assert.equal(a.state.beats[0].response.reunion,false);
    assert.equal((await finish(a)).met.returnTalk,false);
  }
});

test("長く空いても会話に戻れば時間配分だけに反映し、最後まで放置したときの上限をかけない",async()=>{
  const a=open();start(a,"quick",3);await speak(a,[song]);
  for(let i=0;i<16;i++){ a.go(1000);a.checkIdle(); }
  await speak(a,[morning]);
  const g=await finish(a);
  assert.equal(g.leftOpen,false);assert.ok(g.total>75 && g.rows[4].score<15);
});

test("時間切れの声だけが届いた回は全モードで採点なし。共有にも0点・Dを付けない",async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const a=open();start(a,mode,1);
    a.el("talkInput").value=bye;a.state.voiceDraft=true;
    assert.equal(await finish(a,false),null);
    assert.equal(a.state.sentAtZero,true);
    assert.equal(a.state.nextGoal,null);
    assert.equal(a.BEST.yui,undefined);
    if(mode==="quick"){
      assert.match(a.el("quickGrade").innerHTML,/点数がつきません/);continue;
    }
    assert.equal(a.state.result.total,null);
    assert.equal(a.state.result.rank,null);
    assert.equal(a.el("rank").getAttribute("aria-label"),"採点なし");
    let content="";
    a.sandbox.navigator.share=async({text})=>{content=text;};
    a.el("shareBtn").click();
    assert.match(content,/今回は採点なし/);
    assert.doesNotMatch(content,/ランクD|0点/);
  }
});

test("全達成なら次は自由に話せる。最初のひと言の目標に戻さない",async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const {a,g}=await play([song,morning,"休みの日は何してる？","明日テストだから応援して！","週末に旅行に行ってきたよ！","次のライブ楽しみ！",bye],{mode,count:7});
    assert.equal(g.next,null);
    assert.equal(a.state.nextGoal,null);
    assert.match(a.el(mode==="quick"?"quickGrade":"nextTip").innerHTML,/全部達成/);
    a.el("retry").click();
    assert.equal(a.el(mode==="rehearsal"?"prepGoal":"retryNote").hidden,true);
  }
});

test("日替わりの3つ目は自分で選べる。1枚のお願いは2枚や例文では達成しない",async()=>{
  const a=open();a.el("homeDay").click();
  const choose=goal=>a.el("dayChoices").onclick({target:{closest:()=>({dataset:{goal}})}});
  choose("request");a.el("dayDone").click();
  for(const [count,words,n] of [[2,"手を振って！",0],[1,["手を振って！"],0],[1,"手を振って！",1]]){
    await play([words],{app:a,count});
    assert.equal(a.today().goals[2].n,n);
    if(n) assert.match(a.el("noteLine").innerHTML,/スタンプを見る/);
    a.el("toHome").click();a.el("homeDay").click();
    assert.equal(a.el("dayPick").hidden,!!n);
    if(n) choose("ask");
    assert.equal(a.today().goals[2].practice,"request");
    a.el("dayDone").click();
  }
});

test("すぐ話すの時計は文字・マイク・推しから先に話す設定に合わせて説明する",()=>{
  for(const [mic,idolFirst,expect] of [[false,false,/文字.*通話開始/],[true,false,/準備中.*最初の声を待つ間/],[true,true,/準備中は時計が止まります/]]){
    const a=open({mic,idolFirst});
    a.sandbox.window.SpeechRecognition=function(){};
    a.el("goTalk").click();
    assert.match(a.el("takeNote").textContent,expect);
  }
});

test("1枚で答え方を変えて再挑戦。7種類を巡り、体験談を繰り返すより推し度が伸びる",async()=>{
  const options={catch:[song,morning],bye:[bye],detail:["新曲のサビが好き！"],ask:["休みの日は何してる？"],
    request:["明日テストだから応援して！"],share:["最近、早起きしてるんだ"],future:["今度はライブで聴きたい！"]};
  const {a}=await play([song]);
  const used=new Set();
  for(let i=0;i<7;i++){
    const id=a.state.nextGoal;
    assert.ok(options[id] && !used.has(id),id);
    used.add(id);
    const {g}=await play(options[id],{app:a,retry:true});
    assert.ok(g.met[id]);
  }
  assert.ok(a.getRel("yui","").oshido>8*3);
});

test("時刻を聞いたときの推し度の理由に体験談を出さない",async()=>{
  const {a}=await play(["ライブは何時から？"]);
  const row=a.el("noteLine").innerHTML.replace(/<[^>]*>/g,"");
  assert.match(row,/自分から質問/);
  assert.doesNotMatch(row,/自分の体験が届いた/);
});
