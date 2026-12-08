"""Exercise genuine mouse, touch and keyboard input on the running local game UI."""
import json
import os
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def main(url):
    assert urlparse(url).hostname in {"localhost", "127.0.0.1", "::1"}
    project = Path(__file__).resolve().parents[2]
    bridge = subprocess.Popen(["node", "--import", "tsx", "tests/browser/target-room.ts"],
                              cwd=project, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
    def request(seat, **fields):
        bridge.stdin.write(json.dumps(dict(fields, seat=seat))+"\n")
        bridge.stdin.flush()
        result = json.loads(bridge.stdout.readline())
        assert "room" in result, result
        return result["room"]

    try:
        with sync_playwright() as pw:
            edge = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe"
            executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
            browser = pw.chromium.launch(headless=True, executable_path=executable)
            for touch in (False, True):
                size = (390,844) if touch else (1440,900)
                ctx=browser.new_context(viewport={"width":size[0],"height":size[1]},has_touch=touch,is_mobile=touch)
                actions,errors=[],[]
                def select(pg, button):
                    n = len(actions)
                    with pg.expect_response(lambda res: res.url.endswith("/api/table") and res.request.post_data_json.get("op")=="act"):
                        button.click()
                    assert len(actions) == n+1
                def open_view(seat):
                    pg=ctx.new_page()
                    def api(route):
                        data=route.request.post_data_json
                        if data["op"]=="act": actions.append(data)
                        route.fulfill(json={"room":request(seat,**data)})
                    pg.route("**/api/table",api)
                    pg.on("pageerror",lambda e:errors.append(str(e)))
                    pg.goto(url.rstrip("/")+"/?room=TARGET")
                    expect(pg.locator(".round-seat")).to_have_count(5)
                    return pg
                request(0,op="reset",size=5,scenario="stargaze")
                page=open_view(0)
                select(page,page.locator('[data-skill-choice="invoke"]'))
                board=page.locator("[data-stargaze]")
                expect(board).to_be_visible()
                initial=request(0,op="state")["decision"]["skillUI"]["layout"]["top"]
                expect(board.locator("[data-star-card]")).to_have_count(5)
                cards=board.locator(".painted-card-art")
                expect(cards).to_have_count(5)
                cards.first.scroll_into_view_if_needed()
                page.wait_for_function("Array.from(document.querySelectorAll('[data-star-card] img')).every(i=>i.complete&&i.naturalWidth>0)")
                spectator=open_view(-1)
                expect(spectator.locator("[data-stargaze]")).to_have_count(0)
                assert request(-1,op="state")["decision"] is None
                spectator.close()
                page.bring_to_front()
                def lane(zone):
                    return board.locator(f'[data-star-zone="{zone}"]')
                def card(id):
                    return board.locator(f'[data-star-card="{id}"]')
                def order(zone):
                    return lane(zone).locator("[data-star-card]").evaluate_all("els=>els.map(el=>Number(el.dataset.starCard))")
                cdp=ctx.new_cdp_session(page)
                def drag(id,target,before=False):
                    board.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
                    start=card(id).bounding_box()
                    end=target.bounding_box()
                    x,y=start["x"]+start["width"]/2,start["y"]+start["height"]/2
                    tx=end["x"]+(5 if before else end["width"]/2)
                    ty=end["y"]+end["height"]/2
                    assert 0<x<size[0] and 0<tx<size[0] and 0<y<size[1] and 0<ty<size[1],(x,y,tx,ty,size)
                    if touch:
                        def event(kind,x=None,y=None):
                            points=[] if x is None else [{"x":x,"y":y,"id":1,"radiusX":3,"radiusY":3}]
                            cdp.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":points})
                        event("touchStart",x,y)
                        for i in range(1,9):event("touchMove",x+(tx-x)*i/8,y+(ty-y)*i/8)
                        event("touchEnd")
                    else:
                        page.mouse.move(x,y);page.mouse.down();page.mouse.move(tx,ty,steps=9);page.mouse.up()
                drag(initial[0],lane("bottom").locator(".sg-stars-row"))
                assert order("bottom")==[initial[0]],(touch,order("bottom"))
                drag(initial[4],card(initial[1]),True)
                assert order("top")==[initial[4],initial[1],initial[2],initial[3]]
                drag(initial[2],card(initial[0]),True)
                assert order("bottom")==[initial[2],initial[0]]
                # Tab-accessible controls must support both reordering and cross-lane movement.
                card(initial[3]).focus();page.keyboard.press("Enter")
                forward=board.get_by_role("button",name="前移",exact=True)
                forward.focus();page.keyboard.press("Enter")
                assert order("top")==[initial[4],initial[3],initial[1]]
                board.get_by_role("button",name="移至牌堆底",exact=True).click()
                assert order("bottom")==[initial[2],initial[0],initial[3]]
                assert len(actions)==1 and request(-1,op="state")["decision"] is None
                assert request(0,op="state")["decision"]["skillUI"]["layout"]=={"top":initial,"bottom":[]}
                expect(board).to_contain_text("牌堆底第3张")
                board.get_by_role("button",name="确认牌序").click()
                expect(board).to_have_count(0)
                state=request(0,op="state")
                assert [c["id"] for c in state["game"]["players"][0]["hand"]]==[initial[4],initial[1]]
                assert json.loads(actions[-1]["layout"])=={"top":[initial[4],initial[1]],"bottom":[initial[2],initial[0],initial[3]]}
                assert len(actions)==2
                request(0,op="reset",size=5,scenario="rende");page.reload()
                skills=page.locator("[data-skill-controls]")
                page.get_by_role("button", name="发动技能",exact=True).click()
                select(page,skills.locator(".sg-skill-name").filter(has_text="仁德"))
                choose=page.locator('.hand-row [data-batch-card]')
                expect(choose).to_have_count(2)
                before=len(actions)
                choose.nth(0).click();choose.nth(1).click()
                assert len(actions)==before
                select(page,page.locator('[data-batch-submit]'))
                assert len(json.loads(actions[-1]['cardIds']))==2
                expect(skills).to_contain_text("已选牌")
                select(page,page.locator('.round-seat[data-seat="1"]'))
                expect(skills.locator(".sg-skill-choice")).to_have_count(0)
                assert request(1,op="state")["game"]["players"][1]["handCount"]==2
                request(0,op="reset",size=5,scenario="mountSoul")
                page.reload()
                skills=page.locator("[data-skill-controls]")
                page.get_by_role("button", name="发动技能",exact=True).click()
                select(page,skills.locator(".sg-skill-name").filter(has_text="龙魂"))
                soul_cards=page.locator('.hand-row [data-batch-card]')
                expect(soul_cards).to_have_count(2)
                before=len(actions);soul_cards.nth(0).click()
                assert len(actions)==before
                soul_cards.nth(1).click()
                select(page,page.locator('[data-batch-submit]'))
                assert len(json.loads(actions[-1]['cardIds']))==2
                select(page,page.locator('.round-seat[data-seat="1"]'))
                expect(skills.locator(".sg-skill-choice")).to_have_count(0)
                assert request(1,op="state")["game"]["players"][1]["hp"] == 2
                for scenario in ("soulDodgeSingle","soulDodgeDouble","soulDodgeBlocked"):
                    opening=request(1,op="reset",size=5,scenario=scenario)
                    hp=opening["game"]["players"][0]["hp"]
                    def choose_attacker(match):
                        decision=request(1,op="state")["decision"]
                        option=next(o for o in decision["options"] if match(o))
                        return request(1,op="act",decisionId=decision["id"],optionId=option["id"])
                    slash=next(c["id"] for c in opening["game"]["players"][1]["hand"] if c["name"]=="杀")
                    choose_attacker(lambda o:o["id"]=="card:"+str(slash))
                    choose_attacker(lambda o:o.get("targetSeat")==0)
                    if scenario=="soulDodgeBlocked":
                        choose_attacker(lambda o:o["id"]=="invoke")
                    page.reload()
                    response=page.get_by_role("button",name="龙魂 · 用梅花打出闪",exact=True)
                    if scenario=="soulDodgeBlocked":
                        expect(response).to_have_count(0)
                        assert request(0,op="state")["game"]["players"][0]["hp"]==hp-1
                        continue
                    select(page,response)
                    panel=page.locator("[data-card-batch]")
                    materials=page.locator('.hand-row [data-batch-card]')
                    private=request(0,op="state")["decision"]
                    public=request(-1,op="state")
                    assert public["decision"] is None and all("hand" not in p for p in public["game"]["players"])
                    assert all(c["suit"]=="梅花" and c["name"]!="闪" for c in private["multiCards"]["cards"])
                    if scenario=="soulDodgeSingle":
                        expect(materials).to_have_count(1);select(page,materials.first)
                    else:
                        expect(materials).to_have_count(2)
                        materials.first.click()
                        expect(panel.locator("[data-batch-submit]")).to_be_enabled()
                        select(page,panel.locator("[data-batch-submit]"))
                    assert len(json.loads(actions[-1]["cardIds"]))==1
                    assert request(0,op="state")["game"]["players"][0]["hp"]==hp
                request(0,op="reset",size=5,scenario="shadowArmy")
                page.reload()
                page.get_by_role("button", name="发动技能",exact=True).click()
                select(page,skills.locator(".sg-skill-name").filter(has_text="飞军"))
                select(page,skills.locator('[data-skill-choice^="card:"]').first)
                select(page,page.locator('.round-seat[data-seat="1"]'))
                recipient=open_view(1)
                select(recipient,recipient.locator('[data-skill-choice^="card:"]').first)
                expect(skills.locator(".sg-skill-choice")).to_have_count(0)
                assert request(0,op="state")["game"]["players"][0]["handCount"] == 3
                recipient.close()
                request(0,op="reset",size=5,scenario="awakenedDengAi")
                page.reload()
                page.get_by_role("button", name="发动技能",exact=True).click()
                acquired=skills.locator(".sg-skill-name").filter(has_text="急袭")
                expect(acquired).to_contain_text("获得")
                acquired.click()
                fields=skills.locator('[data-skill-choice^="jixi:"]')
                expect(fields).to_have_count(3)
                expect(fields.first).to_contain_text("田")
                select(page,fields.first)
                expect(skills).to_contain_text("已选牌")
                select(page,page.locator('.round-seat[data-seat="1"]'))
                select(page,page.get_by_role("button",name="随机一张手牌",exact=True))
                expect(skills.locator(".sg-skill-choice")).to_have_count(0)
                assert request(0,op="state")["game"]["players"][0]["handCount"]==1
                assert not errors,errors
                ctx.close()
            browser.close()
        print("Desktop and mobile passed: artwork, mouse, touch, keyboard, private draft, canonical draw order, gift cards, avatar targets, Dragon Soul, Flying Army and awakened Raid.")
    finally:
        bridge.stdin.close()
        bridge.wait()


if __name__=="__main__":
    main(sys.argv[1])
