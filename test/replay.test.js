// 端末での練習と本番に同じ基準を使い、前回の成績・記憶の境界を確認する。
const test=require("node:test");
const assert=require("node:assert/strict");
const load=require("./load-app");
const tick=()=>new Promise(r=>setImmediate(r));
const song="新曲の歌詞に励まされたよ", morning="毎朝、学校に行く前に聴いてるよ！", bye="ありがとう、またね！";
function open(settings={},index=0){
  const a=load.practice(["stageNext","acknowledgedStory","selectMember","submitText","quickAssessment","conversationGrade","checkIdle","getRel","getMem",
    "decideEnding","callMode","saidBye","today","TRY_GOALS","chooseMemory","screen:()=>screenNow","BEST","REL","nextSay","BACKSTAGE","DUETS","middleReplies:()=>Math.random=()=>0.5","albumOf","relAddSession","renderNotes","fixedReplies:()=>Math.random=()=>0.1"],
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
      assert.match(a.el("nextTip").innerHTML,/達成/);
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
    const panel=a.el("nextTip");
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
  assert.match(a.el("nextTip").innerHTML,/達成　お別れ/);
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
          const panel=a.el("nextTip"),button=panel.querySelector(".try-other");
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
  assert.match(el.querySelector("blockquote").textContent,/朝[\s\S]*歌ってよかった/);
  assert.doesNotMatch(a.el("quickGrade").innerHTML,/歌ってよかった/);
  assert.match(a.el("nextTip").innerHTML,/達成/);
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
    if(mode!=="quick"){
      assert.doesNotMatch(a.el("endingCard").innerHTML,/盛り上がらなかった/);
      assert.match(a.el("endingCard").innerHTML,/最後のひと言/);
    }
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
    assert.equal(content,"");
    a.el("previewConfirm").click();
    assert.match(content,/今回は採点なし/);
    assert.doesNotMatch(content,/ランクD|0点/);
  }
});

test("全達成なら次は自由に話せる。最初のひと言の目標に戻さない",async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const {a,g}=await play([song,morning,"休みの日は何してる？","明日テストだから応援して！","週末に旅行に行ってきたよ！","次のライブ楽しみ！",bye],{mode,count:7});
    assert.equal(g.next,null);
    assert.equal(a.state.nextGoal,null);
    assert.match(a.el("nextTip").innerHTML,/全部達成/);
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

// 実際の入力・受付・レポを往復。通信も実際の音声も使わない。
test("お手本は話題と答えの順。達成を逃して同じ目標を選ぶと受付の内容も同じ",async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const {a}=await play([song],{mode,count:2});
    a.takeGoal();
    const note=a.el(mode==="rehearsal"?"prepGoal":"retryNote");
    const first=note.textContent;
    assert.match(first,/先に新曲の感想.*聞かれたら\n「学校/);
    if(mode==="rehearsal"){ for(let i=0;i<3;i++) a.el("prepNext").click(); }
    else a.el(mode==="quick"?"goQuick":"goQueue").click();
    if(!a.state.running) a.waitForCall();
    await speak(a,["学校に行く前、いつも聴いてるよ"]);
    assert.equal((await finish(a)).met.catch,false);
    const panel=a.el("nextTip");
    assert.match(panel.innerHTML.replace(/<[^>]+>/g,""),/お手本は質問のあと/);
    const again=panel.querySelector(".try-again"); again.classList.add("try-again");
    panel.dispatchEvent({type:"click",target:{closest:()=>again}});
    assert.equal(note.textContent,first);
  }
});

test("困ったらの最初の候補は直前の問いに答えられ、推しが繰り返し扱いしない",async()=>{
  for(const first of ["元気？","明日テストだから応援して！","手を振って！","ライブ",song,"今日の髪型すごく似合ってる",
    "今日の衣装かわいい","新曲のサビが好き！","好きな色は？","休みの日は何してる？","好きな食べ物は？",
    "将来の夢は？","好きな曲は？","最近ハマってることは？","今日は何してた？"]){
    for(let i=0;i<3;i++){
      const a=open({},i);a.fixedReplies(); start(a,"quick",2);
      await speak(a,[first]);
      const question=a.state.beats[0].response.text;
      if(!question.endsWith("？")) continue;
      const reply=a.nextSay()[0];
      await speak(a,[[reply]]);
      const last=a.state.beats[1], g=await finish(a);
      assert.ok(g.met.catch && !last.a.repeat && !last.response.clarify,[first,question,reply].join(" → "));
      assert.equal(g.rows[3].score,15);
      if(first==="元気？") assert.doesNotMatch(last.response.text,/さっきも/);
    }
  }
});

test("お別れの言い方と本題の感想、途中の助詞を分ける",async()=>{
  for(const mode of ["quick","queue","rehearsal"]) for(let index=0;index<3;index++){
    for(const last of ["またね","バイバイ","ばいばい","バイバーイ","また明日ね","また会いに行くね"]){
      const {a,g}=await play([song,last],{mode,index});
      assert.equal(g.total,92,last);
      assert.ok(g.met.bye && !g.slips);
      assert.equal(a.getRel(a.state.member.id,"").oshido,4);
    }
  }
  for(const word of ["ライブが","ライブの","ライブって","新曲は"]){
    const {g}=await play([word]);
    assert.ok(g.total<=67 && !g.met.detail);
  }
  assert.equal((await play(["昨日のライブ楽しかった！"])).g.met.bye,false);
  assert.ok((await play(["バイバイ"])).g.total>0);
});

