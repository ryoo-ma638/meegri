// ブラウザの保存先、日付と応答だけを差し替える。実際の通話・通信・保存先は使わない。
const test=require("node:test");
const assert=require("node:assert/strict");
const load=require("./load-app");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const DAY=24*60*60*1000, song="新曲の歌詞に励まされたよ";
function open(settings={},records=new Map()){
  let time=new Date(2027,0,2,12).getTime();
  class Clock extends Date{
    constructor(...args){ super(...(args.length?args:[time])); }
    static now(){ return time; }
  }
  const events={}, sent=[];
  const a=load.practice(["submitText","getMem","pkey","getRel","relAddSession","syncOtherTab","today","recordPlay","updateHomeInfo",
    "goalsDone","savePlay","lvNow","setStage","memPreview","knownNotes","NOTES","takeNote","previousTopic","aiReply",
    "play:()=>PLAY","dex:()=>DEX","best:()=>BEST","screen:()=>screenNow"],{
    Date:Clock,window:{addEventListener(name,fn){events[name]=fn;}},
    localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)},
    fetch:async(url,opt)=>{
      sent.push(JSON.parse(opt.body));
      return {ok:true,json:async()=>({reply:"そうだね",emotion:"happy",aff:4,mood:3})};
    }
  },{mic:false,cam:false,rememberChats:false,...settings});
  a.rename=name=>{a.el("nickname").value=name; a.el("nickname").oninput();};
  a.say=async(text=song)=>{a.submitText(text,false); await tick(); a.go(2000); await tick();};
  a.finish=async()=>{
    if(a.state.free) a.el("byeBtn").click();
    a.go(a.state.durationMs+4000); await tick();
    assert.equal(a.screen(),"result");
  };
  a.round=async()=>{
    a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click();
    a.waitForCall(); await a.say(); await a.finish();
    return a.state.result;
  };
  return Object.assign(a,{events,sent,records,advance:days=>{ time+=days*DAY; }});
}

test("開いたまま30日後に復帰した時も、復帰せず34日後に開始した時も、期限切れの会話を使わない",async()=>{
  for(const resume of [true,false]){
    const a=open({rememberChats:true});
    a.rename("そら"); a.quick(1); await a.say("ライブが楽しみ"); await a.finish();
    a.el("toHome").click();
    const key=a.pkey("yui","そら");
    assert.ok(a.state.useMemory);
    a.advance(29); assert.ok(a.getMem("yui","そら"));
    a.advance(resume?1:5);
    assert.equal(a.getMem("yui","そら"),null); assert.equal(a.memPreview(key),"");
    if(resume){
      a.events.pageshow();
      assert.equal(a.state.useMemory,false); assert.equal(a.el("memToggle").style.display,"none");
      assert.doesNotMatch(a.el("quickLabel").textContent,/続き/);
    }
    a.quick(1);
    assert.equal(a.state.memory,null); assert.equal(a.state.useMemory,false);
    assert.equal(JSON.parse(a.records.get("meegri_mem_v1"))[key],undefined);
    assert.equal(a.getRel("yui","そら").sessions,1);
    await a.say("前回何の話したっけ？");
    assert.doesNotMatch(a.state.turns[1].text,/ライブ/);
  }
});

test("通話中の期限切れも台本と仮の送信内容の両方に反映し、削除の保存に失敗しても再利用しない",async()=>{
  const a=open({rememberChats:true,aiConsent:true});
  a.quick(1); await a.say("ライブが楽しみ"); await a.finish();
  a.el("toHome").click(); a.quick(1);
  assert.ok(a.state.memory);
  a.advance(34);
  a.sandbox.localStorage.setItem=()=>{throw Error("保存不可");};
  assert.doesNotMatch(a.previousTopic("前回何の話したっけ？",a.state.member).text,/ライブ/);
  await a.aiReply("こんにちは",a.state.member);
  assert.equal(a.sent.at(-1).user,"こんにちは"); assert.equal(a.sent.at(-1).memory,null);
  assert.equal(a.state.memory,null); assert.equal(a.state.useMemory,false);
});

test("保存の拒否・書き込みの無視を検出し、未保存の自己ベスト・図鑑・推し度・来場特典を獲得扱いにしない",async()=>{
  for(const reject of [()=>{throw Error("保存不可");},()=>{}]){
    const a=open();
    a.sandbox.localStorage.setItem=reject;
    const result=await a.round();
    assert.ok(result.total>0); assert.equal(result.gift.length,0);
    assert.equal(result.isNewBest,false); assert.equal(result.wasNew,false);
    assert.equal(a.el("earned").hidden,true); assert.doesNotMatch(a.el("bestLine").innerHTML,/はじめての記録|自己ベスト更新/);
    assert.equal(a.el("recordStatus").hidden,false);
    assert.match(a.el("recordStatus").textContent,/自己ベスト.*図鑑.*推し度.*スタンプ.*保存できません/);
    assert.equal(a.best().yui,undefined); assert.equal(a.dex()[result.eid],undefined);
    assert.equal(a.getRel("yui","").sessions,0); assert.equal(a.play().days.length,0);
    a.el("toHome").click();
    assert.equal(a.el("homeDayCount").textContent,"0/3");
  }
});

