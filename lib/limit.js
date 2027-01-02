// 日付の基準は日本時間。公開時は、回数・見積もり額・回線の全条件を満たす時だけ受付。
const crypto = require("crypto");
const LIMIT = {
  ai: { person: 36, total: 120, minute: 60, burst: 12, month: 3600, microUSD: 2000000 },
  owner: { person: 10, total: 100 }
};
function limits(env) {
  const out = { ...LIMIT.ai };
  for (const [key,name] of Object.entries({total:"AI_DAY_LIMIT", month:"AI_MONTH_LIMIT", minute:"AI_MINUTE_LIMIT", microUSD:"AI_MONTH_MICRO_USD"})) {
    const v=env[name];
    if (v != null && v !== "") out[key]=/^\d+$/.test(v)?Math.min(out[key],Number(v)):0;
  }
  return out;
}

// 一度の受付で、残高・直近60秒・時間帯の残り・費用見込みを同時に判定。
// 1〜11は従来の集計、12〜16は仮押さえ、更新番号、予備、費用、当日統計。
const GATE = `
local action,mode=ARGV[1],ARGV[2]
local daily,monthly,minute,person,burst=tonumber(ARGV[3]),tonumber(ARGV[4]),tonumber(ARGV[5]),tonumber(ARGV[6]),tonumber(ARGV[7])
local price,owner=tonumber(ARGV[8]),ARGV[9]=='1'
local now,seq,estimate,maxCost,phase=tonumber(ARGV[12]),ARGV[13],tonumber(ARGV[14]),tonumber(ARGV[15]),tonumber(ARGV[16])
local input,output,billed,delay=tonumber(ARGV[17]),tonumber(ARGV[18]),tonumber(ARGV[19]),tonumber(ARGV[20])
local function num(x) return tonumber(x or 0) end
local function get(i) return num(redis.call('GET',KEYS[i])) end
local function inc(i,ttl,by)
 local n=redis.call('INCRBY',KEYS[i],by or 1)
 if n==(by or 1) then redis.call('EXPIRE',KEYS[i],ttl) end
 return n
end
-- 直近60秒の時刻だけを残す。正は新しい通話、負はその続き。最大60要素。
local function rolling(raw)
 local list,starts,short={},0,0
 if raw then
  for _,stamp in ipairs(cjson.decode(raw)) do
   local age=now-math.abs(stamp)
   if age<60000 then
    list[#list+1]=stamp
    if stamp>0 then starts=starts+1 end
    if age<3000 then short=short+1 end
   end
  end
 end
 return list,starts,short
end
local function append(i,list,fresh)
 list[#list+1]=fresh and now or -now
 redis.call('SET',KEYS[i],cjson.encode(list),'EX',120)
end
if action=='login' then
 if get(11)>=tonumber(ARGV[10]) then return {'limit-person'} end
 if get(10)>=tonumber(ARGV[11]) then return {'limit-total'} end
 if mode~='valid' then inc(10,172800) inc(11,172800) end
 return {'ok'}
end
if action=='pause' then redis.call('SET',KEYS[1],1) end
if action=='resume' then redis.call('DEL',KEYS[1]) end
if action=='busy' then redis.call('SET',KEYS[9],1,'EX',30) return {'ok'} end
local status=action=='status' or action=='pause' or action=='resume'
local values=redis.call('MGET',KEYS[1],KEYS[2],KEYS[3],KEYS[15],KEYS[7],KEYS[13],KEYS[5],KEYS[9],KEYS[4],KEYS[6],KEYS[16],KEYS[12])
local stopped,d,m,cost,used,rev,network,busy=unpack(values)
stopped,d,m,cost,used,rev,network,busy=num(stopped),num(d),num(m),num(cost),num(used),num(rev),num(network),num(busy)
local stats=values[11] and cjson.decode(values[11]) or {}
local function stat(k,v) stats[k]=(stats[k] or 0)+(v or 1) end
local function flush() redis.call('SET',KEYS[16],cjson.encode(stats),'EX',172800) end
local load=math.max(d/math.max(1,daily),m/math.max(1,monthly),cost/math.max(1,maxCost))
local level=load>=0.9 and 2 or (load>=0.7 and 1 or 0)
if status then
 local result={'status',stopped,d,m, #rolling(values[9]),level,redis.call('TTL',KEYS[9]),cost}
 for _,name in ipairs({'reply','closing','evaluate','ok','error','input','output','slow','unknown','reduced'}) do
  table.insert(result,stats[name] or 0)
 end
 return result
end
local call=KEYS[8]
local a=redis.call('HMGET',call,'size','paid','n','answers','charge','pending','closed','started','req','hold')
local size,paid,n,answers,charge,pending,closed,started=num(a[1]),num(a[2]),num(a[3]),num(a[4]),num(a[5]),num(a[6]),num(a[7]),num(a[8])
local function update(by)
 used=inc(7,172800,by)
 rev=inc(13,172800)
end
local function interrupt()
 if closed==0 and paid==1 and charge>answers then
  update(answers-charge)
  charge=answers
  stat('reduced') flush()
 end
 if size>0 then redis.call('HSET',call,'closed',1,'charge',charge,'pending',0) end
end
if size~=0 and price~=size then return {'ticket-mismatch'} end
if action=='receipt' then
 if pending>0 and pending<=now then interrupt() pending=0 end
 return {'ok',used,level,charge,rev,pending>now and 1 or 0}
end
if action=='settle' or action=='finish' or action=='failed' then
 if size==0 or closed>0 or a[9]~=seq then return {'ticket-expired'} end
 if pending==0 then return {'ticket-expired'} end
 if now>=pending then interrupt() return {'ticket-expired'} end
 redis.call('HSET',call,'pending',0)
 if values[12]==seq then redis.call('DEL',KEYS[12]) end
 if billed>=0 then
  inc(15,2764800,billed-num(a[10]))
  stat('input',input) stat('output',output)
 else stat('unknown') end
 if delay>3000 then stat('slow') end
 if action=='failed' then
  stat('error')
  if mode=='reply' then interrupt() end
 else
  stat('ok')
  if mode=='reply' then
   if paid==0 and not owner then
    if used+price>30 then return {'tickets',used} end
    update(price)
    charge=price
    redis.call('HSET',call,'paid',1,'charge',charge)
   end
   redis.call('HINCRBY',call,'answers',1)
  end
 end
 flush()
 return {'ok',used,level,charge,rev}
end
if action~='admit' then return {'invalid'} end
if pending>now then return {'in-flight'} end
if pending>0 then interrupt() return {'ticket-expired'} end
local function deny(reason,wait)
 if mode=='reply' and size>0 and closed==0 then interrupt() end
 return {reason,used,level,charge,rev,wait or 0}
end
if closed==1 or (started>0 and now-started>=1800000) then return deny('call-full') end
if stopped~=0 then return deny('paused',30) end
if m>=monthly or cost>=maxCost then return deny('limit-month') end
if d>=daily then return deny('limit-total') end
if network>=person then return deny('limit-person',300) end
if busy>0 then return deny('busy',math.max(1,redis.call('TTL',KEYS[9]))) end
if not owner and paid==0 and used+price>30 then return deny('tickets') end
local allowed=math.min(32,price*3+2,level==2 and 2 or (level==1 and 5 or 32))
if n>=allowed then return deny('call-full') end
if mode~='reply' and (level>0 or (mode=='evaluate' and not owner and paid==0)) then return {'local-score'} end
if level>0 and network>=(level==1 and 20 or 5) and n==0 then return deny('reserved',300) end
if mode~='reply' and redis.call('HEXISTS',call,mode)==1 then return {'call-full'} end
if cost+estimate>maxCost then return deny('budget',300) end
-- 朝・昼に全日分を使い切らない。未使用分は後の時間帯でも使える。
if n==0 and d>=math.ceil(daily*phase/100) then return deny('later',120) end
local global,starts,short=rolling(values[9])
local localNet,shared=rolling(values[10])
local window=#global
local function wait(list) return math.max(1,math.ceil((60000-now+math.abs(list[1] or now))/1000)) end
if window>=minute then return deny('busy',wait(global)) end
if #localNet>=burst then return deny('busy',wait(localNet)) end
if short>=math.max(1,math.ceil(minute/5)) then return deny('busy',3) end
if mode~='reply' and window>=math.floor(minute*0.7) then return {'local-score'} end
-- 新規通話を絞り、続きの返事を優先する。利用がない予約枠は持ち越さない。
if n==0 and (starts>=math.max(1,math.floor(minute/5)) or shared>=math.ceil(burst/4)) then
 return deny('busy',60)
end
if paid==0 and not owner and mode=='reply' then
 if not redis.call('SET',KEYS[12],seq,'NX','EX',12) then return {'in-flight'} end
end
inc(2,172800) inc(3,2764800) inc(5,172800) inc(15,2764800,estimate)
append(4,global,n==0) append(6,localNet,n==0)
redis.call('HSET',call,'size',price,'n',n+1,mode,1,'pending',now+10000,'req',seq,'hold',estimate)
if n==0 then redis.call('HSET',call,'started',now) redis.call('EXPIRE',call,172800) end
stat(mode)
flush()
return {'ok',used,level,paid}
`;