test("答えの表記や補足、見えないという答え、相手の話題を掘り下げた質問を認める",async()=>{
  const effort="明日テストだから応援して！", holiday="休みの日は何してる？";
  for(const [first,short,long] of [[effort,"勉強","べんきょう"],[holiday,"寝てる","ねてる"],
    [song,"通学中です","毎朝の通学中に聴いてる"],["ライブ","3列目","アリーナの前から3列目"]]){
    const left=open(),right=open();left.fixedReplies();right.fixedReplies();
    const l=await play([first,short],{app:left}), r=await play([first,long],{app:right});
    assert.ok(l.g.met.catch && r.g.met.catch);
    assert.equal(r.g.total,l.g.total);
  }
  for(const wrong of ["犬","髪型かわいい","大好き！"]){
    const app=open();app.fixedReplies();
    const {g}=await play([effort,wrong],{app});
    assert.ok(!g.met.catch && g.total<90,wrong);
  }
  for(const word of ["見えてるよ","見えない","うん"]){
    const app=open();app.fixedReplies();
    const {g,a}=await play(["手を振って！",word],{app});
    assert.ok(g.met.catch);
    if(word==="うん") assert.ok(g.total>=76 && g.total<90);
    else assert.ok(g.total>=90);
    if(word==="見えない") assert.match(a.state.beats[1].response.text,/もう一回/);
  }
  for(const t of ["元気だよ","げんきだよ"]){
    const {g}=await play(["元気？",t]);
    assert.ok(g.met.catch && g.total>=76 && g.total<90 && !g.slips);
  }
  const {a,g}=await play([holiday,"バドミントンはいつから始めたの？"]);
  assert.ok(g.met.catch && g.met.ask);
  assert.match(a.state.beats[1].response.text,/小学生/);
  assert.equal((await play([holiday,"大好き！"])).g.met.catch,false);
});

test("聞き返しを連打と分ける。推しの返事待ちで終了した答えは満点の一往復にはしない",async()=>{
  for(const word of ["何？","もう一度言って"]){
    const {a,g}=await play([song,word]);
    const withBye=await play([song,word,bye]);
    assert.equal(a.state.beats[1].response.text,a.state.beats[0].response.text);
    assert.equal(g.slips,0);
    assert.equal(g.total,withBye.g.total);
    assert.equal(g.met.catch,false);
  }
  const a=open();start(a);await speak(a,[song]);a.submitText("朝");const g=await finish(a);
  assert.ok(g.met.catch && g.connected===0 && g.rows[1].score<25 && g.total<100);
  assert.match(g.rows[1].value,/答えを届けた/);
});

test("同じ再会の言葉・反応なら台本と模擬したAIで同点。話を知らない返事では達成しない",async()=>{
  for(let index=0;index<3;index++) for(const [first,report] of [[song,"この前の曲、今朝も聴いたよ！"],
    ["明日テストだから応援して！","この前、応援してくれてありがとう！"],["好きな色は？","この前の好きな色、覚えてるよ！"]]){
    const prepare=async()=>{const a=open({rememberChats:true},index); a.fixedReplies();
      await play([first],{app:a,count:3}); start(a,"quick",3,true); return a;};
    const script=await prepare();await speak(script,[report]);
    const ref=await finish(script), response=script.state.beats[0].response;
    assert.ok(ref.met.returnTalk);
    for(const same of [false,true]){
      const a=await prepare();
      a.sandbox.fetch=async()=>({ok:true,json:async()=>({...response,reply:same?response.text:"何の話だった？"})});
      a.SETTINGS.aiConsent=true; a.state.aiAllowed=true;
      await speak(a,[report]);const g=await finish(a);
      assert.ok(a.state.beats[0].fromAI);
      assert.equal(g.met.returnTalk,same);
      assert.equal(g.depth.link,same);
      if(same){
        assert.equal(g.total,ref.total);
        assert.equal(g.rows[1].score,25);
        assert.match(a.el("further").querySelector("b").textContent,/前の話/);
      }
    }
  }
});

test("前回が複数の話題でも、今の報告に合う返事を選び、困りごとや未完了を成功にしない",async()=>{
  const cheer="明日テストだから応援して！";
  for(const [text,match,done] of [["あれから試験に受かったよ！",/おめでとう/,true],["テスト終わったよ！",/どうだった/,true],
    ["テスト終わってないよ",/応援/,false],["イヤホン壊れたよ",/大変/,false],["今日は学校休みだから登校してないよ",/お休み/,false]]){
    const {a}=await play([song,morning,cheer,bye],{count:3,settings:{rememberChats:true}});
    const {g}=await play([text],{app:a,count:3,retry:true});
    assert.match(a.state.beats[0].response.text,match);
    assert.equal(g.met.returnTalk,done,text);
    assert.equal(g.depth.link,done);
    if(!done) assert.ok(g.total<100);
  }
});

test("ただいまの後も続きに気づき、3回目は前回のサビから先へ進む",async()=>{
  const {a}=await play([song],{count:3,settings:{rememberChats:true}});
  const again="この前の曲、今朝も聴いたよ！";
  const second=await play(["ただいま",again,"サビが好き！"],{app:a,retry:true,count:3});
  assert.ok(second.g.met.returnTalk);
  const third=await play([again],{app:a,retry:true,count:3});
  assert.ok(third.g.met.returnTalk);
  assert.match(a.state.beats[0].response.text,/サビ/);
  assert.doesNotMatch(a.state.beats[0].response.text,/どんな曲/);
});

test("同点でも今回増えた会話を引用し、映画の話を選んで続けられる。記録は数と印だけ",async()=>{
  const words=["好きな色は？","青だよ"];
  const {a,g:first}=await play(words,{count:3,settings:{rememberChats:true}});
  const {g}=await play([...words,"休みの日は何してる？","映画を観てるよ"],{app:a,retry:true,count:3});
  assert.equal(g.total,first.total);assert.equal(g.depth.answers,2);
  assert.equal(g.moment.text,"映画を観てるよ");
  const line=a.el("further").querySelector("span").textContent;
  assert.match(line,/1回から2回/);assert.match(a.el("further").querySelector("blockquote").textContent,/映画を観てるよ.*\n.*どんな話/);
  assert.doesNotMatch(JSON.stringify(a.REL),/青だよ|映画|どんな話/);
  assert.equal(g.next,"returnTalk");
  const {g:third}=await play(["この前の映画、冒険の話だったよ！"],{app:a,retry:true,count:3});
  assert.ok(third.met.returnTalk);assert.match(third.moment.r.text,/場面/);
  const b=open();await play(["手を振って！"],{app:b,mode:"queue"});
  await play(["手を振って！","うん"],{app:b,mode:"queue",retry:true});
  assert.doesNotMatch(b.el("oshiLine").innerHTML,/多く拾えた/);
});

