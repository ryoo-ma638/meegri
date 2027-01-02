// 設定と再訪の確認。保存先と応答はメモリ上の仮のものだけを使う。
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-app");
const tick = () => new Promise(resolve=>setImmediate(resolve));
function open(settings={}, records=new Map()) {
  const sent=[];
  const app=load.practice(["parseName","getMem","getRel","deleteProfile","pkey","aiReply","aiEvaluate","closingFace","goBack","topModal","submitText","selectMember","quickFeedback","quickAssessment","syncOtherTab","screen:()=>screenNow"],{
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
    assert.equal(a.el("screen-result").classList.contains("scored"),visible);
    assert.equal(a.el("totalScore").textContent,a.quickAssessment(a.state).total);
    assert.equal(a.el("rank").textContent,a.quickAssessment(a.state).rank);
    assert.equal((grade.innerHTML.match(/class="rail"/g)||[]).length,5);
    assert.equal((grade.innerHTML.match(/aria-current="true"/g)||[]).length,1);
    assert.ok(+grade.innerHTML.match(/(\d+) \/ 100点/)[1]<=75);
    assert.equal(JSON.stringify([...a.records]),snapshot);
    assert.equal(a.sent.length,0); assert.equal(a.state.result,null);
  }
  a.el("toHome").click(); a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click();
  a.waitForCall(); await a.say("また会えたね"); a.go(14000); await tick();
  assert.equal(box.hidden,true); assert.equal(grade.innerHTML,"");
  assert.equal(a.state.result.total,a.state.result.grade.total);
  assert.equal(a.state.result.ev,null);
  a.el("askCoach").click(); await tick();
  assert.equal(a.state.result.ev.score,81);
});

