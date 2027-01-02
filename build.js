// 編集元は引き続き単一HTML。公開時だけ、更新された部分だけを取り直せる形にする。
const fs=require("node:fs");
const path=require("node:path");
const {createHash}=require("node:crypto");
const {reviewed}=require("./lib/release.js");
function build(dir,env){
  fs.mkdirSync(path.join(dir,"assets"),{recursive:true});
  const asset=(text,ext)=>{
    const hash=createHash("sha256").update(text).digest("hex").slice(0,16);
    const name="assets/"+hash+"."+ext;
    fs.writeFileSync(path.join(dir,name),text);
    return name;
  };
  let html=fs.readFileSync(path.join(__dirname,"app/index.html"),"utf8");
  if(!reviewed(env)){
    html=html.replace("const SCRIPT_EDITION=false;","const SCRIPT_EDITION=true;")
      .replace(/AI会話は18歳以上向けです。/g,"参加券を使わずに何度でも。")
      .replace(/同じ推しと名前でAI会話をすると、前回の話もGoogleへ送ります。|AI会話では前回の話もGoogleへ送ります。/g,"")
      .replace("<head>",'<head>\n<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; form-action \'none\'">')
      .replace(/fetch\("\/api\/reply",/g,"disabledRequest(")
      .replace("const SCRIPT_EDITION=true;","const SCRIPT_EDITION=true;\nfunction disabledRequest(){return Promise.reject(Error('script-only'));}");
    if(html.includes('"/api/reply"') || !html.includes("const SCRIPT_EDITION=true;") || !html.includes("connect-src")) throw Error("script edition");
  }
  html=html.replace(/<!--[\s\S]*?-->/g,"")
    .replace(/<style>([\s\S]*?)<\/style>/,(_,css)=>'<link rel="stylesheet" href="/'+asset(css.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^ +/gm,""),"css")+'">')
    .replace(/<script>([\s\S]*?)<\/script>/,(_,js)=>{
      // 改行は保持。カメラのシェーダーなど複数行文字列の中身は変えない。
      const release=js.split("`").map((s,i)=>i%2?s:s.replace(/^[ \t]*\/\/[^\r\n]*/gm,"")).join("`");
      const src=asset(release,"js");
      return '<script defer src="/'+src+'"></script>';
    });
  const script=html.match(/<script defer src="([^"]+)"/);
  if(!script) throw Error("entry script");
  html=html.replace("</head>",'<link rel="preload" as="script" href="'+script[1]+'"></head>');
  fs.copyFileSync(path.join(__dirname,"app/cover.png"),path.join(dir,"cover.png"));
  fs.writeFileSync(path.join(dir,"index.html"),html);
}
if(require.main===module) build(path.join(__dirname,"dist"),process.env);
module.exports=build;