test("図鑑だけ失敗した時はほかの記録を残し、次の成功時に警告と失敗分を持ち越さない",async()=>{
  const a=open(), write=a.sandbox.localStorage.setItem;
  a.sandbox.localStorage.setItem=(key,value)=>{ if(key!=="meegri_dex_v1") write(key,value); };
  const first=await a.round();
  assert.match(a.el("recordStatus").textContent,/^図鑑を保存できません/);
  assert.ok(a.best().yui); assert.equal(a.play().days.length,1); assert.equal(a.getRel("yui","").sessions,1);
  assert.doesNotMatch(first.gift.join(""),/図鑑 1\//); assert.equal(a.play().ends?.[first.eid],undefined);
  a.sandbox.localStorage.setItem=write;
  a.el("toHome").click(); const second=await a.round();
  assert.equal(a.el("recordStatus").hidden,true); assert.equal(a.dex()[second.eid],1);
});

test("すぐ話すで推し度とノートだけ保存に失敗したら、スタンプは残して警告する",async()=>{
  const a=open(),write=a.sandbox.localStorage.setItem;
  a.sandbox.localStorage.setItem=(key,value)=>{ if(!/_(rel|note)_/.test(key)) write(key,value); };
  a.quick(1); a.takeNote(a.NOTES.yui[0].key,a.state.member); await a.say(); await a.finish();
  assert.match(a.el("recordStatus").textContent,/^推し度・推しノートを保存できません/);
  assert.equal(a.getRel("yui","").sessions,0); assert.equal(a.knownNotes("yui").length,0);
  assert.equal(a.play().days.length,1);
});

test("名前なしは呼び方と名前の表示を案内せず、Lv.6で専用のステージ表示になる。名前別の記録は独立",async()=>{
  for(const [start,lv,gift] of [[9,2,/再会/],[24,3,/手ぶり/],[49,4,/ひみつ/],[149,6,/ずっと一緒/]]){
    const a=open();
    assert.match(a.el("homeTitle").textContent,/推し度は名前別/);
    a.relAddSession("yui","",start);
    const r=await a.round();
    assert.equal(a.lvNow(),lv);
    for(const html of [r.oshi,r.gift.join("")]){
      const text=html.replace(/<[^>]+>/g,"");
      assert.match(text,gift); assert.doesNotMatch(text,/「くん」|「ちゃん」|「先輩」|「っち」|あなたの名前/);
    }
    if(lv===6){
      let word="";
      a.sandbox.drawLed=(id,t)=>{word=t;}; a.state.lv=lv; a.setStage(); assert.match(word,/ずっと一緒/);
    }
    a.el("toHome").click(); a.rename("そら");
    assert.equal(a.getRel("yui","そら").oshido,0);
    assert.ok(a.getRel("yui","").oshido>start);
  }
  const a=open(); a.rename("そら"); a.relAddSession("yui","そら",9);
  assert.match((await a.round()).oshi.replace(/<[^>]+>/g,""),/「くん」「ちゃん」呼び/);
});

test("日付が変わったら、復帰・目標を開く・閉じるの各操作でホームの数字が今日にそろう",()=>{
  for(const step of ["focus","open","close","pageshow"]){
    const a=open(); a.state.exchanges=1; a.recordPlay(80); a.updateHomeInfo();
    assert.notEqual(a.el("homeDayCount").textContent,"0/3");
    if(step==="close" || step==="pageshow") a.el("homeDay").click();
    a.advance(1);
    if(step==="open") a.el("homeDay").click();
    else if(step==="close") a.el("dayDone").click();
    else a.events[step]();
    assert.equal(a.el("homeDayCount").textContent,"0/3",step);
    if(step==="pageshow" || step==="open") assert.doesNotMatch(a.el("dayGoals").innerHTML,/class="done"/);
  }
});

test("スタンプは10日まで1ページ。11日目は過去の金のふちを見返せて、開き直すと最新ページ",()=>{
  const a=open();
  for(let i=0;i<10;i++){ a.recordPlay(0); a.advance(1); }
  a.play().days[0].g=1; a.savePlay();
  a.el("homeDay").click(); assert.equal(a.el("stampNav").hidden,true);
  a.el("dayDone").click(); a.go(500); a.recordPlay(0); a.el("homeDay").click();
  const latest=a.el("dayStamps").innerHTML;
  assert.equal(a.el("stampNav").hidden,false); assert.equal(a.el("stampNext").disabled,true);
  assert.doesNotMatch(latest,/gold/); assert.match(latest,/1\/12/);
  a.el("stampPrev").click();
  assert.match(a.el("dayStamps").innerHTML,/on gold/); assert.match(a.el("dayStamps").innerHTML,/1\/2/);
  assert.equal(a.el("stampPrev").disabled,true); assert.equal(a.el("stampRange").textContent,"1〜10日目");
  a.el("stampNext").click(); assert.equal(a.el("dayStamps").innerHTML,latest);
  a.el("stampPrev").click(); a.el("dayDone").click(); a.go(500); a.el("homeDay").click();
  assert.equal(a.el("dayStamps").innerHTML,latest);
});

test("保存先を読めない時は、本人が記録をオフにしたと案内しない",async()=>{
  const a=open();
  a.sandbox.localStorage.getItem=()=>{throw Error("保存先にアクセスできない");};
  const result=await a.round();
  assert.equal(result.save,false);
  assert.match(a.el("recordStatus").textContent,/保存先を開けません/);
  assert.doesNotMatch(a.el("bestLine").innerHTML,/設定で記録をオフ/);
});

test("記憶を使わずに新しい会話を保存し、以前の会話が失効した後に取り消しても古い会話は復活しない",async()=>{
  const a=open({rememberChats:true});
  a.quick(1); await a.say("ライブが楽しみ"); await a.finish();
  a.el("toHome").click(); a.advance(29);
  a.el("memToggle").click(); a.quick(1); assert.equal(a.state.memory,null);
  await a.say("こんにちは"); await a.finish();
  assert.ok(a.state.prevMem); a.advance(2);
  a.el("rememberToggle").click();
  assert.equal(a.getMem("yui",""),null);
  assert.equal(JSON.parse(a.records.get("meegri_mem_v1"))[a.pkey("yui","")],undefined);
});
