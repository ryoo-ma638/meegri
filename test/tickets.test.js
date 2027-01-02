const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const load=require("./load-app");
const build=require("../build");
const answer=require("../lib/ai");
const {reviewed}=require("../lib/release");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const good={reply:"ありがとう！",emotion:"happy",aff:6,mood:4};
function open(options={},settings={}){
  return load.practice(["submitText","aiRemaining","aiReply","aiBlock","rlLoad","rlSave","todayStr","syncOtherTab","paintWallet","duoMask","duoExchange","showReceipt","checkReceipt","showPractice","acceptQuota","screen:()=>screenNow"],options,{aiConsent:true,...settings});
}
async function speak(a,t){
  a.submitText(t,false);await tick();a.go(1900);await tick();
}
const json=body=>({ok:!body.error,status:body.error?429:200,json:async()=>body});

test("よく使う挨拶は飾りや相づちが付いても0枚。質問まで取り除かない",async()=>{
  for(const text of ["こんにちは","こんにちは😊","うん、聞こえるよ","聞こえるよ","こんにちは、次のライブは？"]){
    let n=0;
    const a=open({fetch:async()=>{n++;return json(good);}});
    a.quick(3);await speak(a,text);
    const isQuestion=text.endsWith("？");
    assert.equal(n,isQuestion?1:0,text);
    assert.equal(a.aiRemaining(),isQuestion?27:30);
  }
});

