// 通話画面からレポまで。時刻・返事は端末内で再現し、外部へは送らない。
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-app");
const tick = () => new Promise(resolve => setImmediate(resolve));
function play(){
  const a = load.practice(["submitText","quickAssessment","quickFeedback","readBeat","decideResult","conversationGrade",
    "today","GOALS","getRel","play:()=>PLAY","DEX","BEST","screen:()=>screenNow"], {}, {mic:false});
  a.say = async (text,chip=false) => {
    a.submitText(text,chip);
    await tick(); a.go(1900); await tick();
    assert.equal(a.state.busy,false);
  };
  a.grade = async (...words) => {
    for(const text of words) await a.say(text);
    a.el("byeBtn").click(); a.go(3500); await tick();
    assert.equal(a.screen(),"result");
    const box=a.el("quickScore"); box.open=true; box.ontoggle();
    return a.quickAssessment(a.state);
  };
  return a;
}
const song="新曲の歌詞に励まされたよ", reply="毎朝、学校に行く前に聴いてるよ！";
async function quick(...words){ const a=play(); a.quick(1); return a.grade(...words); }

test("同じ1枚で、連打・あいさつ・具体的な感想・問いに合う答えを区別する",async()=>{
  const spam=await quick("あ","い"), hello=await quick("こんにちは"), heard=await quick(song);
  const caught=await quick(song,reply), switched=await quick(song,"今日の髪型が似合ってるね");
  assert.equal(spam.rank,"D");
  assert.ok(spam.total<hello.total && hello.total<heard.total && heard.total<caught.total);
  assert.ok(switched.total<caught.total);
  assert.equal(caught.rank,"S");
  assert.equal(caught.moment.text,reply);
  assert.equal(caught.moment.prompt,heard.moment.r.text);
  assert.equal(caught.met.catch,true);
  assert.equal(switched.met.catch,false);
  assert.equal(heard.next,"catch");
  assert.ok((await quick(song,song)).total<heard.total);
  for (const g of [spam,hello,heard,caught,switched]){
    assert.equal(g.rows.length,5);
    assert.equal(g.rows.reduce((n,x)=>n+x.max,0),100);
    assert.equal(g.total,Math.min(g.rows.reduce((n,x)=>n+x.score,0),g.cap));
    for(const x of g.rows) assert.ok(x.score>=0 && x.score<=x.max);
  }
});

test("短い返事でも、直前の問いに合わせて評価する。文字数や機嫌の初期値では決めない",()=>{
  const a=play();
  function answer(prompt,text){
    const beat={prompt,text,response:{text:"うん",emotion:"normal",aff:3,mood:1}};
    return a.conversationGrade({...a.state,beats:[beat],exchanges:1,chipCount:0,crammed:0,silenceFills:0,contradictions:0,oneSidedCount:0});
  }
  assert.equal(answer("もしもし、聞こえる？","うん").met.catch,true);
  assert.equal(answer("もしもし、聞こえる？","聞こえるよ").met.catch,true);
  assert.equal(answer("何色が好き？","青").met.catch,true);
  assert.equal(answer("何色が好き？","うん").met.catch,false);
  assert.ok(answer("聞こえる？","うん").total>answer("","うん").total);
  assert.ok(answer("何枚出し？","3").total>answer("","3").total);
});

test("同じ一言でも返事と表情を反映。しんみりした共感は拒絶や笑顔と区別する",async()=>{
  const a=play(); a.quick(1); await a.say("話したかったよ");
  const b=a.state.beats[0];
  const rate=(emotion,aff,mood,text)=>{
    b.response={emotion,aff,mood,text};
    return a.quickAssessment(a.state);
  };
  const upset=rate("annoyed",-3,-8,"困るよ"), calm=rate("normal",2,1,"そうなんだね");
  const happy=rate("shy",9,5,"うれしい"), care=rate("sad",6,2,"大変だったね");
  assert.ok(upset.total<calm.total && calm.total<happy.total);
  assert.ok(care.total>upset.total);
  assert.equal(care.moment.warm,false);
  assert.match(a.quickFeedback(a.state,care),/寄り添/);
  assert.doesNotMatch(a.quickFeedback(a.state,care),/笑顔や/);
});

test("きつい言葉の後に謝ると立て直しを認める。練習でもAI採点でもAにはならない",async()=>{
  const a=play(); a.quick(1);
  const bad=await quick("ばか"), mend=await a.grade("ばか","ごめんね");
  assert.ok(bad.total<mend.total && mend.total<=44);
  assert.equal(mend.repaired,true); assert.equal(mend.next,"kind");
  assert.match(a.el("quickGrade").innerHTML.replace(/<[^>]*>/g,""),/立て直せました/);
  const b=play(); b.el(".mode-opener").click(); b.choose(1); b.el("goQueue").click(); b.waitForCall();
  await b.say("ばか"); await b.say("うん");
  const scored=b.decideResult({score:100,comment:"最高"});
  assert.equal(scored.rank,"D"); assert.equal(scored.source,"device");
  assert.equal(scored.eid,"creep");
});

