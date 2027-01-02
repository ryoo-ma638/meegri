"""受付のLuaを実行する追加検査。fakeredis[lua] のみで完結し、外部サービスは使わない。"""
from pathlib import Path
from itertools import count
import fakeredis

source = (Path(__file__).resolve().parents[1] / "lib/limit.js").read_text()
gate = source.split("const GATE = `", 1)[1].split("`;", 1)[0]
meter = """local calls=1
local function meter(...)
  calls=calls+1
  return redis.call(...)
end
local function run()
""" + gate.replace("redis.call(", "meter(") + """
end
local result=run()
table.insert(result,calls)
return result"""


class Lobby:
    def __init__(self):
        self.db = fakeredis.FakeRedis(decode_responses=True)
        self.ids = count()
        self.commands = 0
        self.now = 1800000000000

    def run(self, who, call=0, price=3, phase=100, mode="reply", action="admit",
            network=None, seq=None, cost=2000, budget=2000000):
        ip = str(who if network is None else network)
        keys = ["pause","day","month","minute","net"+ip,"burst"+ip,"used"+str(who),
                f"call{who}-{call}","busy","admin","admin"+ip,"hold"+str(who),
                "rev"+str(who),"old","cost","stats"]
        args = [action,mode,120,3600,60,36,12,price,0,10,100,self.now,
                seq or f"s{next(self.ids)}",cost,budget,phase,1000,100,550,1000]
        result = self.db.eval(meter,len(keys),*keys,*args)
        self.commands += result.pop()
        return result

    def talk(self, who, mode="reply", **opts):
        seq = f"s{next(self.ids)}"
        result = self.run(who,mode=mode,seq=seq,**opts)
        if result[0] == "ok":
            action = "settle" if mode == "reply" else "finish"
            assert self.run(who,seq=seq,mode=mode,action=action,**opts)[0] == "ok"
        return result[0]


def surge(n, shared=False):
    lobby = Lobby()
    players = list(range(n))
    for turn in range(4):
        players = [i for i in players if lobby.talk(i,network=0 if shared else i) == "ok"]
        assert len(players) == min(n,3 if shared else 12)
        lobby.now += 6000
    if n == 10 and not shared:
        lobby.now += 6000
        coaching = [lobby.talk(i,mode="evaluate") for i in players]
        assert coaching == ["ok"]*2 + ["local-score"]*8
    print(n, "shared" if shared else "separate", "4 replies",len(players),"commands",lobby.commands)


if __name__ == "__main__":
    for size in (10,100,1000):
        surge(size)
    surge(10,True)
    l = Lobby()
    assert l.run(1,price=20,seq="first")[0] == "ok"
    assert l.run(1,call=1,price=20)[0] == "in-flight"
    assert l.run(1,price=20,seq="first",action="settle")[1] == 20
    assert l.run(1,price=20,seq="first",action="settle")[0] == "ticket-expired"
    l.db.set("pause",1)
    assert l.run(1,price=20)[:4] == ["paused",1,0,1]
    assert l.run(1,price=20,action="receipt")[1:5] == [1,0,1,2]
    assert l.run(1,price=20)[1] == 1
    l = Lobby()
    assert l.talk(2,price=5) == "ok"
    l.now += 1820000
    assert l.run(2,price=5)[:2] == ["call-full",1]
    assert l.run(2,price=5,action="receipt")[1] == 1
    l = Lobby()
    assert l.talk(0,mode="closing") == "ok"
    assert l.run(0,action="receipt")[1] == 0
    l.db.set("day",108)
    for _ in range(2):
        assert l.talk(2,price=20) == "ok"
    assert l.run(2,price=20)[:4] == ["call-full",2,2,2]
    l = Lobby()
    l.db.set("day",36)
    assert l.run(1,phase=30)[0] == "later"
    assert l.talk(1,phase=55) == "ok"
    assert l.run(2,budget=500)[0] == "limit-month"
    assert l.run(2,budget=1000)[0] == "budget"
    assert l.run(1,action="status")[7] == 550
    l = Lobby()
    l.now += 59000
    for i in range(12):
        assert l.talk(i) == "ok"
    l.now += 1500
    assert l.run(20)[0] == "busy"
    l.now += 59000
    assert l.talk(20) == "ok"
    print("settlement, expiry, savings, pacing, budget and minute boundary passed")