test("同じ枚数・2通で比較し、目標を変えて達成した遊び方が、同じ挨拶の繰り返しを上回る",async()=>{
  const options={catch:[song,"朝"],bye:[song,bye],ask:["休みの日は何してる？","映画を見てるよ"],
    request:["明日テストだから応援して！",bye],share:["最近、早起きしてるんだ",bye],future:["今度はライブで聴きたい！",bye]};
  for(const path of ["bye","goals","catch"]){
    const a=open(); a.fixedReplies();
    for(let i=0;i<13;i++){
      const words=options[path==="goals"?(a.state.nextGoal||"bye"):path];
      const {g}=await play(words,{app:a,count:1,retry:i>0});
      if(i && path==="goals") assert.ok(g.met[a.state.challenge]);
      if(path==="bye" && g.next==="request") assert.match(a.el("nextTip").innerHTML.replace(/<[^>]+>/g,""),/明日の朝/);
    }
    const points=a.getRel("yui","").oshido;
    assert.ok(path==="goals"?points>52:points===52,path+points);
  }
});

test("Lv.6の舞台裏は3人別々。聞いた話から次の話が開き、全部聞くと合図を返せる",async()=>{
  const unique=new Set();
  for(let i=0;i<3;i++){
    const a=open({},i), m=a.state.member;
    a.relAddSession(m.id,"",150);
    for(let k=0;k<6;k+=2){
      const {g}=await play(a.BACKSTAGE.slice(k,k+2).map(p=>p.ask.replace("？","")),{app:a,count:2,retry:k>0});
      const html=a.el("stageLine").innerHTML;
      assert.ok(g.met.ask && g.met.catch);
      assert.equal(a.albumOf(m.id,"").pages,(1<<(k+2))-1);
      for(const b of a.state.beats) { unique.add(b.response.text); assert.ok(html.includes(b.response.text)); }
    }
    assert.match(a.el("stageLine").innerHTML,/アンコールの合図/);
    for(const reply of ["ピース！","ハート！","手を振るね！"]){
      const {g}=await play(["アンコールの合図は？",reply],{app:a,count:2,retry:true});
      assert.ok(g.met.catch);
    }
    assert.equal(a.albumOf(m.id,"").signs,7);
    a.renderNotes();
    assert.ok(a.el("dexGrid").innerHTML.includes(a.BACKSTAGE[0].lines[i]));
    assert.match(a.el("dexGrid").innerHTML,/data-stage=/);
    assert.equal(a.albumOf(m.id,"そら").pages,0);
    assert.doesNotMatch(JSON.stringify(a.REL),/ステージ|合図|ピース|ハート|ルーティン/);
  }
  assert.equal(unique.size,18);
});

test("自分から話しても再会のあいさつがある。記録オフと答える前の終了では舞台裏が増えない",async()=>{
  const a=open(); a.relAddSession("yui","",10);
  const {g}=await play(["こんにちは"],{app:a});
  assert.match(g.moment.r.text,/おかえり/);
  a.relAddSession("yui","",140);
  start(a,"quick",2,true);a.submitText("開演前のルーティンは？");await finish(a);
  assert.equal(a.albumOf("yui","").pages,0);
  a.SETTINGS.saveRecords=false;
  await play(["開演前のルーティンは？"],{app:a,retry:true});
  assert.equal(a.albumOf("yui","").pages,0);
  assert.doesNotMatch(a.el("stageLine").innerHTML,/舞台裏ノート/);
});

test("日替わりのお願いを受付から1枚にでき、達成後には選び直せる時期が分かる",async()=>{
  const a=open();a.el("homeDay").click();
  a.el("dayChoices").onclick({target:{closest:()=>({dataset:{goal:"request"}})}});
  a.el("dayDone").click();a.el("goTalk").click();
  assert.equal(a.state.ticket.count,2);
  assert.equal(a.el("dayTicket").hidden,false);
  assert.equal(a.el("takeOne").hidden,false);
  a.el("takeOne").click();assert.equal(a.state.ticket.count,1);assert.equal(a.el("takeOne").hidden,true);
  a.el("goQuick").click();await speak(a,["手を振って！"]); await finish(a);
  a.el("toHome").click(); a.el("homeDay").click();
  assert.equal(a.el("dayLocked").hidden,false);
});

const spoken=a=>a.state.beats.map(b=>b.response?.text);
function home(a){ a.el("toHome").click(); return a; }
function atMax(index=0,rememberChats=false,pages=0,signs=0){
  const a=open({rememberChats},index), m=a.state.member;
  a.fixedReplies(); a.relAddSession(m.id,"",150);
  Object.assign(a.REL[m.id+"\x01"],{pages,signs});
  return a;
}
function pickStage(a,target,source="stageLine"){
  const btn={dataset:{stage:String(target),member:a.state.member.id}};
  a.el(source).dispatchEvent({type:"click",target:{closest:()=>btn}});
}

