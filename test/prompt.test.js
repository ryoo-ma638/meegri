// 推しが何を聞いたかに応じて、短い答え、相づち、別の話題を区別する。
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-app");
const app = load(["readBeat", "promptExample", "TOPICS", "NOTES", "QUIZ"]);
const line = (topic,id="yui") => app.TOPICS.find(p=>p.id===topic).say[id][0];
const dress=line("dress"), song=line("heard"), when="届いたんだ！どんなときに聴いてくれたの？";
function check(prompt,yes,no){
  for(const text of [...yes,...no]){
    const b=app.readBeat({prompt,text});
    assert.equal(b.follow,yes.includes(text),prompt+" → "+text);
  }
}

test("衣装、曲、映像の好きなところと、地名を聞く質問を分ける",()=>{
  check(dress,["えり","えりの所が好き！","襟","リボンがかわいい","色が似合ってる"],["東京","東京だよ","うん","サビ","こっちまでうれしい！"]);
  for(const p of [song,line("heard","hinano")]){
    check(p,["サビ","サビが最高！","さび","イントロ","歌詞"],["うん","東京","えり","勉強中"]);
  }
  check(line("saw"),["笑顔の所！","最後の表情"],["東京","うん"]);
  check("どこから来たの？",["東京","大阪から"],["うん"]);
});

test("色名は一文字や別名でも拾い、地名や別の単語の一部は拾わない",()=>{
  for(const id of ["yui","hinano","koharu"]){
    check(line("color",id),["赤","青","紺","紺色","ブルー","ネイビー","青が好きだよ","同じ色が好き！","水色","私もピンク！","ミント色"],
      ["青森に行ったよ","青森","赤坂だよ","白金","黒川","緑茶","赤ちゃん","うん","ブルーが好きなの？"]);
  }
});

test("聴く場面と頻度は拾う。朝の字がある別の質問だけでは達成しない",()=>{
  check(when,["通勤中だよ","勉強中","電車の中で","学校に行く前","毎朝","寝る前","週に3回","いつも","通学中だよ！朝ごはん何食べた？"],
    ["朝ごはん何食べた？","朝ごはん何食べた","今日の髪型が似合ってるね","うん","歌詞が好き"]);
});

test("続きを待つときと、聞こえ方を尋ねたときで「うん」の扱いを分ける",()=>{
  for(const p of ["そうなんだ！それから？","うんうん、それで？","うんうん！それでそれで？","もっと聞かせて！","…続けて？"]){
    check(p,["そのあと友達と歌ったんだ"],["うん","うんうん","はい","そうなんだ"]);
  }
  check("もしもし、聞こえる？",["うん","聞こえるよ","はい"],["うん？今日は何食べた？","東京"]);
  check("何枚出し？",["3","３枚"],["うん"]);
});

test("推しノートの三択で外れを選んでも、普通の質問への答え扱いにはならない",()=>{
  for(const id of Object.keys(app.NOTES)){
    for(const note of app.NOTES[id]){
      const prompt=app.QUIZ[id].ask.replace("{x}",note.label);
      check(prompt,[],note.ng);
      assert.equal(app.readBeat({text:note.ans,prompt,response:{win:true}}).follow,true);
    }
  }
});

test("ヒントで勧めた一言が実際にその質問の答えになる",()=>{
  for(const [prompt,word] of [[dress,/えり/],[song,/サビ/],[line("saw"),/笑顔/],[line("color"),/紺/],[when,/聴/],["聞こえる？",/聞こえる/]]){
    const tip=app.promptExample(prompt);
    assert.match(tip,word);
    check(prompt,[tip.match(/「(.+?)」/)[1]],[]);
  }
  assert.equal(app.promptExample("うれしい！"),"");
});

test("台本の会話でも、質問の答えを受けた返事と採点が一致する",async()=>{
  const tick=()=>new Promise(r=>setImmediate(r));
  for(const [start,reply,match] of [["今日の衣装似合ってる！","えり",/えり/],["新曲聴いた！","サビ",/サビ/],["好きな色は？","紺",/紺/],
    ["好きな色は？","ブルー",/ブルー/],["好きな色は？","青！朝ごはん何食べた？",/青/],["新曲の歌詞に励まされたよ","通勤中だよ",/移動/],["新曲の歌詞に励まされたよ","勉強中",/応援/]]){
    const a=load.practice(["submitText","readBeat"],{},{mic:false});
    a.quick(1);
    for(const text of [start,reply]){ a.submitText(text); await tick(); a.go(1900); await tick(); }
    const beat=a.state.beats[1];
    assert.match(beat.response.text,match,reply);
    assert.equal(a.readBeat(beat).follow,true,reply);
  }
});
