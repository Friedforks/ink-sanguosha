"""Test Dragon Soul's single and double dodge on the actual five-player HTTP table and client."""
import argparse
import json
import runpy
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

live=runpy.run_path(str(Path(__file__).with_name("live-table.py")))
request=live["table_request"]

def check_privacy(room,seat):
    assert room["decision"] is None
    assert all("hand" not in p for p in room["game"]["players"])
    return room["game"]["players"][seat]["handCount"]

def verify(url,browser):
    clients=[browser.new_context(viewport={"width":1150,"height":890}) for _ in range(5)]
    viewer=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    needed={1,2}
    try:
        # Real shuffles only. Reject a sample with a printed dodge or insufficient clubs.
        for attempt in range(1,81):
            if not needed:break
            code=request(url,clients[0],"create",size=5,mode="identity",draftMode="free",ruleset="all",name="房主")["code"]
            tab=None
            try:
                for i,ctx in enumerate(clients):
                    if i:request(url,ctx,"join",code,name="席"+str(i))
                    request(url,ctx,"seat",code,kind="human",index=i)
                request(url,viewer,"join",code,name="观战")
                room=request(url,clients[0],"start",code)
                lord=next(p["seat"] for p in room["game"]["players"] if p.get("role")=="主公")
                zhao=(lord+1)%5
                picks=("关羽","神赵云","孙坚","甘宁","吕蒙")
                for _ in range(7):
                    who,room,d=live["current_decision"](url,code,clients,viewer)
                    if not all(o["id"].startswith(("hero:","faction:")) for o in d["options"]):break
                    key="hero:"+picks[(who-lord)%5] if d["options"][0]["id"].startswith("hero:") else "faction:蜀"
                    live["act"](url,code,clients[who],d,next(o for o in d["options"] if o["id"]==key))
                assert who==lord and "出牌阶段" in d["prompt"]
                defender=request(url,clients[zhao],"state",code)["game"]["players"][zhao]
                clubs=[c["id"] for c in defender["hand"] if c["suit"]=="梅花"]
                if any(c["name"]=="闪" for c in defender["hand"]) or not clubs:continue
                count=2 if 2 in needed and len(clubs)>=2 else 1
                if count not in needed:continue
                hand={c["id"]:c for c in room["game"]["players"][lord]["hand"]}
                slash=next((o for o in d["options"] if o["id"].startswith("card:") and
                            hand[o["cardId"]]["name"] in ("杀","雷杀","火杀")),None)
                if not slash:slash=next((o for o in d["options"] if o["id"].startswith("wusheng:")),None)
                if not slash:continue
                targets=live["act"](url,code,clients[lord],d,slash)["decision"]
                live["act"](url,code,clients[lord],targets,next(o for o in targets["options"] if o.get("targetSeat")==zhao))
                tab=clients[zhao].new_page()
                if count==2:tab.set_viewport_size({"width":390,"height":844})
                errors=[];posts=[]
                tab.on("pageerror",lambda e:errors.append(str(e)))
                def record(r):
                    if r.url.endswith("/api/table") and r.method=="POST" and r.post_data_json.get("op")=="act":posts.append(r.post_data_json)
                tab.on("request",record)
                tab.goto(url+"/?room="+code)
                trigger=tab.locator(".decision-panel").get_by_role("button",name="龙魂 · 用梅花打出闪",exact=True)
                expect(trigger).to_be_visible()
                trigger.click()
                panel=tab.locator("[data-card-batch]")
                expect(panel).to_be_visible()
                assert check_privacy(request(url,viewer,"state",code),zhao)==len(defender["hand"])
                other=request(url,clients[(zhao+1)%5],"state",code)
                assert other["decision"] is None and "hand" not in other["game"]["players"][zhao]
                pending=request(url,clients[zhao],"state",code)["decision"]["multiCards"]
                attacker_before=request(url,clients[lord],"state",code)["game"]["players"][lord]["handCount"]
                assert pending["min"]==1 and pending["max"]==min(2,len(clubs))
                assert {p["id"] for p in pending["cards"]}==set(clubs)
                for i in clubs[:count]:
                    tab.locator(f'.hand-row [data-batch-card="{i}"]').click()
                if len(clubs)>1:
                    assert len(posts)==1
                    expect(panel).to_contain_text("一张梅花就能打出闪")
                    panel.locator("[data-batch-submit]").click()
                expect(panel).to_have_count(0)
                assert [p["optionId"] for p in posts]==["longhun:闪","cards-batch"]
                assert json.loads(posts[1]["cardIds"])==clubs[:count]
                if count==2:
                    discard_decision=request(url,clients[zhao],"state",code)["decision"]
                    assert [o["id"] for o in discard_decision["options"]]==["hand"]
                    assert "hand" not in request(url,clients[zhao],"state",code)["game"]["players"][lord]
                    discard=tab.get_by_role("button",name="一张随机手牌",exact=True)
                    expect(discard).to_be_visible()
                    discard.click()
                resolved=request(url,clients[zhao],"state",code)
                p=resolved["game"]["players"][zhao]
                assert p["hp"]==defender["hp"] and p["handCount"]==len(defender["hand"])-count
                assert not {c["id"] for c in p["hand"]}.intersection(clubs[:count])
                assert resolved["game"]["players"][lord]["handCount"]==attacker_before-(1 if count==2 else 0)
                assert check_privacy(request(url,viewer,"state",code),zhao)==p["handCount"]
                assert not errors,errors
                needed.remove(count)
                print(f"PASS natural five-player deal {attempt}: {count} club(s) as dodge; no printed dodge, HP held, private hand hidden.")
            finally:
                if tab:tab.close()
                request(url,clients[0],"close",code)
        assert not needed,f"Could not deal remaining scenarios {needed} in 80 natural deals"
    finally:
        for ctx in clients+[viewer]:ctx.close()

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("url")
    url=parser.parse_args().url.rstrip("/")
    assert urlparse(url).hostname in {"localhost","127.0.0.1","::1"}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=live["browser_path"]())
        try:verify(url,browser)
        finally:browser.close()