test("本番のクイズとお別れを分け、否定は正解にしない。知識の誤りで気づかいは下げない",async()=>{
  for(const word of [bye,"赤だね","ピンクじゃないよ","ピンクではありません","ピンクじゃなくて青","ピンク"]){
    const a=open();a.fixedReplies();
    await play(["好きな色は？"],{app:a});
    const {g}=await play(["好きな色は？","青だよ",word],{app:home(a),mode:"queue",count:3});
    assert.match(spoken(a)[1],/覚えてる/);
    assert.equal(g.rows[3].score,15);
    assert.equal(a.state.quizOk,word==="ピンク"?1:0);
    if(word===bye){
      assert.equal(g.total,97);assert.equal(g.met.bye,true);
      assert.doesNotMatch(spoken(a).at(-1),/ぶっぶ|覚えてる/);
    }else if(word!=="ピンク"){
      assert.ok(a.state.beats.at(-1).response.quizMiss);
      assert.notEqual(g.next,"kind");
    }
  }
  for(const words of [[song,bye],["休みの日は何してる？","映画を観てるよ","好きな色は？"]]){
    const a=open();a.fixedReplies();await play(["好きな色は？"],{app:a});
    await play(words,{app:home(a),mode:"queue",count:3});
    assert.doesNotMatch(spoken(a).join(""),/好きな色、覚えてる/);
  }
});

test("話し始めのあいさつを一回だけ分ける。反復や漠然としたひと言に満点をつけない",async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const {g}=await play(["こんにちは",song],{mode,count:3});
    assert.equal(g.total,92); assert.equal(g.rank,"S");
  }
  for(const w of ["何が？","何もないよ","好きだよ！大好き！"]){
    const {g}=await play([w]);
    assert.ok(g.rows[0].score<=18 && g.total<90,w);
  }
  assert.equal((await play(["髪型かわいい"])).g.rows[0].score,25);
});

test("休日と体調の質問を区別する。語尾だけで点や一往復の数を変えない",async()=>{
  for(let index=0;index<3;index++){
    for(const word of ["旅行","カフェ巡り","サッカー","大好き！","元気"]){
      const {g}=await play(["休みの日は何してる？",word],{index});
      assert.equal(g.depth.answers,["元気","大好き！"].includes(word)?0:1,word);
    }
    const scores=[];
    for(const word of ["元気","元気です","元気だよ！"]){
      const {a,g}=await play(["元気？",word],{index});
      scores.push(g.total);assert.equal(g.depth.answers,1);assert.ok(a.getRel(a.state.member.id,"").oshido>=3);
    }
    assert.equal(new Set(scores).size,1);
  }
});

test("聴く場面は語順、句読点、お礼に左右されない。別の行動だけなら一往復にしない",async()=>{
  for(const word of ["毎朝の通学中に聴いてるよ","通学中に毎朝聴いてるよ","朝起きたら","朝だよ、またね！","朝だよまたね","朝だよ、ありがとう","毎朝パンを食べる"]){
    const {g}=await play([song,word]);
    assert.equal(g.depth.answers,word.includes("パン")?0:1,word);
    if(!word.includes("パン")) assert.equal(g.total,100);
    if(word.includes("またね")) assert.ok(g.met.bye);
  }
});

test("手を振ってくれたあとの返事と、振り返した動作が届く",async()=>{
  for(const word of ["見えました！","見えてる見えてる","見えないよ、もう一回！","振り返したよ！","こっちも手を振るね！","振ってるよ"]){
    const a=open();a.fixedReplies();
    if(word.includes("振")) a.middleReplies();
    const {g}=await play(["手を振って！",word],{app:a});
    assert.equal(g.depth.answers,1,word);assert.equal(g.rank,"S");
    if(word.includes("振")) assert.match(spoken(a)[1],/そろった/);
    if(word.includes("ない")) assert.match(spoken(a)[1],/もう一回/);
  }
});

test("試験の合否は報告どおりに受ける。未確定、否定、仮定、質問でお祝いしない",async()=>{
  for(const [word,expected] of [["試験に受かったよ、明日から学校！",/おめでとう/],["試験に合格できませんでした",/がんばった/],
    ["試験に受かったか分からない",/待って/],["試験に受かったわけじゃない",/待って/],["試験に受かったら",/待って/],["試験に落ちなかったよ",/ほっと/],["試験に受かった？",null]]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play(["明日試験だから応援して！"],{app:a});
    const {g}=await play([word],{app:home(a)});
    if(expected) assert.match(spoken(a)[0],expected,word);
    if(!word.includes("明日")) assert.doesNotMatch(spoken(a)[0],/おめでと/);
    assert.equal(g.met.returnTalk,/明日|ませんでした|落ちなかった/.test(word),word);
  }
});

test("ファンの色と推しの色を区別。記憶オフなら色を約束も保存もしない",async()=>{
  for(let i=0;i<3;i++) for(const rememberChats of [true,false]){
    const a=open({rememberChats},i);a.fixedReplies();
    await play(["好きな色は？","青だよ"],{app:a});
    if(!rememberChats) assert.doesNotMatch(spoken(a)[1],/覚え/);
    const {g}=await play(["私の好きな色、覚えてる？"],{app:home(a)});
    assert.equal(spoken(a)[0].includes("青"),rememberChats);
    assert.equal(g.met.returnTalk,rememberChats);
    assert.doesNotMatch(JSON.stringify(a.REL),/青|好きな色/);
    if(!rememberChats) assert.equal(a.getMem(a.state.member.id,""),null);
  }
});

test("話題の順番を変えても、増えた映画の話を引用。記憶オフでは前回の言葉を推測しない",async()=>{
  const color=["好きな色は？","青だよ"],movie=["休みの日は何してる？","映画を観てるよ"];
  for(const order of [color.concat(movie),movie.concat(color)]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play(color,{app:a,count:3});
    await play(order,{app:home(a),count:3});
    assert.match(a.el("further").querySelector("blockquote").textContent,/映画を観てるよ/);
    assert.doesNotMatch(a.el("quickGrade").innerHTML,/映画を観てるよ/);
  }
  const a=open();
  await play(["元気？","元気だよ！"],{app:a});
  await play(color,{app:home(a)});
  assert.doesNotMatch(a.el("further").querySelector("span").textContent,/返事を聞くところまで/);
  assert.equal(a.state.priorDepth.answers,1);
  assert.doesNotMatch(JSON.stringify(a.REL),/青|元気/);
});