test("表示済みの会話だけで採点する。最後に声が届いた場合は自動加点しない",async()=>{
  const a=open({saveRecords:false});
  a.quick(1); await a.say("ライブを見たよ");
  a.el("talkInput").value="途中の下書き"; a.go(14000);
  assert.equal(a.el("memoryChoice").hidden,true);
  const grade=a.quickFeedback(a.state);
  assert.equal(a.quickAssessment(a.state).rows.find(x=>x.title==="時間配分").score,5);
  assert.match(grade.replace(/<[^>]+>/g,""),/時間配分5 \/ 15点/);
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

test("閉じ忘れや末尾の記号があっても、参加券、仮の送信先、保存名で話題を分ける",async()=>{
  for(const raw of ["そら（誕生日）！","そら(誕生日) !?","そら（誕生日","そら(誕生日"]){
    const a=open({aiConsent:true});
    a.nameAs(raw); a.el("goTalk").click();
    assert.match(a.el("purposeLine").textContent,/呼び名　そら\n今回だけ　誕生日/);
    assert.equal(a.el("purposeLine").textContent.includes("閉じ括弧"),raw.endsWith("誕生日"));
    a.el("goQuick").click(); await a.say("今日の衣装すごく好き"); await a.end();
    assert.equal(a.sent[0].nickname,"そら"); assert.equal(a.sent[0].purpose,"誕生日");
    assert.equal(a.SETTINGS.lastName,"そら");
    assert.equal(a.getRel("yui","そら").sessions,1); assert.equal(a.getRel("yui",raw).sessions,0);
  }
});

test("名前を消すと、名前なしの推し度と初対面の判定だけを使う",()=>{
  for(const anonymous of [false,true]){
    const rel={"yui\u0001そら":{name:"そら",oshido:50,sessions:5}};
    if(anonymous) rel["yui\u0001"]={name:"",oshido:10,sessions:1};
    const a=open({},new Map([["meegri_rel_v1",JSON.stringify(rel)]]));
    a.nameAs("そら"); assert.match(a.el("homeRel").innerHTML,/Lv\.4/);
    a.nameAs(""); assert.doesNotMatch(a.el("homeRel").innerHTML,/Lv\.4/);
    assert.match(a.el("homeRel").innerHTML,anonymous?/Lv\.2/:/名前なしでは初めて/);
    a.quick(1);
    assert.equal(a.state.lv,anonymous?2:1); assert.equal(a.state.met,anonymous);
  }
});

test("採点を開いたときの変更ボタンは記憶の選択へ移動するだけで、選ばず再挑戦もできる",async()=>{
  for(const choose of [true,false]){
    const a=open(); a.quick(1); await a.say("こんにちは"); await a.end();
    const jump=a.el("memoryJump"), choice=a.el("memoryChoice"), score=a.el("quickScore");
    assert.ok(jump.hidden); score.open=true; score.ontoggle(); assert.ok(!jump.hidden);
    if(choose){
      let focused=false, scrolled=false;
      choice.focus=()=>focused=true; choice.scrollIntoView=()=>scrolled=true;
      jump.click();
      assert.ok(focused && scrolled && !choice.hidden && !score.open && jump.hidden);
      assert.equal(a.SETTINGS.rememberChats,undefined); assert.equal(a.getMem("yui",""),null);
      a.el("memoryYes").click(); score.open=true; score.ontoggle();
      assert.ok(jump.hidden); assert.ok(a.getMem("yui",""));
    }else{
      a.el("retry").click(); assert.ok(a.el("practiceModes").open);
      assert.equal(a.SETTINGS.rememberChats,undefined); assert.equal(a.getMem("yui",""),null);
    }
  }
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

test("最後の声だけの回と未送信の回は区別し、点数・ランクを出さない",()=>{
  const a=open();
  for(const sentAtZero of [true,false]){
    const s={exchanges:sentAtZero?1:0,sentAtZero};
    assert.equal(a.quickAssessment(s),null);
    assert.doesNotMatch(a.quickFeedback(s),/ランク|100点/);
    assert.equal(a.quickFeedback(s).includes("同時に送りました"),sentAtZero);
  }
});

test("もらったものは自動でレポを覆わず、何度見ても記録は増えない",async()=>{
  const a=open();
  a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click();
  a.waitForCall(); await a.say("会えてうれしい"); a.go(16000); await tick(); a.go(5000);
  assert.equal(a.screen(),"result");
  assert.ok(a.state.result.gift.length>0);
  assert.equal(a.el("earned").hidden,false);
  assert.notEqual(a.topModal(),"giftModal");
  const before=JSON.stringify([...a.records]);
  for(let i=0;i<2;i++){
    a.el("earned").click();
    assert.equal(a.topModal(),"giftModal");
    a.el("giftOk").click(); a.go(250);
    assert.notEqual(a.topModal(),"giftModal");
  }
  assert.equal(JSON.stringify([...a.records]),before);
  a.el("retry").click(); a.el("chooseQuick").click(); a.el("goQuick").click();
  await a.say("また来たよ"); await a.end();
  assert.equal(a.el("earned").hidden,true);
});

async function savedTalk() {
  const a=open({rememberChats:true,aiConsent:true});
  a.nameAs("そら"); a.quick(1); await a.say("好きな曲の話"); await a.end();
  assert.ok(a.getMem("yui","そら"));
  return a.records;
}

function eraseElsewhere(records){
  const b=open({aiConsent:true},records);
  b.el("homeSettings").click(); b.el("resetRecords").click(); b.el("resetYes").click();
}

test("リハーサルの最終確認・本人確認・順番待ち中の全消去で、自動入力した名前を戻さない",async()=>{
  const base=await savedTalk();
  for(const stage of ["最終確認","本人確認","順番待ち","接続直前"]){
    const a=open({aiConsent:true},new Map(base));
    a.el(".mode-opener").click(); a.el("openRehearsal").click();
    a.el("prepNext").click(); a.el("prepNext").click();
    assert.equal(a.el("checkName").textContent,"そら");
    if(stage!=="最終確認") a.el("prepNext").click();
    if(stage==="順番待ち" || stage==="接続直前") a.go(3000);
    eraseElsewhere(a.records);
    if(stage==="最終確認") a.el("prepNext").click();
    if(stage==="順番待ち") a.syncOtherTab();
    a.go(30000);
    assert.equal(a.screen(),"prep"); assert.ok(!a.el("prepCheck").hidden);
    assert.equal(a.el("checkName").textContent,"指定なし"); assert.ok(a.el("prepMemory").hidden);
    assert.equal(a.el("prepNick").value,""); assert.equal(a.el("nickname").value,"");
    a.el("prepNext").click(); a.waitForCall();
    assert.equal(a.state.callName,""); assert.equal(a.state.memory,null);
    assert.equal(JSON.parse(a.records.get("meegri_set_v1")).lastName,"");
    assert.equal(a.getRel("yui","そら").sessions,0);
  }
});

test("受付で入力中の別名と今回の話題は、別画面で全消去しても消さない",async()=>{
  const a=open({aiConsent:true},await savedTalk());
  a.el(".mode-opener").click(); a.el("openRehearsal").click();
  const nick=a.el("prepNick"); nick.value="あき（ライブ）"; nick.oninput();
  eraseElsewhere(a.records); a.syncOtherTab();
  assert.equal(nick.value,"あき（ライブ）"); assert.equal(a.el("nickname").value,"");
  a.el("prepNext").click(); a.el("prepNext").click(); a.el("prepNext").click(); a.waitForCall();
  assert.equal(a.state.callName,"あき"); assert.equal(a.state.purpose,"ライブ");
  assert.equal(a.state.memory,null); assert.equal(a.SETTINGS.lastName,"あき");
});

test("自分で名前を消したら図鑑から戻っても空欄で、前の名前と会話を使わない",async()=>{
  const a=open({aiConsent:true},await savedTalk());
  a.nameAs(""); a.el("homeDex").click(); a.el("dexBackTop").click();
  assert.equal(a.el("nickname").value,"");
  a.quick(1); await a.say("新曲を聴いたよ");
  assert.equal(a.sent[0].nickname,""); assert.equal(a.sent[0].memory,null);
});

test("別のタブで記録や会話の記憶をオフにすると、待機中や通話中の画面にも反映する",async()=>{
  const base=await savedTalk();
  for(const toggle of ["memorySetting","saveRecToggle","aiToggle"]){
    for(const started of [true,false]){
      const records=new Map(base), a=open({aiConsent:true},records), b=open({aiConsent:true},records);
      if(started) a.quick(1);
      b.el("homeSettings").click(); b.el(toggle).click();
      if(!started) a.quick(1);
      await a.say("今日はどう？"); await a.end();
      if(toggle==="aiToggle") assert.equal(a.sent.length,0);
      else {
        assert.equal(a.sent[0].memory,null);
        assert.equal(open({},records).getMem("yui","そら").lines[0].text,"好きな曲の話");
      }
      const key={memorySetting:"rememberChats",saveRecToggle:"saveRecords",aiToggle:"aiConsent"}[toggle];
      assert.equal(JSON.parse(records.get("meegri_set_v1"))[key],false);
    }
  }
});

test("AIへの同意がない時と取り消した後は、返答・終了の表情・採点のどれも送らない", async()=>{
  for(const revoke of [false,true]){
    const a=open({aiConsent:revoke||undefined},revoke?await savedTalk():new Map());
    if(revoke){
      a.quick(2);
      const b=open({aiConsent:true},a.records);
      b.el("homeSettings").click(); b.el("aiToggle").click();
    }
    await a.aiReply("こんばんは",a.MEMBERS[0]);
    await a.closingFace("またね"); await a.aiEvaluate();
    assert.equal(a.sent.length,0);
  }
});

test("全消去後は開いたままのホームやレポから前の会話を復活させない",async()=>{
  for(const result of [false,true]){
    const records=await savedTalk(), a=open({aiConsent:true},records);
    if(result){ a.quick(1); await a.say("別の話"); await a.end(); assert.ok(a.state.rememberOn); }
    const b=open({aiConsent:true},records);
    b.el("homeSettings").click(); b.el("resetRecords").click(); b.el("resetYes").click();
    if(result) a.el("rememberToggle").click();
    else {
      a.quick(1); await a.say("新しい話");
      assert.equal(a.sent[0].memory,null); assert.equal(a.sent[0].nickname,"");
    }
    assert.equal(open({},records).getMem("yui","そら"),null);
  }
});

test("保存や消去に失敗したら、残った記録を消したことにしない",async()=>{
  for(const reject of [()=>{throw Error("拒否");},()=>{}]){
    const a=open({},await savedTalk());
    a.sandbox.localStorage.setItem=reject;
    a.el("homeSettings").click(); a.el("saveRecToggle").click();
    assert.match(a.sandbox.document.body.children.at(-1).textContent,/設定を保存できません/);
    assert.equal(a.deleteProfile(a.pkey("yui","そら")),false);
    a.el("resetRecords").click(); a.el("resetYes").click();
    assert.match(a.sandbox.document.body.children.at(-1).textContent,/消せなかった/);
    assert.ok(a.getMem("yui","そら")); assert.ok(open({},a.records).getMem("yui","そら"));
  }
});

test("設定からあそびかたを閉じると設定に戻り、枚数を選ぶときは両方を閉じる",()=>{
  const a=open(); a.el("homeSettings").click(); a.el("homeHelp").click();
  assert.equal(a.topModal(),"tutModal"); assert.ok(a.el("setModal").inert);
  a.goBack(); assert.equal(a.topModal(),"setModal"); assert.equal(a.el("setModal").inert,false);
  a.el("homeHelp").click(); a.el("tutNext").click();
  assert.ok(a.el("practiceModes").open); assert.equal(a.topModal(),"");
});

test("通話中に別画面で消した名前は、新たに送信せず、会った回数も作り直さない",async()=>{
  const records=await savedTalk(), a=open({aiConsent:true},records), b=open({aiConsent:true},records);
  a.quick(2); await a.say("あのね");
  b.el("homeSettings").click(); b.el("resetRecords").click(); b.el("resetYes").click();
  await a.say("こんにちは"); await a.end();
  assert.equal(a.sent.length,1);
  assert.equal(a.el("nickname").value,"");
  assert.match(a.el("memoryStatus").textContent,/この回は保存しません/);
  const c=open({},records);
  assert.equal(c.getRel("yui","そら").sessions,0); assert.equal(c.getMem("yui","そら"),null);
});

test("全消去で一部しか消せなかったら、残った会話を表示し、再試行できる",async()=>{
  const records=await savedTalk(), a=open({},records);
  const original=a.sandbox.localStorage.setItem;
  a.sandbox.localStorage.setItem=(k,v)=>{ if(k==="meegri_mem_v1") throw Error("一部を保存不可"); original(k,v); };
  a.el("homeSettings").click(); a.el("resetRecords").click(); a.el("resetYes").click();
  assert.match(a.sandbox.document.body.children.at(-1).textContent,/消せなかった/);
  assert.ok(a.getMem("yui","そら")); assert.equal(a.getRel("yui","そら").sessions,0);
  a.sandbox.localStorage.setItem=original;
  a.el("resetRecords").click(); a.el("resetYes").click();
  assert.equal(open({},records).getMem("yui","そら"),null);
  assert.match(a.sandbox.document.body.children.at(-1).textContent,/記録をすべて消しました/);
});
