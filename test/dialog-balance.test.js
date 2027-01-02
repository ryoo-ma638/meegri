// 通話は端末内の仮時計で進め、複数ある台詞から先頭を選んで同じ問いを比べる。
const test=require("node:test");
const assert=require("node:assert/strict");
const load=require("./load-app");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const song="新曲の歌詞に励まされたよ";
const stable={Math:Object.assign(Object.create(Math),{random:()=>0})};
const rules=load(["readBeat","promptExample","closingOnly","sentFarewell","answersPrompt"]);
async function talk(words,index=0,mode="quick"){
  const a=load.practice(["submitText","readBeat","conversationGrade","selectMember"],stable,{mic:false});
  a.selectMember(a.MEMBERS[index],false);
  if(mode==="quick") a.quick(3);
  else{
    a.el(".mode-opener").click(); a.choose(3);
    if(mode==="rehearsal"){
      a.el("openRehearsal").click();
      for(let i=0;i<3;i++) a.el("prepNext").click();
    }else a.el("goQueue").click();
    a.waitForCall();
  }
  for(const raw of words){
    a.submitText(Array.isArray(raw)?raw[0]:raw,Array.isArray(raw));
    await tick(); a.go(1900); await tick();
  }
  assert.equal(a.state.exchanges,words.length);
  const last=a.state.beats.at(-1);
  assert.ok(last.response);
  return {last,b:a.readBeat(last),g:a.conversationGrade(a.state)};
}

test("話題に語尾や長音を足しても、感想や答えを話すまで加点しない",async()=>{
  const a=load(["analyze","generateReply","conversationGrade","readBeat","state","MEMBERS"],stable);
  function score(text,member){
    const s=a.state;
    Object.assign(s,{member,free:true,ask:"",mood:70,usedLines:{},userTexts:[],beats:[],worry:0,exchanges:1,
      chipCount:0,crammed:0,contradictions:0,oneSidedCount:0,silenceFills:0});
    const info=a.analyze(text), response=a.generateReply(text,member,info);
    const beat={text,a:info,response};
    s.beats.push(beat);
    assert.ok(a.readBeat(beat).bare,text);
    return a.conversationGrade(s).total;
  }
  for(const member of a.MEMBERS){
    for(const t of ["ライブ","歌詞","衣装","髪型","配信","動画","ミーグリ","笑顔","サビ","写真","ダンス","新曲","学校","ラジオ"]){
      const first=score(t,member);
      assert.ok(first>0 && first<76,t);
      for(const ending of ["だよ","です！","だよー！","ですね"]) assert.equal(score(t+ending,member),first,t+ending);
    }
  }
  assert.equal((await talk(["ライブ、最高！"])).g.rank,"S");
  assert.ok((await talk(["好きな色は？","赤だよ"])).g.met.catch);
});

test("客席は場所、衣装や曲は部分。台詞とお手本でも区別する",async()=>{
  for(const t of ["最前列","ライブは最前列","後ろの方かな","アリーナ席","スタンド","二階席","会場","真ん中","自宅で","配信だよ","家で見てるよ"]){
    const {b,g}=await talk(["ライブ",t]);
    assert.match(b.prompt,/どのあたりで見/);
    assert.ok(b.follow && g.met.catch,t);
    assert.match(b.r.text,/手を振る|画面/,t);
    const example=rules.promptExample(b.prompt).match(/「(.+?)」/)[1];
    assert.ok(rules.answersPrompt(example,b.prompt));
  }
  const wrong=await talk(["ライブ","前髪の話をしよう"]);
  assert.equal(wrong.g.met.catch,false);
  assert.ok(wrong.g.total<(await talk(["ライブ","最前列"])).g.total);
  for(const t of ["前髪","後ろ髪","配信の衣装が好き","サビが好きだよ"]) assert.equal(rules.answersPrompt(t,wrong.b.prompt),false,t);
});

test("聞かれた場面や頻度には短く答えられる。時間の字が混じった別の話は除く",async()=>{
  for(const t of ["朝","あさ","毎朝","朝だよ","お風呂で","おふろで","寝る前","夜に","朝の電車で","通学中だよ","勉強しながら","週に3回","いつも","毎朝、学校に行く前に聴いてるよ"]){
    const {g,b}=await talk([song,t]);
    assert.ok(g.met.catch && b.follow,t);
    assert.equal(g.total,100,t);
    assert.ok(rules.answersPrompt(t,b.prompt.replace("？","")));
  }
  for(const t of ["毎朝パンを食べてる","今日はありがとう！","最後にありがとう","今日の髪型が好き","朝ごはん食べた？","毎晩ゲームしてる","今日はライブ最高だったよ"]){
    const {g,b}=await talk([song,t]);
    assert.equal(g.met.catch,false,t);
    assert.ok(g.total<100,t);
    assert.doesNotMatch(b.r.text,/そんなときに聴いて|イヤホンの中/,t);
  }
});