test("映画の感想とサビの続きは3人全員が聞き取る。枚数を変えたときも再会を表示",async()=>{
  for(let i=0;i<3;i++){
    const a=open({rememberChats:true},i);a.fixedReplies();
    await play(["休みの日は何してる？","映画を観てるよ"],{app:a});
    const {g}=await play(["この前の映画、面白かったよ！","最後に主人公が仲間を助けたところ！"],{app:a,retry:true});
    assert.ok(g.met.returnTalk);assert.equal(g.depth.answers,2);assert.match(spoken(a)[1],/仲間/);
    await play([song],{app:home(a)});
    for(const words of [["この前の曲、サビが好き！"],["この前の曲、サビの前の息つぎが好き！","うん、聴こえたよ！"]]){
      await play(words,{app:home(a),count:2});
      assert.equal(a.el("further").hidden,false);
      assert.match(a.el("further").querySelector("b").textContent,/つながった/);
    }
    assert.match(spoken(a)[1],/息|一瞬/);
  }
});

test("同じ報告だけでは毎回満点にせず、別の問いに答えたときだけもう一往復になる",async()=>{
  for(let i=0;i<3;i++){
    const a=open({rememberChats:true},i);a.fixedReplies();
    await play([song],{app:a});
    const w="この前の曲、今朝も聴いたよ！",replies=new Set();
    for(let k=0;k<3;k++){
      const {g}=await play([w],{app:home(a)});
      replies.add(spoken(a)[0]);
      assert.ok(g.met.returnTalk);
      assert.ok(k?g.total<100 && g.total>=90:g.total===100);
    }
    assert.equal(replies.size,3);
    for(let j=0;j<2;j++){
      start(home(a));await speak(a,[w]);
      await speak(a,[a.nextSay()[0]]);
      const g=await finish(a);assert.equal(g.depth.answers,2);
      assert.doesNotMatch(spoken(a)[1],/覚えとく|へぇ|もっと聞かせて/);
    }
  }
});

test("6つの話題を順に遊んでSを取る人は、同じ感想と返事を繰り返した人より遅れない",async()=>{
  const list=[["好きな色は？","青だよ"],["休みの日は何してる？","映画を観てるよ"],["今日の髪型、似合ってるね！","まっすぐだよ！"],
    ["手を振って！","見えてるよ！"],["明日テストだから応援して！","勉強だよ"],[song,"朝"]];
  for(const variety of [true,false,"other"]){
    const a=open();
    if(variety==="other") a.middleReplies(); else a.fixedReplies();
    for(let k=0;k<38;k++){
      const before=a.getRel("yui","").oshido;
      const [question,answer]=list[variety?k%6:5];
      start(k?home(a):a);await speak(a,[question]);
      const reply=spoken(a)[0];
      const follow=reply.includes("振り返して")?"私も手を振るね！":reply.includes("保証する")?"その言葉で元気が出たよ！":answer;
      await speak(a,[follow]);
      const g=await finish(a);
      assert.equal(g.rank,"S");
      assert.ok(a.getRel("yui","").oshido-before<=5);
    }
    assert.ok(a.getRel("yui","").oshido>=150);
  }
});

test("舞台裏の選択を受付と通話に引き継ぎ、別の質問では達成しない",async()=>{
  for(const correct of [false,true]){
    const a=atMax();await play(["ライブ前って何してる？"],{app:a});
    assert.equal(a.el("stageJump").hidden,false);
    pickStage(a,2);
    assert.match(a.el("retryNote").textContent,/ステージから何が見える/);
    assert.match(a.el("goQuick").textContent,/客席/);
    a.el("goQuick").click();
    assert.equal(a.state.challenge,"stage");
    assert.match(a.el("stageReminder").textContent,/ステージから何が見える/);
    await speak(a,[correct?"ステージから何が見える？":"好きな色は？"]);
    const g=await finish(a);
    assert.equal(g.met.stage,correct);
    assert.equal(a.albumOf("yui","").pages,correct?5:1);
    assert.equal(a.el("nextTip").innerHTML.includes("達成　客席"),correct);
    assert.equal(a.el("goalJump").hidden,false);
  }
});

test("通話をまたいだ舞台裏は続きとして紹介し、一通話の往復数は増やさない",async()=>{
  for(let index=0;index<3;index++){
    const a=atMax(index);
    for(const [question,answer] of [["ライブ前って何してる？","どうやって緊張をほぐしてるの？"],["ステージから何が見える？","目が合ったらどうする？"]]){
      if(a.screen()==="result") home(a);
      await play([question],{app:a});
      const {g}=await play([answer],{app:home(a)});
      assert.equal(g.depth.answers,0);assert.ok(g.newPage);
      assert.match(a.el("further").querySelector("b").textContent,/舞台裏の続き/);
      assert.ok(a.el("further").querySelector("blockquote").textContent.includes(answer));
    }
    assert.equal(a.albumOf(a.state.member.id,"").pages,15);
  }
});

const signalAsk="アンコールの合図は？";
test("断り、別のポーズ、複数のポーズでは合図が付かない。短い承諾なら待ち、話題変更で区切る",async()=>{
  for(const w of ["ピースできません","ピースは無理","ピースではなくてハート","今日はピースしないよ","ピース！ハート！手を振るね！"]){
    const a=atMax(0,false,63);
    const {g}=await play([signalAsk,w],{app:a,count:2});
    assert.equal(g.depth.answers,0,w);assert.equal(a.albumOf("yui","").signs,0,w);
    assert.match(spoken(a)[1],/ハート/);
  }
  for(const [words,signs] of [[["ピース！"],1],[["うん！","ピース！"],1],[["もう一回！","ピース！"],1],[["無理","ハート！"],2],[["好きな色は？","ピース！"],0]]){
    const a=atMax(0,false,63);
    await play([signalAsk,...words],{app:a,count:3});
    assert.equal(a.albumOf("yui","").signs,signs,words.join("/"));
  }
});

