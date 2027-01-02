// AIを呼ぶ前に、全サーバー共通の受付で利用枠を確保する。時刻は日本時間。
const crypto = require("crypto");
const LIMIT = {
  ai: { person: 150, total: 1000, minute: 60, burst: 12, month: 31000 },
  owner: { person: 10, total: 100 }
};
function limits(env) {
  const out = { ...LIMIT.ai };
  // 公開先では既定より低い上限だけを指定できる。誤設定時には受付を閉じる。
  for (const [key, name] of Object.entries({total:"AI_DAY_LIMIT", month:"AI_MONTH_LIMIT", minute:"AI_MINUTE_LIMIT"})) {
    const v = env[name];
    if (v != null && v !== "") out[key] = /^\d+$/.test(v) ? Math.min(out[key], Number(v)) : 0;
  }
  return out;
}

// 事前の読み取りと加算を1回のEVALで行う。拒否時に他の人の残り枠を減らさない。
// KEYS: 停止、日、月、分、回線(日/分)、参加券、通話、混雑、オーナー照合(日/回線)
const GATE = `
local action, mode = ARGV[1], ARGV[2]
local daily, monthly, minute, person, burst = tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[5]), tonumber(ARGV[6]), tonumber(ARGV[7])
local price, owner = tonumber(ARGV[8]), ARGV[9] == '1'
local function get(i) return tonumber(redis.call('GET', KEYS[i]) or '0') end
local function inc(i,ttl,by)
  local n = redis.call('INCRBY',KEYS[i],by or 1)
  if n == (by or 1) then redis.call('EXPIRE',KEYS[i],ttl) end
  return n
end
if action == 'login' then
  if get(11) >= tonumber(ARGV[10]) then return {'limit-person'} end
  if get(10) >= tonumber(ARGV[11]) then return {'limit-total'} end
  inc(10,172800)
  inc(11,172800)
  return {'ok'}
end
if action == 'pause' then redis.call('SET',KEYS[1],1) end
if action == 'resume' then redis.call('DEL',KEYS[1]) end
if action == 'busy' then
  redis.call('SET',KEYS[9],1,'EX',30)
  return {'ok'}
end
local stopped = get(1)
local d,m,r = get(2),get(3),get(4)
local load = math.max(d/math.max(1,daily),m/math.max(1,monthly))
local level = load >= 0.9 and 2 or (load >= 0.7 and 1 or 0)
if action == 'status' or action == 'pause' or action == 'resume' then
  return {'status',stopped,d,m,r,level,redis.call('TTL',KEYS[9])}
end
local used = get(7)
local bought = tonumber(redis.call('HGET',KEYS[8],'paid') or '0')
local size = tonumber(redis.call('HGET',KEYS[8],'size') or '0')
if size ~= 0 and price ~= size then return {'ticket-mismatch'} end
if action == 'settle' then
  if size == 0 then return {'ticket-expired'} end
  if bought == 0 and not owner then
    if used + price > 30 then return {'tickets',used} end
    used = inc(7,172800,price)
    redis.call('HSET',KEYS[8],'paid',1)
  end
  return {'ok',used,level}
end
if action ~= 'admit' then return {'invalid'} end
if stopped ~= 0 then return {'paused'} end
if m >= monthly then return {'limit-month'} end
if d >= daily then return {'limit-total'} end
if get(5) >= person then return {'limit-person'} end
if get(9) ~= 0 or r >= minute or get(6) >= burst then return {'busy'} end
if not owner and bought == 0 and used + price > 30 then return {'tickets',used} end
local n = tonumber(redis.call('HGET',KEYS[8],'n') or '0')
local allowed = math.min(32,price*3+2)
if level == 1 then allowed = math.min(allowed,5) end
if level == 2 then allowed = math.min(allowed,2) end
if n >= allowed then return {'call-full'} end
if level > 0 and mode == 'evaluate' then return {'local-score'} end
if mode == 'evaluate' and not owner and bought == 0 then return {'local-score'} end
if level == 2 and get(5) >= 5 then return {'reserved'} end
if level == 1 and get(5) >= 20 then return {'reserved'} end
if mode ~= 'reply' and redis.call('HEXISTS',KEYS[8],mode) == 1 then return {'call-full'} end
inc(2,172800)
inc(3,2764800)
inc(4,120)
inc(5,172800)
inc(6,120)
redis.call('HSET',KEYS[8],'size',price,'n',n+1,mode,1)
if n == 0 then redis.call('EXPIRE',KEYS[8],1800) end
return {'ok',used,level,bought}
`;

function counter(deps, ticket, owner) {
  const {env} = deps;
  const now = (deps.now || Date.now)();
  const day = new Date(now + 32400000).toISOString().slice(0,10);
  const month = day.slice(0,7), min = Math.floor(now/60000);
  const sign = s => crypto.createHmac("sha256",env.KV_REST_API_TOKEN).update(day+"/"+s).digest("hex").slice(0,32);
  const ip = sign(deps.who || "unknown"), id = sign("wallet/"+(ticket?.wallet || ""));
  const prefix = "meegri:ai:"+day+":";
  const keys = ["meegri:paused",prefix+"total","meegri:month:"+month,"meegri:min:"+min,
    prefix+ip,prefix+"burst:"+min+":"+ip,prefix+"wallet:"+id,
    prefix+"call:"+id+":"+sign("call/"+(ticket?.call || "")), "meegri:busy",
    "meegri:owner:"+day+":total","meegri:owner:"+day+":"+ip];
  const cap = limits(env);
  async function run(action, mode="") {
    const args = [action,mode,cap.total,cap.month,cap.minute,cap.person,cap.burst,ticket?.count || 1,
      owner ? 1 : 0,LIMIT.owner.person,LIMIT.owner.total];
    const response = await deps.fetch(env.KV_REST_API_URL.replace(/\/+$/, "")+"/", {
      method:"POST", signal:AbortSignal.timeout(1500),
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.KV_REST_API_TOKEN},
      body:JSON.stringify(["EVAL",GATE,keys.length,...keys,...args])
    });
    if (!response.ok) throw Error("counter-down");
    const j=await response.json(), result=j?.result;
    if (j?.error || !Array.isArray(result) || !result.length || typeof result[0]!=="string" ||
        !result.slice(1).every(Number.isSafeInteger)) throw Error("counter-down");
    return result;
  }
  return { run, cap, day };
}
module.exports = { counter, LIMIT };
