// 実際の入力と台本の返事で確認する。時刻、マイク、外部の応答は端末内で代用。
const test=require("node:test");
const assert=require("node:assert/strict");
const load=require("./load-app");
const tick=()=>new Promise(r=>setImmediate(r));
async function play(...words){
  const a=load.practice(["submitText","conversationGrade","spokenGoals","readBeat"],{},{mic:false,cam:false});
  a.quick(1);
  for(const word of words){
    a.submitText(Array.isArray(word)?word[0]:word,Array.isArray(word));
    await tick(); a.go(1900); await tick();
  }
  assert.equal(a.state.exchanges,words.length);
  return {a,g:a.conversationGrade(a.state)};
}
async function check(goal,expected,words){
  for(const text of words){
    const {g,a}=await play(text);
    if(goal==="returnTalk"){
      assert.equal(g.met.returnTalk,false,"前回を使わない限り、続きの達成はない");
      const beats=a.state.beats.map(a.readBeat).filter(b=>b.useful&&!b.chip);
      assert.equal(a.spokenGoals(beats).returnTalk,expected,goal+" / "+text);
    }else assert.equal(goal==="story"?g.story:g.met[goal],expected,goal+" / "+text);
  }
}

test("句読点や長さで急いだことにしない。返事を待たずに問いやお願いを重ねた時は区別する",async()=>{
  const plain=await play("新曲の歌詞にすごく励まされたよ！");
  const pauses=await play("新曲の歌詞に、すごく、励まされたよ！");
  assert.equal(pauses.g.total,plain.g.total);
  assert.equal(pauses.g.next,plain.g.next);
  await check("short",true,["好きな色は、何色？","この前のライブで初めて聴いた新曲の歌詞にすごく励まされたよ！","新曲の歌詞に、すごく、励まされたよ！"]);
  await check("short",false,["好きな色は？休みの日は何してる？","ハート作って、手を振って！","名前呼んで！好きな色は？"]);
  assert.equal((await play("好きな色は？","休みの日は何してる？")).g.met.short,true);
});

test("聞き手の目標は質問の返事を聞いて達成。疑問符の有無や表記に左右されない",async()=>{
  await check("ask",true,["休みの日は何してる？","休みの日は何してる","休みの日はなにしてる","好きな色は","最近どう","ライブは何時から？","それ、いつから好きなの？"]);
  await check("ask",false,["いつも応援してます","何度も聴いてるよ","最近、早起きしてるんだ","応援してくれる？",["休みの日は何してる？"]]);
  const {a}=await play("休みの日は何してる");
  a.state.beats[0].response=null;
  assert.equal(a.conversationGrade(a.state).met.ask,false);
});

test("お願いをする側と、応援やお礼を伝える側を区別する",async()=>{
  await check("request",true,["ハート作って","ハートつくって！","ハートして！","手を振ってくれる？","名前呼んでほしい","明日テストだから応援して！","背中を押してください","エールを送って"]);
  await check("request",false,["応援してるよ","ずっと応援してます","応援しています","応援してくれてありがとう","応援してほしくない","名前を呼んでくれてありがとう","手を振ったよ","よろしくお願いします",["ハートして！"]]);
});

test("自分の近況は、自分がしたことや日常で判定する",async()=>{
  await check("share",true,["最近、早起きしてるんだ","週末に旅行に行ってきたよ！","昨日は友達と映画を見たよ","最近、ギターにハマってる","部活の練習を頑張ってるよ"]);
  await check("share",false,["最近どう？","今日は何してた","今日の髪型すごく似合ってる！","最近の髪型が好き","友達が週末に旅行に行ってきたよ","最近","昨日から","今日も応援してるよ",["最近、早起きしてるんだ"]]);
});

test("これからの楽しみには、時期に加えて期待や希望が必要",async()=>{
  await check("future",true,["今度はライブで聴きたい！","週末のライブが待ち遠しい！","新曲楽しみ！","次のライブ楽しみにしてます","次のライブに行きたい"]);
  await check("future",false,["明日はテストで不安だよ","次のライブはいつ？","明日から試験","来週","今度のライブは楽しみじゃない","次のライブに行きたくない","昨日まで楽しみにしていた","新曲楽しみ？",["新曲楽しみ！"]]);
});

test("前に交わした話の続きと、過去の日付や約束という単語を区別する",async()=>{
  await check("returnTalk",true,["今日も一緒に登校したよ！","この前、応援してくれてありがとう！","この前の好きな色、覚えてるよ！","前に話した本を読んだよ！","あれから試験に受かったよ！"]);
  await check("returnTalk",false,["この前のライブはいつ？","あれからどう？","約束","前に話したっけ？",["今日も一緒に登校したよ！"]]);
});

test("体験は具体的な一言ごとに見る。時刻、質問、否定、別の発言での相づちは含めない",async()=>{
  await check("story",false,["ライブは何時から？","その曲いつから好きなの","新曲で元気出た？","新曲の歌詞に励まされた？ありがとう！","新曲の歌詞に励まされなかった","今日の髪型すごく似合ってる！","応援して！",["新曲の歌詞に励まされたよ"]]);
  await check("story",true,["新曲の歌詞に励まされたよ","しんきょくのかしにはげまされたよ","新曲の歌詞に励まされました","ライブで元気をもらったよ！"]);
  assert.equal((await play("好きな色は？","青が好きだよ","うれしい！")).g.story,false);
});