test("リボンについての肯定と否定をどちらも拾い、返事の向きも合わせる",async()=>{
  for(const t of ["曲がってないよ！","大丈夫だよ","まがっていない","曲がってません","まっすぐ","曲がってるよ","少しまがってる"]){
    const {g,b}=await talk(["髪型似合ってるね",t]);
    assert.ok(g.met.catch && b.follow,t);
    assert.match(b.r.text,/がってる/.test(t)?/直す/:/よかった/);
    assert.ok(rules.answersPrompt(t,"リボン曲がってない"));
  }
  assert.equal(rules.answersPrompt("リボンは何色？","リボン、曲がってない？"),false);
});

test("語尾だけの言い換えや連打と、感想・答え・あいさつを足した発言を分ける",async()=>{
  for(const pair of [["ライブ","ライブ、最高だった！"],["大好き！","大好き！またね！"],["ライブ","ライブは最前列"],["歌詞","歌詞に励まされたよ"]]){
    const {last,g}=await talk(pair);
    assert.equal(last.a.repeat,false,pair.join("→"));
    assert.equal(g.slips,0);
    assert.doesNotMatch(last.response.text,/さっきも|もう聞いた|同じこと/);
  }
  for(const t of ["ライブ！","ライブだよ","ライブライブ"]) assert.equal((await talk(["ライブ",t])).last.a.repeat,true,t);
  assert.ok((await talk(["ライブ","ライブ、最高だった！"])).g.total>(await talk(["ライブ"])).g.total);
});

test("同じ締めは手入力でも候補でも本題の点を保ち、単独の応援は本題にする",async()=>{
  const base=(await talk([song])).g;
  for(const t of ["おやすみ","おやすみなさい","ありがとう、またね！","今日はありがとう！","また来るよ","ずっと応援してる！"]){
    for(const ending of [t,[t]]){
      const {g}=await talk([song,ending]);
      assert.ok(g.met.bye && g.closing,t);
      assert.equal(g.total,base.total,t);
      assert.equal(g.rows[0].score,base.rows[0].score,t);
    }
  }
  const {g,b}=await talk(["ずっと応援してる！"]);
  assert.ok(!g.met.bye && !g.closing && g.met.detail && !b.close);
  assert.equal(rules.closingOnly(b,[rules.readBeat({text:"こんにちは"})]),false);
  assert.equal(rules.closingOnly(rules.readBeat({text:"大好き！またね！"}),[rules.readBeat({text:"大好き！"})]),true);
  assert.equal(rules.closingOnly(rules.readBeat({text:"歌詞が最高！またね！"})),false);
  assert.equal(rules.sentFarewell({userTexts:["おやすみの日は何してる？"]}),false);
});

test("聞こえ方の確認とイベント名は、全員のどのモードでも雑音にならない",async()=>{
  for(let i=0;i<3;i++) for(const mode of ["quick","rehearsal","queue"]){
    for(const t of ["もしもし","ミーグリ"]){
      const {g,b}=await talk([t],i,mode);
      assert.ok(g.met.send && !g.slips && g.total>0 && g.total<76,mode+t);
      if(t==="もしもし") assert.ok(b.hello && /聞こえてる/.test(b.r.text));
      else assert.ok(b.bare);
    }
  }
  for(const text of ["聞こえる","聞こえてる","聞こえます"]){
    const answer=rules.readBeat({text,prompt:"もしもし、聞こえる？"});
    assert.ok(answer.follow && !answer.hello,text);
  }
  assert.equal((await talk(["もしもしもし"])).g.met.send,false);
  assert.equal((await talk(["みーぐり"])).g.met.send,true);
});

test("場面と実感のある感想は高く、否定した感想には肯定の台詞を返さない",async()=>{
  const request=await talk(["応援して"]);
  assert.equal(request.b.specific,false);
  for(const t of ["イントロで鳥肌が立った","昨日のMCで泣いちゃったよ","新曲の歌詞に励まされました","サビが心に響いた","公演で涙が出た"]){
    const {g,b}=await talk([t]);
    assert.ok(g.total>request.g.total && b.songImpact && b.specific,t);
    assert.equal(g.rank,"S",t);
    assert.doesNotMatch(b.r.text,/がんばらなくていい|無理しない/);
  }
  for(const t of ["新曲の歌詞に励まされなかった","歌詞にはげまされませんでした","新曲を聴いても元気になれなかった","歌声に救われなかった","歌詞に励まされたわけじゃない"]){
    for(let i=0;i<3;i++){
      const {g,b}=await talk([t],i);
      assert.ok(!b.songImpact && b.negatedImpact && !g.met.smile,t);
      assert.ok(g.total<90,t);
      assert.doesNotMatch(b.r.text,/届いた|うれしい|励まされた|歌ってよかった/);
    }
  }
});
