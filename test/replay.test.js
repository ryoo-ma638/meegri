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
  if(retry) e("retry").click();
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

test("推し度は返事前の退出で増えず、1枚の体験談でも上限。達成済みの二つの目標に戻らない",async()=>{
  const a=open();start(a);a.submitText("こんにちは");await finish(a);
  assert.equal(a.getRel("yui","").oshido,0);
  const b=open();const goals=new Set();
  for(let i=0;i<4;i++){
    const {g}=await play([song,morning,bye],{app:b,retry:i>0});
    assert.equal(g.total,100);assert.equal(g.met[g.next],false);
    assert.notEqual(g.next,b.state.challenge); goals.add(g.next);
    if(i===0) assert.equal(b.getRel("yui","").oshido,4);
  }
  assert.ok(goals.size>=3);assert.equal(b.getRel("yui","").oshido,10);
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
  a.el("retry").click();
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
