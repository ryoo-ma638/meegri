// 設定と再訪の確認。保存先と応答はメモリ上の仮のものだけを使う。
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-app");
const tick = () => new Promise(resolve=>setImmediate(resolve));
function open(settings={}, records=new Map()) {
  const sent=[];
  const app=load.practice(["parseName","getMem","getRel","goBack","topModal","submitText","selectMember","quickFeedback","screen:()=>screenNow"],{
    localStorage:{
      getItem:k=>records.get(k)??null,
      setItem:(k,v)=>records.set(k,String(v)),
      removeItem:k=>records.delete(k)
    },
    fetch:async(url,opt)=>{
      const body=JSON.parse(opt.body); sent.push(body);
      return {ok:true,json:async()=>body.mode==="evaluate"?{score:81}:{reply:"会えてうれしいよ",emotion:"happy",aff:4,mood:3}};
    }
  },{mic:false,...settings});
  app.nameAs=raw=>{app.el("nickname").value=raw; app.el("nickname").oninput();};
  app.say=async(text,chip=false)=>{
    app.submitText(text,chip); await tick(); app.go(2000); await tick();
    assert.equal(app.state.busy,false);
  };
  app.end=async()=>{
    app.el("byeBtn").click(); app.go(3500); await tick();
    assert.equal(app.screen(),"result");
  };
  return Object.assign(app,{records,sent});
}

test("すぐ話すは開いたときだけ採点。記録、推し度、通信の回数を増やさない", async()=>{
  const a=open({aiConsent:true});
  a.quick(1); await a.say("こんにちは",true); await a.end();
  const box=a.el("quickScore"), grade=a.el("quickGrade");
  assert.equal(box.hidden,false); assert.equal(grade.innerHTML,"");
  const snapshot=JSON.stringify([...a.records]);
  for(const visible of [true,false,true]){
    box.open=visible; box.ontoggle();
    assert.match(grade.innerHTML,/ランク/);
    assert.ok(+grade.innerHTML.match(/(\d+) \/ 100点/)[1]<=75);
    assert.equal(JSON.stringify([...a.records]),snapshot);
    assert.equal(a.sent.length,1); assert.equal(a.state.result,null);
  }
  a.el("toHome").click(); a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click();
  a.waitForCall(); await a.say("また会えたね"); a.go(14000); await tick();
  assert.equal(box.hidden,true); assert.equal(grade.innerHTML,"");
  assert.equal(a.state.result.total,81);
});

test("表示済みの会話だけで採点する。最後に声が届いた場合は自動加点しない",async()=>{
  const a=open({saveRecords:false});
  a.quick(1); await a.say("ライブを見たよ");
  a.el("talkInput").value="途中の下書き"; a.go(14000);
  assert.equal(a.el("memoryChoice").hidden,true);
  const grade=a.quickFeedback(a.state);
  assert.match(grade,/時間配分　5 \/ 15点/);
  assert.doesNotMatch(grade,/途中の下書き/);
  assert.doesNotMatch(a.quickFeedback({...a.state,sentAtZero:true}),/ランク/);
});

test("台本の初回は選ぶまで保存せず、次の起動から同じ推しと名前でだけ記憶する",async()=>{
  const a=open(); a.nameAs("そら（今日誕生日）"); a.quick(1); await a.say("こんにちは"); await a.end();
  assert.equal(a.el("memoryChoice").hidden,false);
  assert.equal(a.getMem("yui","そら"),null);
  assert.match(a.state.turns[1].text,/誕生日/);
  a.el("memoryYes").click();
  const first=a.getMem("yui","そら").lines;
  assert.equal(first.length,2); assert.equal(first[0].text,"こんにちは");
  assert.equal(a.SETTINGS.lastName,"そら");
  const b=open({aiConsent:true},a.records);
  assert.equal(b.el("nickname").value,"そら"); assert.ok(b.state.useMemory);
  b.nameAs("べつの名前"); assert.ok(!b.state.useMemory);
  b.nameAs("そら（ライブ）"); b.selectMember(b.MEMBERS[1],false); assert.ok(!b.state.useMemory);
  b.selectMember(b.MEMBERS[0],false); b.quick(1);
  await b.say("今度のライブが楽しみ");
  assert.equal(b.sent[0].memory[0].text,"こんにちは");
  assert.equal(b.sent[0].purpose,"ライブ"); assert.doesNotMatch(b.sent[0].nickname,/ライブ/);
  await b.end();
  assert.equal(b.el("memoryChoice").hidden,true); assert.equal(b.state.rememberOn,true);
  assert.equal(b.getMem("yui","そら").lines[0].text,"今度のライブが楽しみ");
  b.el("rememberToggle").click();
  assert.equal(b.getMem("yui","そら").lines[0].text,"こんにちは");
  assert.equal(b.SETTINGS.rememberChats,true);
});