test("再挑戦だけに目標を引き継ぐ。前の会話や点を次の採点に混ぜない",async()=>{
  const a=play(); a.quick(1); await a.grade("こんにちは");
  assert.equal(a.state.nextGoal,"detail");
  a.el("retry").click();
  assert.equal(a.el("retryNote").hidden,false);
  a.el("goQuick").click();
  assert.equal(a.state.beats.length,0); assert.equal(a.state.challenge,"detail");
  const graded=await a.grade(song);
  assert.equal(graded.met.detail,true);
  assert.match(a.el("quickGrade").innerHTML,/達成/);
  assert.doesNotMatch(a.el("quickGrade").innerHTML,/こんにちは/);
  assert.equal(a.BEST.yui,undefined);
  a.el("toHome").click(); a.quick(1);
  assert.equal(a.state.challenge,null);
});

test("実際に返った言葉を安全に表示し、返事が来る前の送信を往復にしない",async()=>{
  const a=play(); a.quick(1); await a.say("好きな曲は？");
  const b=a.state.beats[0];
  b.response.text="<img src=x>好き！"; b.text="<b>歌が好き</b>";
  assert.match(a.quickFeedback(a.state),/&lt;img/);
  assert.doesNotMatch(a.quickFeedback(a.state),/<img|<b>歌/);
  b.response=null;
  const grade=a.quickAssessment(a.state);
  assert.equal(grade.moment,undefined);
  assert.ok(grade.total<=44);
  assert.match(grade.rows[1].value,/返事0回/);
});

test("無言3回は来場と結末だけ。最初に言葉を送った回に通話の称号・目標・推し度が進む",async()=>{
  const a=play();
  for(let i=0;i<4;i++){
    a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click(); a.waitForCall();
    if(i===3) await a.say(song);
    a.go(15800); await tick();
    const spoke=Number(i===3);
    assert.equal(a.play().calls,spoke);
    assert.equal(a.getRel("yui","").sessions,spoke);
    assert.equal(a.getRel("yui","").oshido>0,!!spoke);
    assert.equal(!!a.play().titles.first,!!spoke);
    assert.equal(a.today().goals.find(g=>g.id==="talk").n,spoke);
    assert.equal(a.play().days.length,1);
    if(!spoke){ assert.equal(a.DEX.blank,i+1); assert.equal(a.BEST.yui,undefined); }
    a.el("toHome").click();
  }
});

test("70点目標は対象の方法を表示し、練習点を何度開いても進めない",async()=>{
  const a=play(); a.today().goals=[{id:"score",n:0,v:0}];
  assert.match(a.GOALS.score.text(),/本番の流れ.*リハーサル.*70/);
  a.quick(1); const r=await a.grade(song); assert.ok(r.total>=70);
  const box=a.el("quickScore"); box.open=false; box.ontoggle(); box.open=true; box.ontoggle();
  assert.equal(a.today().goals[0].n,0);
  a.el("toHome").click(); a.el(".mode-opener").click(); a.choose(1); a.el("goQueue").click(); a.waitForCall();
  await a.say(song); a.go(15500); await tick();
  assert.equal(a.today().goals[0].n,1);
});

test("講評には直前に聞かれたことと表示済みの返事だけを渡す。未着・台本・最後の声や下書きは足さない",()=>{
  const {evaluationLines}=load(["evaluationLines"]);
  const talk={text:"うん",fromAI:true,lead:"もしもし、聞こえる？",response:{text:"よかった！"}};
  const log=evaluationLines([talk,{text:"台本だけ",response:{text:"返事"}},{text:"待っている途中",fromAI:true}]);
  assert.deepEqual(Array.from(log,x=>[x.role,x.text]),[["idol",talk.lead],["user",talk.text],["idol",talk.response.text]]);
  assert.equal(evaluationLines(Array(12).fill(talk)).length,16);
});

test("返事より先に終えたら、言葉をもう一度送る代わりに返事を待つ目標が出る",async()=>{
  const a=play(); a.quick(1);
  a.submitText("会えてよかった！");
  a.el("byeBtn").click(); a.go(3700); await tick();
  const grade=a.quickAssessment(a.state);
  assert.ok(grade.total<=44); assert.equal(grade.next,"wait");
  assert.equal(grade.moment,undefined); assert.equal(a.state.replies,0);
});

test("本番とリハーサルも、やりとりがない回は高いAI評価で上書きしない",async()=>{
  for(const rehearsal of [false,true]){
    const a=play();
    a.el(".mode-opener").click(); a.choose(1);
    if(rehearsal){
      a.el("openRehearsal").click();
      for(let i=0;i<3;i++) a.el("prepNext").click();
    }else a.el("goQueue").click();
    a.waitForCall(); assert.equal(a.state.rehearsal,rehearsal);
    await a.say("あ"); await a.say("い");
    const r=a.decideResult({score:100});
    assert.equal(r.rank,"D"); assert.equal(a.BEST.yui,undefined);
    assert.equal(a.getRel("yui","").oshido,0);
  }
});