function counter(deps,ticket,owner) {
  const {env}=deps, clock=deps.now || Date.now, start=clock();
  const date=new Date(start+32400000), today=date.toISOString().slice(0,10);
  const day=ticket?.receiptDay || today, month=day.slice(0,7);
  const sign=s=>crypto.createHmac("sha256",env.KV_REST_API_TOKEN).update(day+"/"+s).digest("hex").slice(0,32);
  const ip=sign(deps.who||"unknown"), id=sign("wallet/"+(ticket?.wallet||""));
  // 本番は従来の停止・日・月・参加券を引き継ぐ。
  const root=env.VERCEL_ENV==="production"?"meegri:":
    env.VERCEL_ENV==="preview"?"meegri:preview:":"meegri:local:";
  const prefix=root+"ai:"+day+":", key=prefix+"call:"+id+":"+sign("call/"+(ticket?.call||""));
  const keys=[root+"paused",prefix+"total",root+"month:"+month,root+"window-v2",
    prefix+ip,prefix+"window-v2:"+ip,prefix+"wallet:"+id,key,root+"busy",
    root+"owner:"+day+":total",root+"owner:"+day+":"+ip,
    prefix+"hold:"+id,prefix+"rev:"+id,root+"starts",root+"cost:"+month,prefix+"stats-v2"];
  const cap=limits(env), seq=crypto.randomBytes(16).toString("hex");
  const hour=date.getUTCHours(), phase=hour<9?30:hour<15?55:hour<19?75:100;
  async function run(action,mode="",meta={}) {
    const now=clock();
    const args=[action,mode,cap.total,cap.month,cap.minute,cap.person,cap.burst,ticket?.count||1,
      owner?1:0,LIMIT.owner.person,LIMIT.owner.total,now,seq,meta.estimate||0,cap.microUSD,phase,
      meta.input||0,meta.output||0,meta.billed??-1,Math.max(0,now-start)];
    const response=await deps.fetch(env.KV_REST_API_URL.replace(/\/+$/, "")+"/",{
      method:"POST",signal:AbortSignal.timeout(750),
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.KV_REST_API_TOKEN},
      body:JSON.stringify(["EVAL",GATE,keys.length,...keys,...args])
    });
    if (!response.ok) throw Error("counter-down");
    const j=await response.json(),result=j?.result;
    if(j?.error||!Array.isArray(result)||typeof result[0]!=="string"||
       !result.slice(1).every(Number.isSafeInteger)) throw Error("counter-down");
    return result;
  }
  return {run,cap,day};
}
module.exports={counter,LIMIT};