test("合図の順番は普通の通話を挟んでも固定されない。次の目標も変わる",async()=>{
  const a=atMax(0,false,63,7),goals=new Set();
  for(let i=0;i<6;i++){
    if(i) for(let j=0;j<2;j++) await play([song],{app:home(a)});
    const {g}=await play([signalAsk,["ピース！","ハート！","手を振るね！"][i%3]],{app:i?home(a):a,count:2});
    assert.equal(a.state.beats[1].response.sign,i%3);
    goals.add(g.next);
  }
  assert.equal(goals.size,3);
  for(const [word,id] of [["最後に一緒にピースして！","request"],["今度のライブでハートを作りたい！","future"],["最近、ダンスを練習してるんだ","share"]]){
    assert.ok((await play([word],{app:home(a)})).g.met[id]);
  }
});

test("推しごとに3つの思い出と4つの合図。前の合図に触れ、12通りそろうと役割が変わる",async()=>{
  const openings=new Set();
  for(let i=0;i<3;i++){
    const a=atMax(i,true,63,7),id=a.state.member.id;
    for(const p of a.DUETS[i]){
      for(const w of ["ピース！","ハート！","手を振るね！","せーの！"]){
        if(a.screen()==="result") home(a);
        const {g}=await play([p[1],w],{app:a,count:2});
        assert.equal(a.state.beats[1].response.performed,a.DUETS[i].indexOf(p));
        assert.ok(g.met.catch);
        if(w==="ハート！"){
          assert.match(spoken(a)[0],/前は「ピース」/);
          assert.equal(g.met.returnTalk,true);
        }
      }
    }
    assert.equal(a.REL[id+"\x01"].pairs,4095);
    assert.match(a.el("stageLine").innerHTML,/12通り達成/);
    assert.doesNotMatch(JSON.stringify(a.REL),/ハート|ピース|せーの|リズム|拍手|うさぎ/);
    for(const p of a.DUETS[i]){
      await play([p[1],"ハート！"],{app:home(a),count:2});
      assert.ok(!spoken(a)[0].includes(p[3]));
      openings.add(spoken(a)[0]);
    }
  }
  assert.equal(openings.size,9);
});

test("約束したときだけ次の「せーの」で応じる。記憶オフや約束を果たした後は持ち越さない",async()=>{
  for(let i=0;i<3;i++) for(const enabled of [true,false]){
    const a=atMax(i,enabled,63,7),p=a.DUETS[i][0];
    await play([p[1],"次も一緒にやろう！"],{app:a,count:2});
    assert.equal(spoken(a)[1].includes("約束"),enabled);
    const {g}=await play(["せーの！"],{app:home(a)});
    assert.equal(spoken(a)[0]===p[4],enabled);
    assert.equal(g.met.returnTalk,enabled);
    await play(["せーの！"],{app:home(a)});
    assert.notEqual(spoken(a)[0],p[4]);
  }
});

test("本番の流れとリハーサルでは選んだ舞台裏で再受付し、リハーサルの通話中だけ質問を隠す",async()=>{
  for(const mode of ["queue","rehearsal"]){
    const a=atMax();
    await play(["開演前のルーティンは？"],{app:a,mode,count:2});
    pickStage(a,2);
    assert.match(a.el(mode==="queue"?"retryNote":"prepGoal").textContent,/ステージから何が見える/);
    if(mode==="rehearsal") for(let i=0;i<3;i++) a.el("prepNext").click();
    else a.el("goQueue").click();
    if(!a.state.running) a.waitForCall();
    assert.equal(a.state.challenge,"stage");
    assert.equal(a.el("stageReminder").hidden,mode==="rehearsal");
    await speak(a,["ステージから何が見える？"]);
    const g=await finish(a);
    assert.ok(g.met.stage);
  }
});

test("選んだ思い出で遊んだときにだけ達成し、記憶を切ったら以前の合図を言わない",async()=>{
  for(const branch of [0,1]){
    const a=atMax(0,true,63,7);
    await play([a.DUETS[0][0][1],"ハート！"],{app:a,count:3});
    a.SETTINGS.rememberChats=false;
    pickStage(a,7);
    a.el("goQuick").click();
    await speak(a,[a.DUETS[0][branch][1],"ピース！"]);
    assert.doesNotMatch(spoken(a)[0],/前は|ハート/);
    const g=await finish(a);
    assert.equal(g.met.stage,branch===0);
    assert.equal(g.met.returnTalk,false);
  }
});

test("同じ短い返事なら表記や相づちでランクを上げない。強調を雑音にしない",async()=>{
  for(const [words,expected] of [
    [["何でもないよ"],70],[["なんでもないよ"],70],
    [["元気？","元気だよ"],87],[["元気？","うん、元気だよ"],87],
    [["休みの日は何してる？","寝る"],97],[["休みの日は何してる？","寝てる"],97],
    [["休みの日は何してる？","本を読む"],97],[["休みの日は何してる？","読書"],97]
  ]){
    const a=open();a.fixedReplies();
    assert.equal((await play(words,{app:a,count:2})).g.total,expected,words.join("/"));
  }
  for(const text of ["大好き大好き","大好き、大好き！"]){
    const {g}=await play([text]);
    assert.ok(g.total>=76 && g.total<=85);
  }
  for(let i=0;i<3;i++){
    const scores=new Set();
    for(const end of ["またね","じゃあね","また会おう"]){
      const a=open({},i);a.fixedReplies();
      const {g}=await play([song,"朝だよ、"+end],{app:a,count:2});
      scores.add(g.total);
    }
    assert.equal(scores.size,1);
  }
});