test("退出直後の精算は残数だけを反映し、通話が終わる前後に未使用と言い切らない",async()=>{
  let done;
  const a=open({fetch:()=>new Promise(r=>done=r)});
  a.quick(3);a.submitText("ダンス最高だったよ",false);a.el("byeBtn").click();a.go(3500);
  assert.match(a.el("ticketReceipt").textContent,/確認中/);
  done(json({...good,quota:{day:a.todayStr(),used:3,charged:3,level:0,rev:1}}));
  await tick();assert.equal(a.aiRemaining(),27);
  assert.match(a.el("ticketReceipt").textContent,/3枚.*27枚/);
  assert.equal(a.state.replies,0);
});
test("返券は新しい精算だけ。20枚から1枚になり、古い結果で戻らない",async()=>{
  const a=open();
  a.quick(20);
  const t=a.state.aiTicket={wallet:"a",call:"b",count:20},day=a.todayStr();
  a.rlSave({wallet:"a",date:day,count:20,rev:1,saving:2});
  a.acceptQuota(t,{day,used:1,rev:2,level:0,charged:1});
  assert.equal(a.rlLoad().saving,0);
  a.acceptQuota({...t,call:"earlier"},{day,used:20,rev:1,level:0,charged:20});
  a.showReceipt();assert.equal(a.aiRemaining(),29);
  assert.match(a.el("ticketReceipt").textContent,/19枚を戻しました.*29枚/);
});
test("通信断後は会話を再送せず、前の受付番号で使用済みだけ照合",async()=>{
  let now=Date.parse("2027-01-03T12:00:00+09:00"),bodies=[];
  const a=open({Date:class extends Date{static now(){return now}},fetch:async(_,opt)=>{
    const b=JSON.parse(opt.body);bodies.push(b);
    if(!b.mode) throw Error("offline");
    return json({quota:{day:a.todayStr(),rev:1,used:3,charged:3,level:0,pending:0}});
  }});
  a.quick(3);await a.aiReply("ライブ楽しかった",a.state.member);
  assert.equal(a.aiBlock(),"checking");now+=15000;await a.checkReceipt();
  assert.equal(a.aiRemaining(),27);assert.equal(bodies[1].mode,"receipt");
  assert.equal(bodies[1].ticket.call,bodies[0].ticket.call);
  assert.ok(!("user" in bodies[1]));assert.equal(a.rlLoad().check,undefined);
});
test("残り1枚で2枚出しを見た後は、明示的に切り替えるまで台本",()=>{
  const a=open();a.rlSave({date:a.todayStr(),count:29});a.el("goTalk").click();
  assert.match(a.el("goQuick").textContent,/台本/);
  const toggle=a.el("wallet").querySelector("button");
  assert.match(toggle.textContent,/1枚でAI/);
  a.choose(1);assert.match(a.el("goQuick").textContent,/台本/);
  toggle.onclick();assert.match(a.el("goQuick").textContent,/AI・1枚/);
});
test("混雑終了で勝手にAIに切り替えず、月枠は月内だけ保持する",()=>{
  let now=Date.parse("2027-01-30T20:00:00+09:00");
  const a=open({Date:class extends Date{static now(){return now}}});
  a.rlSave({date:a.todayStr(),count:0,until:now+3000,reason:"busy"});
  a.el("goTalk").click();now+=4000;a.paintWallet(2);
  assert.equal(a.state.previewAi,false);
  a.el("goQuick").click();assert.equal(a.state.aiAllowed,false);
  a.rlSave({date:a.todayStr(),count:3,full:"limit-month",month:"2027-01"});
  now+=86400000;assert.equal(a.aiBlock(1),"limit-month");assert.equal(a.aiRemaining(),30);
  now+=86400000;assert.equal(a.aiBlock(1),"");
});
test("台本の二択は3人に各6種類。記録オフでも返事はあり、記録は増えない",async()=>{
  const a=open({},{aiConsent:false});a.quick(3);
  const lines=new Set();
  for(const member of a.MEMBERS){
    const bits=new Set();
    for(const [theme,left,right] of [["最後の曲","踊る","バラード"],["帰り道","アイス","肉まん"],["次の衣装","リボン","帽子"]]){
      a.state.duoAsk=null;const q=a.duoExchange(theme,member);a.state.duoAsk=q.duoIndex;
      for(const word of [left,right]){const r=a.duoExchange(word,member);bits.add(r.duo.bit);lines.add(r.text);}
    }
    assert.equal(bits.size,6);
  }
  assert.equal(lines.size,18);
  for(const saveRecords of [true,false]){
    const p=open({},{aiConsent:false,saveRecords});p.quick(3);
    await speak(p,"最後の曲はどうする？");await speak(p,"踊る曲がいい！");
    p.el("byeBtn").click();p.go(3500);await tick();
    assert.equal(p.duoMask(p.state.member),saveRecords?1:0);
    assert.match(p.el("duoResult").textContent,/最後の曲/);
  }
});
test("一般用と確認用ではAI送信が無効。公開対象と接続確認の両方が必要",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"meegri-build-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const adult={VERCEL_ENV:"production",MEEGRI_AUDIENCE:"adult",MEEGRI_PROJECT_CHECKED:"1"};
  for(const env of [{},{...adult,VERCEL_ENV:"preview"},{...adult,MEEGRI_PROJECT_CHECKED:""},adult]){
    build(dir,env);
    const page=fs.readFileSync(path.join(dir,"index.html"),"utf8");
    const js=fs.readFileSync(path.join(dir,page.match(/<script defer src="\/(.*?)"/)[1]),"utf8");
    assert.equal(page.includes("connect-src 'none'"),!reviewed(env));
    assert.equal(js.includes('"/api/reply"'),reviewed(env));
    assert.equal(js.includes("const SCRIPT_EDITION=true"),!reviewed(env));
    assert.match(page,/og:image/);new Function(js);
  }
});
test("未確認の公開環境は通常・表情・講評すべてで外部に接続しない",async()=>{
  const handler=require("../api/reply");
  for(const mode of [undefined,"closing","evaluate"]){
    let status,reply;
    const res={status(code){status=code;return this},json(data){reply=data}};
    await handler({method:"POST",headers:{"x-real-ip":"192.0.2.9"},body:{mode}},res);
    assert.equal(status,503);assert.equal(reply.error,"paused");
  }
});
test("精算の照合は当日か前日だけで、AIは呼ばない",async()=>{
  const ticket={count:3,wallet:"a".repeat(32),call:"b".repeat(32)},now=Date.parse("2027-01-04T00:00:01+09:00");
  const deps={env:{KV_REST_API_TOKEN:"dummy",KV_REST_API_URL:"local"},now:()=>now,fetch:async(url,o)=>{
    assert.equal(url,"local/");assert.equal(JSON.parse(o.body).at(-20),"receipt");
    return json({result:["ok",3,0,3,1,0]});
  }};
  for(const day of ["2027-01-02","2027-01-03","2027-01-04"]){
    const res=await answer("POST",{mode:"receipt",day,ticket},deps);
    assert.equal(res.status,day==="2027-01-02"?400:200);
  }
});

