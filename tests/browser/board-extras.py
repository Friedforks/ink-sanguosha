"""Exercise face-down seats, individual public cards and social effects across browser sessions."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import urlparse
from table_tools import open_tools, close_tools
from playwright.sync_api import expect, sync_playwright

MONITOR = """
window.seenGifts=[];window.giftGeometry=[]
new MutationObserver(records=>{
  for(const record of records)for(const n of record.addedNodes)if(n.nodeType===1){
    const effects=[...(n.matches('.emote-animation')?[n]:[]),...n.querySelectorAll('.emote-animation')]
    for(const e of effects){
      window.seenGifts.push([Number(e.dataset.emoteFrom),Number(e.dataset.emoteTo),e.dataset.emoteKind])
      const stage=e.parentElement, stageBox=stage.getBoundingClientRect(), travel=e.querySelector('.emote-travel')
      const gap=(point,to)=>{
        const seat=stage.querySelector('.round-seat[data-seat="'+to+'"]').getBoundingClientRect()
        const left=stageBox.width*parseFloat(point.style.left)/100,top=stageBox.height*parseFloat(point.style.top)/100
        return Math.hypot(left+stageBox.x-(seat.x+seat.width/2),top+stageBox.y-(seat.y+seat.height/2))
      }
      window.giftGeometry.push([gap(travel,e.dataset.emoteFrom),gap(e.querySelector('.emote-arrival'),e.dataset.emoteTo),getComputedStyle(travel).display])
    }
  }
}).observe(document,{subtree:true,childList:true})
"""


def live_room(browser, origin):
    """Only this mode creates a real room, using five browser identities and zero model calls."""
    origin=origin.rstrip("/")
    contexts=[browser.new_context(viewport={"width":390 if i else 1280,"height":840},has_touch=i>0) for i in range(5)]
    code=None
    def post(seat, op, **data):
        response=contexts[seat].request.post(origin+"/api/table",data=dict(code=code,op=op,**data))
        assert response.ok,(op,response.status,response.text()[:220])
        return response.json()["room"]
    try:
        code=post(0,"create",name="一席",size=5)["code"]
        for i in range(5):
            if i:post(i,"join",name=f"测试席{i+1}")
            post(i,"seat",index=i,kind="human")
        room=post(0,"start")
        for _ in range(12):
            if room["game"]["phase"]!="选将":break
            i=room["pendingSeat"]
            d=post(i,"state")["decision"]
            room=post(i,"act",decisionId=d["id"],optionId=d["options"][0]["id"])
        assert room["game"]["phase"]!="选将"
        pages=[]
        for ctx in contexts[:2]:
            ctx.add_init_script(MONITOR)
            page=ctx.new_page()
            page.goto(origin+"/?room="+code)
            expect(page.locator(".round-seat")).to_have_count(5)
            pages.append(page)
        before=post(0,"state")
        open_tools(pages[0],"互动")
        pages[0].locator(".emote-tools summary").click()
        pages[0].get_by_label("表情目标席位").select_option("1")
        pages[0].get_by_role("button",name="送出鲜花").click()
        for page in pages:
            page.wait_for_function("seenGifts.some(e=>e[0]===0 && e[1]===1 && e[2]==='flower')",timeout=14000)
        after=post(0,"state")
        assert after["decisionDeadline"]==before["decisionDeadline"] and after["chat"]==before["chat"]
        print("Five independently seated humans finished the draft. Two live browsers saw the same flower with an unchanged decision deadline and chat.")
    finally:
        if code:assert post(0,"close")["phase"]=="closed"
        for ctx in contexts:ctx.close()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("--captures",type=Path)
    parser.add_argument("--site-ui",action="store_true",help="Load a deployed UI, running the game API in the local engine fixture")
    parser.add_argument("--live-only",action="store_true",help="Create and close a real five-person room on the supplied site")
    args=parser.parse_args()
    uri=urlparse(args.url)
    assert uri.hostname in {"localhost","127.0.0.1","::1"} or ((args.site_ui or args.live_only) and uri.scheme=="https" and (uri.hostname or "").endswith(".chatgpt.site"))
    edge=Path(os.environ.get("PROGRAMFILES(X86)",""))/"Microsoft/Edge/Application/msedge.exe"
    exe=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
    if args.live_only:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=exe)
            try:live_room(browser,args.url)
            finally:browser.close()
        return
    root=Path(__file__).resolve().parents[2]
    source=subprocess.Popen(["node","--import","tsx","tests/browser/board-room.ts"],cwd=root,
                    stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding="utf-8")
    def api(uid,op,**fields):
        source.stdin.write(json.dumps(dict(uid=uid,op=op,**fields))+"\n")
        source.stdin.flush()
        return json.loads(source.stdout.readline())
    errors=[]
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=exe)
            for width in (1360,320):
                api("seat0","reset")
                def client(uid,reduce=False):
                    ctx=browser.new_context(viewport={"width":width,"height":900 if width>500 else 820},has_touch=width<500,reduced_motion="reduce" if reduce else "no-preference",service_workers="block")
                    ctx.add_init_script(MONITOR)
                    page=ctx.new_page()
                    page.on("pageerror",lambda e:errors.append(str(e)))
                    def respond(route):
                        result=api(uid,**route.request.post_data_json)
                        route.fulfill(status=result.pop("status",200),json=result)
                    page.route("**/api/table",respond)
                    page.goto(args.url.rstrip("/")+"/?room=BOARDX")
                    expect(page.locator(".round-seat")).to_have_count(8)
                    return ctx,page
                a,actor=client("seat0")
                b,viewer=client("observer",True)
                actor.locator('.round-seat[data-seat="1"]').scroll_into_view_if_needed()
                seat=actor.locator('.round-seat[data-seat="1"]')
                expect(seat).to_have_attribute("data-face","down")
                expect(seat.locator(".seat-card-back")).to_contain_text("已翻面")
                assert seat.locator(".seat-card-back").evaluate("n=>getComputedStyle(n).backfaceVisibility==='hidden'")
                reduced=viewer.locator(".seat-faces").first.evaluate("n=>getComputedStyle(n).transitionDuration")
                assert float(reduced.removesuffix("s"))<.005, reduced
                expect(seat).to_have_attribute("aria-label", re.compile("已翻面"))
                open_tools(actor,"牌区")
                results=actor.locator('[data-card-row="1"] [data-table-card]')
                expect(results).to_have_count(4)
                for name in ("诸葛连弩","八卦阵","乐不思蜀","闪电"):
                    open_tools(actor,"牌区")
                    card=actor.locator('[data-card-row="1"] button').filter(has_text=name)
                    expect(card).to_be_visible()
                    expect(card.locator(".table-card-thumb")).to_be_visible()
                    card.click()
                    detail=actor.get_by_role("dialog")
                    expect(detail.get_by_role("heading",name=name,exact=True)).to_be_visible()
                    expect(detail.locator(".seat-zone-card")).to_have_count(1)
                    assert len(detail.locator(".seat-zone-card p").inner_text())>=8
                    expect(detail.locator(".seat-zone-art")).to_be_visible()
                    detail.get_by_role("button",name="关闭").click()
                actor.locator('[data-owner-seat="1"][data-seat-zone=judge]').click()
                expect(actor.get_by_role("dialog").locator(".seat-zone-card")).to_have_count(2)
                actor.keyboard.press("Escape")
                if args.captures:
                    args.captures.mkdir(parents=True,exist_ok=True)
                    actor.evaluate("window.scrollBy(0,document.querySelector('.round-board').getBoundingClientRect().top-document.querySelector('.topbar').getBoundingClientRect().height-4)")
                    actor.locator(".round-board").screenshot(path=str(args.captures/f"board-{width}.png"),animations="disabled")
                api("seat0","turnCard")
                expect(seat).to_have_attribute("data-face","up",timeout=7000)
                assert actor.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                actor.locator(".personal-hand .hand-card.legal .printed-card").first.click()
                legal_target=actor.locator(".round-seat[data-targetable=true]").first
                expect(legal_target).to_be_visible()
                target_decision=api("seat0","state")["room"]["decision"]["id"]
                open_tools(actor,"牌区")
                actor.locator('[data-card-row="1"] button').first.click()
                actor.get_by_role("dialog").get_by_role("button",name="关闭").click()
                actor.get_by_role("button",name="房间聊天",exact=True).click()
                actor.get_by_role("textbox",name="聊天内容").fill("我在选目标。")
                actor.get_by_role("button",name="发送",exact=True).click()
                expect(actor.locator(".table-chat-message").filter(has_text="我在选目标。")).to_be_visible()
                actor.get_by_role("button",name="收起聊天").click()
                expect(legal_target).to_be_visible()
                assert api("seat0","state")["room"]["decision"]["id"]==target_decision
                open_tools(actor,"互动")
                actor.locator(".emote-tools summary").click()
                actor.get_by_label("表情目标席位").select_option("1")
                actor.get_by_role("button",name="送出鲜花").click()
                expect(actor.get_by_role("button",name="送出炸弹")).to_be_disabled()
                for p in (actor,viewer):
                    p.wait_for_function("seenGifts.length===1",timeout=8000)
                    assert p.evaluate("seenGifts")==[[0,1,"flower"]]
                    origin_gap,target_gap,display=p.evaluate("giftGeometry[0]")
                    assert max(origin_gap,target_gap)<4,(width,origin_gap,target_gap)
                    assert (display=="none")== (p==viewer)
                close_tools(actor)
                expect(legal_target).to_be_visible()
                assert api("seat0","state")["room"]["decision"]["id"]==target_decision
                expect(viewer.locator(".emote-tools")).to_have_count(0)
                viewer.reload()
                expect(viewer.locator(".round-seat")).to_have_count(8)
                viewer.wait_for_timeout(1600)
                assert not viewer.evaluate("seenGifts")
                a.close();b.close()
                print(f"{width}px: flipped card, four individually clickable cards, exact rules, two-session source/target, reduced motion and no reconnect replay.")
            browser.close()
        assert not errors,errors
    finally:
        source.stdin.close()
        source.wait(timeout=5)


if __name__=="__main__":
    main()