test("同じ報告の言い換えと一言の同意では満点に戻らない。二択に答えると会話が続く",async()=>{
  for(const answer of ["うん！","そうなんだ","イヤホンだよ！","両方！"]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play([song],{app:a});
    await play(["この前の曲、今朝も聴いたよ！"],{app:home(a)});
    const {g}=await play(["あの曲、今朝も聴きました",answer],{app:home(a),count:2});
    assert.match(spoken(a)[0],/イヤホン派/);
    if(["うん！","そうなんだ"].includes(answer)) assert.ok(g.total<=92);
    else assert.ok(g.depth.answers>=2 && g.total>92);
  }
});

test("クイズの否定・訂正・二択・聞き直し・お別れ・別のお願い",async()=>{
  for(const [word,win,again,topic] of [
    ["ピンクだよ、またね",1,false,/またね/],["赤じゃなくてピンクだよ",1],
    ["ピンクでも赤でもない",0],["ピンクではございません",0],["ピンクなわけない",0],
    ["ピンクと赤",1,true,/どっち/],["もう一回！",1,true,/好きな色/],
    ["明日試験だから応援して！",0,false,/フレー|応援|がんば/],["今度のライブ楽しみ！",0,false,/ライブ/]
  ]){
    const a=open();a.fixedReplies();
    await play(["好きな色は？"],{app:a});
    await play(["好きな色は？","青だよ",word,...(again?["ピンク"]:[])],{app:home(a),count:4,mode:"queue"});
    assert.equal(a.state.quizOk,win,word);
    if(topic){ assert.match(spoken(a)[2],topic); assert.ok(!a.state.beats[2].response.quizMiss); }
  }
});

test("本人の色を直前の会話から選ぶ。否定を覚えず、自分から言った色・訂正・同じ色を覚える",async()=>{
  for(const [words,color] of [[["好きな色は？","緑が苦手"],""],[["私は青が好きだよ"],"青"],[["好きな色は？","同じ色！"],"ピンク"]]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play(words,{app:a,count:2});
    if(!color) assert.doesNotMatch(spoken(a)[1],/緑なんだ|覚えとく/);
    await play(["私の好きな色は？","今は赤が好き！"],{app:home(a),count:2});
    if(color) assert.ok(spoken(a)[0].includes(color));
    else assert.doesNotMatch(spoken(a)[0],/緑/);
    await play(["私の好きな色は何だった？"],{app:home(a)});
    assert.match(spoken(a)[0],/赤/);
    assert.doesNotMatch(JSON.stringify(a.REL),/青|緑|ピンク|赤/);
  }
});

test("前回の体験にない映画やカフェを作らず、記憶オフでは冒頭で覚えていると言わない",async()=>{
  for(const word of ["映画は観ない","カフェじゃない"]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play(["休みの日は何してる？",word],{app:a,count:2});
    assert.doesNotMatch(spoken(a)[1],/どんな話|何を頼む/);
    const {g}=await play(["この前の映画、面白かったよ！"],{app:home(a)});
    assert.equal(g.met.returnTalk,false);
  }
  const {a}=await play(["前回のこと覚えてる？"]);
  assert.doesNotMatch(spoken(a)[0],/覚えてる|もちろん|忘れない/);
});

test("試験の希望、友人の報告、本人の合格、待った次の報告を分けて応じる",async()=>{
  for(const [word,done] of [["試験に合格できたら嬉しい",false],["試験に合格できるといいな",false],
    ["試験は無事合格！",true],["友達が試験に受かったよ",false],["試験に受かったか分からない",false]]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play(["明日試験だから応援して！"],{app:a});
    const {g}=await play([word],{app:home(a)});
    assert.equal(g.met.returnTalk,done,word);
    if(done) assert.match(spoken(a)[0],/おめでとう/);
    else if(!word.startsWith("友達")){
      assert.doesNotMatch(spoken(a)[0],/おめでとう/);
      assert.ok((await play(["試験に受かったよ！"],{app:home(a)})).g.met.returnTalk);
    }
  }
});

test("曲と映画の両方を覚え、主人公の話を本人の悩みと取り違えない",async()=>{
  const words=["この前の映画、面白かったよ！","この前の曲、今朝も聴きました"];
  for(const order of [words,words.slice().reverse()]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play([song,"朝だよ","休みの日は何してる？","映画を観てるよ"],{app:a,count:4});
    await play(order,{app:home(a),count:2});
    assert.ok(a.state.beats.every(b=>b.response.reunion));
  }
  for(const w of ["主人公が泣いたところ","別れのシーン","ハッピーエンド"]){
    const a=open({rememberChats:true});a.fixedReplies();
    await play(["休みの日は何してる？","映画を観てるよ"],{app:a,count:2});
    const {g}=await play([words[0],w],{app:home(a),count:2});
    assert.match(spoken(a)[1],/場面/);
    assert.equal(g.depth.answers,2,w);
  }
});

test("返事が前の話と矛盾するとき、共通の単語だけでつながったとしない",async()=>{
  for(const [prev,next,good,bad] of [
    [["好きな色は？","青だよ"],"私の好きな色は？","青だね！",["青じゃないよね、ピンク！","青なのは私の服だよ。","青か緑かな？"]],
    [["明日試験だから応援して！"],"試験に合格したよ！","よかったね！頑張ってたもんね！",["合格できなかったんだね。","不合格だったんだね。"]],
    [[song],"この前の曲、今朝も聴いたよ！","また聴いてくれたんだね！",["初耳だけど、歌詞は好き？","あの曲、初めて知ったよ！"]]
  ]){
    const a=open({rememberChats:true});a.fixedReplies();await play(prev,{app:a,count:3});
    start(home(a));
    assert.ok(a.acknowledgedStory(next,good));
    for(const r of bad) assert.ok(!a.acknowledgedStory(next,r),r);
    await speak(a,[next]);await finish(a);
  }
});