test("台詞6種類で特別な返事になり、別の推しや記録オフに混ざらない",()=>{
  const a=open({},{aiConsent:false});
  a.quick(3);
  const m=a.MEMBERS[0];
  a.state.duoAsk=0;
  const normal=a.duoExchange("踊る",m).text;
  const game=load(["game:()=>PLAY","duoMask","duoExchange","MEMBERS","state","SETTINGS"]);
  game.game().pairs={[m.id]:63};
  game.state.aiAllowed=false;game.state.duoAsk=0;
  assert.notEqual(game.duoExchange("踊る",game.MEMBERS[0]).text,normal);
  assert.equal(game.duoMask(game.MEMBERS[1]),0);
  game.SETTINGS.saveRecords=false;
  assert.equal(game.duoExchange("踊る",game.MEMBERS[0]).text,normal);
});
test("一般向けは過去に同意した端末でも、台本で遊べて会話を送らない",t=>{
  const vm=require("node:vm"),dir=fs.mkdtempSync(path.join(os.tmpdir(),"meegri-web-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  build(dir,{});
  const page=fs.readFileSync(path.join(dir,"index.html"),"utf8");
  const source=fs.readFileSync(path.join(dir,page.match(/<script defer src="\/(.*?)"/)[1]),"utf8");
  const {sandbox}=load([]);
  const context=vm.createContext({...sandbox});
  context.localStorage.setItem("meegri_set_v1",JSON.stringify({aiConsent:true,permAsked:true}));
  vm.runInContext(source+"\n;globalThis.check=[SETTINGS.aiConsent,needsAiChoice(),aiAllowedNow(1)]",context);
  assert.deepEqual(Array.from(context.check),[false,false,false]);
});
test("月またぎのレポで昨日の支払いと今日の参加券を区別する",()=>{
  const a=open();
  a.quick(3);a.state.chargeDay="2026-12-31";a.state.charged=3;
  a.showReceipt();assert.match(a.el("ticketReceipt").textContent,/2026-12-31.*3枚.*今日の残り30枚/);
});
test("AIをオフにしたままなら、回線の利用制限より台本の選択を優先",()=>{
  const a=open({},{aiConsent:false});a.rlSave({date:a.todayStr(),count:0,reason:"limit-person",until:Date.now()+60000});
  a.el("goTalk").click();
  assert.match(a.el("wallet").querySelector("span").textContent,/台本で練習/);
  assert.ok(a.el("wallet").querySelector("button").hidden);
});

test("停止キーは本番、プレビュー、手元で共有しない",async()=>{
  const {counter}=require("../lib/limit");
  const stops=[];
  for(const area of ["production","preview","development"]){
    const env={VERCEL_ENV:area,KV_REST_API_URL:"local",KV_REST_API_TOKEN:"dummy"};
    await counter({env,fetch:async(_,o)=>{
      stops.push(JSON.parse(o.body)[3]);return json({result:["status",0,0,0,0,0,0]});
    }}).run("status");
  }
  assert.equal(new Set(stops).size,3);
  assert.equal(stops[0],"meegri:paused");
});