test("覚えないを選べば次回も再質問しない。記録か記憶がオフなら以前の会話をAIにも送らない",async()=>{
  const a=open(); a.nameAs("そら"); a.quick(1); await a.say("会えてうれしい"); await a.end(); a.el("memoryNo").click();
  const b=open({},a.records); b.quick(1); await b.say("ありがとう"); await b.end();
  assert.ok(b.el("memoryChoice").hidden); assert.equal(b.getMem("yui","そら"),null);
  b.el("toHome").click(); b.el("homeSettings").click(); b.el("memorySetting").click(); b.el("setClose").click();
  b.quick(1); await b.say("新曲を聴いたよ"); await b.end();
  for(const toggle of ["saveRecToggle","memorySetting","memToggle"]){
    const c=open({aiConsent:true},new Map(b.records));
    assert.equal(c.state.useMemory,true);
    if(toggle==="memToggle"){
      c.el("goTalk").click(); c.el("changePass").click(); c.el(toggle).click(); c.el("passDone").click(); c.el("goQuick").click();
    }else{
      c.el("homeSettings").click(); c.el(toggle).click(); c.el("setClose").click(); c.quick(1);
    }
    assert.equal(c.state.memory,null); await c.say("今日はどう？");
    assert.equal(c.sent[0].memory,null); await c.end();
    if(toggle!=="memToggle") assert.equal(c.getMem("yui","そら").lines[0].text,"新曲を聴いたよ");
  }
});

test("記憶は直近6往復まで。返答を待たずに終えた回で前の会話を上書きしない",async()=>{
  const a=open({rememberChats:true}); a.nameAs("そら"); a.quick(10);
  for(let n=1;n<=7;n++) await a.say("ライブの話をしよう"+n);
  await a.end(); const prev=a.getMem("yui","そら").lines;
  assert.equal(prev.length,12); assert.equal(prev[0].text,"ライブの話をしよう2");
  a.el("toHome").click(); a.quick(1); a.submitText("まだ返事がない"); await a.end();
  assert.equal(a.getMem("yui","そら").lines,prev);
  assert.match(a.el("memoryStatus").textContent,/更新していません/);
});

test("括弧は全角・半角、従来のスラッシュにも対応。第一声の希望は今回だけ",()=>{
  const a=open({idolFirst:true});
  for(const input of ["そら（初参加）","そら (初参加)","そら / 初参加","そら／初参加"]){
    const p=a.parseName(input); assert.equal(p.name,"そら"); assert.equal(p.purpose,"初参加");
  }
  a.nameAs("そら（自分から話します）"); a.quick(1); a.go(5000);
  assert.equal(a.state.log.length,0); assert.equal(a.SETTINGS.idolFirst,true);
  const b=open(); b.nameAs("そら(釣ってください)"); b.quick(1); b.go(3100);
  assert.match(b.state.log[0].text,/目が合ったら/);
});

test("リハーサルで名前を変えたときは記憶と話題を確認でき、推しの第一声は待つ",async()=>{
  const a=open({rememberChats:true}); a.nameAs("そら"); a.quick(1); await a.say("こんにちは"); await a.end();
  a.el("toHome").click(); a.nameAs("別の名前"); a.el(".mode-opener").click(); a.el("openRehearsal").click();
  a.el("prepNick").value="そら（先に話して）";
  a.el("prepNext").click(); a.el("prepNext").click();
  assert.equal(a.el("checkName").textContent,"そら"); assert.equal(a.el("checkTopic").textContent,"先に話して");
  assert.equal(a.el("prepMemory").hidden,false); a.el("prepMemory").click();
  a.el("prepNext").click(); a.waitForCall(); a.go(4000);
  assert.equal(a.state.memory,null); assert.equal(a.state.log.length,0);
});

test("設定から通話設定・リハーサル・AI利用確認を開いて戻ると、元の設定に戻る",()=>{
  const a=open();
  a.el("homeSettings").click();
  for(const key of ["deviceSettings","goRehearsal","aiToggle"]){
    a.el(key).click(); a.go(300); a.goBack(); a.go(300);
    assert.equal(a.topModal(),"setModal"); assert.ok(!a.el("setModal").inert);
  }
});

test("詳細設定で名前と自動送信を変更すると、ホームと参加券にも反映される",()=>{
  const a=open();
  a.el("goTalk").click(); a.el("changePass").click();
  a.el("passName").value="そら（初参加）"; a.el("passName").oninput();
  a.el("sendSetting").click(); a.el("passDone").click();
  assert.equal(a.el("nickname").value,"そら（初参加）");
  assert.match(a.el("purposeLine").textContent,/今回だけ　初参加/);
  assert.equal(a.el("autoSendToggle").getAttribute("aria-checked"),"true");
  a.el("autoSendToggle").click();
  assert.equal(a.el("sendSetting").getAttribute("aria-checked"),"false");
});

test("台本で前回の話を聞いたときは、保存した話題だけを短く返す",async()=>{
  const a=open({rememberChats:true}); a.nameAs("そら"); a.quick(1);
  await a.say("ライブの席はすごく近かったよ"); await a.end();
  a.el("toHome").click(); a.quick(1); await a.say("前回何の話したっけ？");
  assert.match(a.state.turns[1].text,/ライブ/);
  assert.doesNotMatch(a.state.turns[1].text,/席はすごく/);
  assert.equal(a.sent.length,0);
});

test("ブラウザが保存を拒否したら、保存できたと表示しない",async()=>{
  const a=open(); a.quick(1); await a.say("はじめまして"); await a.end();
  a.sandbox.localStorage.setItem=()=>{throw Error("保存不可");};
  a.el("memoryYes").click();
  assert.equal(a.state.rememberOn,false);
  assert.match(a.el("memoryStatus").textContent,/保存できません/);
  assert.equal(a.el("memoryChoice").hidden,false);
});