test("ポーズの直後、否定疑問の誘い、指定した合図、当日の練習。取り消した約束と別の予定は除く",async()=>{
  for(const [words,move,valid] of [
    [["ハート！","次も一緒に！"],3,true],[["また一緒にやろう！"],3,true],[["次も一緒にやらない？"],3,true],
    [["次も一緒にハート！"],1,true],[["次も一緒に！","やっぱり次はハート！"],1,true],
    [["次も一緒に！","せーの！"],3,true],[["次も一緒に！","やっぱりやめよう"],3,false],
    [["次も一緒にライブ行きたい"],3,false]
  ]){
    const a=atMax(0,true,63,7),p=a.DUETS[0][0];
    await play([p[1],...words],{app:a,count:3});
    assert.equal(a.el("promiseHint").hidden,!valid,words.join("/"));
    if(words.at(-1).includes("やめ")) assert.match(spoken(a).at(-1),/約束はなし/);
    const {g}=await play([move===1?"ハート！":"せーの！"],{app:home(a)});
    assert.equal(g.met.returnTalk,valid);
    assert.equal(a.state.beats[0].response.performed,valid?0:undefined);
    assert.ok(g.total>0);
  }
  const a=atMax(0,true,63,7);
  await play([a.DUETS[0][0][1],"次も一緒に！"],{app:a,count:2});
  a.el("rememberToggle").click();
  assert.equal(a.el("promiseHint").hidden,true);
  assert.ok(!(await play(["せーの！"],{app:home(a)})).g.met.returnTalk);
});

test("今の動作だけが印になる。聞き直しや同意では待ち、お別れを勝手に手振りにしない",async()=>{
  for(const w of ["せーのって何？","せーのは苦手","さっきピースしてたね","次はピースにしよう","ばいばい"]){
    const a=atMax(0,true,63,7);
    const {g}=await play([a.DUETS[0][0][1],w],{app:a,count:2});
    assert.equal(a.REL["yui\x01"].pairs||0,0,w);
    if(w==="ばいばい") assert.ok(g.met.bye);
  }
  for(const w of ["うん！","もう一回！"]){
    const a=atMax(0,true,63,7);
    await play([a.DUETS[0][0][1],w,"ハート！"],{app:a,count:3});
    assert.equal(a.REL["yui\x01"].pairs,2);
  }
});

test("3人ともおすすめの順に12種類を獲得。完走後は3場面で合図とアドリブが異なる",async()=>{
  for(let i=0;i<3;i++) for(const remember of [true,false]){
    const a=atMax(i,remember,63,7),m=a.state.member;
    const calls=new Set(),endings=new Set();
    for(let n=0;n<18;n++){
      if(n)home(a);
      const book=a.albumOf(m.id,"");
      const k=a.stageNext(book,book,m,"")-7;
      assert.ok(k>=0&&k<3);
      start(a,"quick",2);await speak(a,[a.DUETS[i][k][1]]);
      const opening=spoken(a)[0],list=a.nextSay();
      const style=n>=15?1:0;
      await speak(a,[list[0]]);
      const b=a.state.beats.at(-1).response;
      assert.equal(b.performed,k);
      if(n<12)calls.add(k+"/"+b.paired);
      else{
        assert.match(opening,/から/);
        if(!remember)assert.doesNotMatch(opening,/前は/);
        assert.equal(b.duetStyle,style);
        endings.add(k+"/"+b.duetStyle);
      }
      await finish(a);
      if(n===11)assert.match(a.el("encoreBadge").innerHTML,/完走/);
      if(n===17)assert.match(a.el("encoreBadge").innerHTML,/6 \/ 6/);
    }
    assert.equal(calls.size,12);
    assert.equal(endings.size,6);
    assert.equal(a.REL[m.id+"\x01"].pairs,4095);
    assert.equal(a.REL[m.id+"\x01"].curtain,63);
    if(!remember)assert.equal(a.getMem(m.id,""),null);
  }
});

test("最後の印を質問より前に案内し、モード切替で目標が消えず、自分で外せる",async()=>{
  const a=atMax(0,true,63,7);
  a.REL["yui\x01"].pairs=4091;
  await play([song],{app:a});
  assert.match(a.el("stageLine").innerHTML,/あと1つ.*手を振るね/);
  pickStage(a,7);
  assert.match(a.el("retryNote").textContent,/手を振るね.*候補.*声か文字/);
  a.el("chooseEvent").click();assert.match(a.el("retryNote").textContent,/右足/);
  a.el("chooseQuick").click();assert.match(a.el("retryNote").textContent,/右足/);
  a.el("clearStage").click();assert.equal(a.el("retryNote").hidden,true);
});

test("入力のヒントは送信せず、リハーサルには表示しない。メニューで時計が止まるのはすぐ話すだけ",async()=>{
  for(const mode of ["quick","queue","rehearsal"]){
    const a=open();start(a,mode,4);
    await speak(a,["好きな色は？"]);
    const e=a.el;
    e("talkInput").value="青だ";
    e("typeHint").click();
    assert.equal(e("typingClue").hidden,mode==="rehearsal");
    assert.equal(e("talkInput").value,"青だ");
    assert.equal(a.state.exchanges,1);
    e("talkInput").value="";
    e("moreBtn").click();const before=a.state.endAt;
    a.go(1900);
    assert.equal(a.state.endAt-before>1500,mode==="quick",mode);
    e("closeMore").click();
    assert.equal(a.state.readingMenu,false);
    await finish(a);
  }
});

test("共有文の確認中は送らず、リンクを外すと会話もURLもない。次に開くとリンクあり",async()=>{
  const {a}=await play(["新曲の歌詞で元気が出たよ"],{mode:"queue",count:2});
  const e=a.el;let shared="";
  a.sandbox.navigator.share=async({text})=>{shared=text;};
  e("shareBtn").click();
  assert.equal(shared,"");assert.match(e("previewMessage").textContent,/https:\/\/meegri\.vercel\.app\//);
  e("includeURL").checked=false;e("includeURL").onchange();
  e("previewConfirm").click();await tick();
  assert.match(shared,/meegri/);assert.doesNotMatch(shared,/https|歌詞/);
  e("shareBtn").click();assert.equal(e("includeURL").checked,true);
  e("previewClose").click();
});
