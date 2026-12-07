"""Verify viewport and content margins, focus, and scrolling for card-zone dialogs."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def check(browser, url, data, width, height, captures):
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=width < 700)
    page = context.new_page()
    page.route("**/api/table", lambda route: route.fulfill(json=data))
    page.goto(url.rstrip("/") + "/?room=BOARDX")
    detail = page.get_by_role("dialog")

    def geometry():
        values=detail.evaluate("""d=>{
          const v=d.getBoundingClientRect(),head=d.querySelector('header'),title=head.querySelector('h2').getBoundingClientRect(),
            x=head.querySelector('button').getBoundingClientRect(),body=d.querySelector('.zone-sheet-scroll'),
            first=body.querySelector('article').getBoundingClientRect()
          return {margins:[v.left,innerWidth-v.right,v.top,innerHeight-v.bottom],edge:[title.left-v.left,first.left-v.left,v.right-first.right],
              view:[innerWidth,innerHeight], closeGap:x.left-title.right,closeSize:[x.width,x.height],
              wide:body.scrollWidth>body.clientWidth+1, safe:body.getBoundingClientRect().bottom<=v.bottom+1,
              centered:[Math.abs((v.left+v.right)/2-innerWidth/2),Math.abs((v.top+v.bottom)/2-innerHeight/2)]}
        }""")
        assert min(values["margins"])>=13,values
        assert max(values["centered"])<=1,values
        assert min(values["edge"])>=17,values
        assert values["closeGap"]>=10 and min(values["closeSize"])>=40,values
        assert not values["wide"] and values["safe"],values
        return values

    def screenshot(name):
        if captures:
            captures.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(captures/f"{name}-{width}x{height}.png"),animations="disabled")

    equip = page.locator('[data-card-row="1"] button').filter(has_text="诸葛连弩")
    equip.click()
    expect(detail.get_by_role("heading",name="诸葛连弩",exact=True)).to_be_visible()
    expect(detail.get_by_role("button",name="关闭")).to_be_focused()
    geometry()
    expect(detail.locator(".zone-card-heading")).to_contain_text("攻击范围 1")
    screenshot("equipment")
    page.keyboard.press("Escape")
    expect(equip).to_be_focused()

    spell = page.locator('[data-card-row="1"] button').filter(has_text="乐不思蜀")
    spell.click()
    geometry()
    expect(detail.locator(".zone-card-converted")).to_contain_text("原牌「闪」")
    expect(detail.locator(".zone-card-rules")).to_contain_text("非红桃")
    art = detail.locator(".seat-zone-art")
    if art.get_attribute("data-paper-card") is not None:
        expect(art).to_have_attribute("data-paper-card","闪")
    else:
        expect(art).to_have_attribute("src",re.compile("evade"))
    screenshot("converted")
    detail.get_by_role("button",name="关闭").click()
    expect(spell).to_be_focused()

    opener=page.locator('[data-seat-zone="equip"][data-owner-seat="1"]')
    opener.click()
    geometry()
    expect(detail.locator("article")).to_have_count(4)
    scroller=detail.locator(".zone-sheet-scroll")
    close=detail.get_by_role("button",name="关闭")
    before=close.bounding_box()
    old_scroll=page.evaluate("scrollY")
    scroller.focus()
    scroller.press("End")
    if scroller.evaluate("n=>n.scrollHeight>n.clientHeight+1"):
        page.wait_for_function("""()=>{const e=document.querySelector('.zone-sheet-scroll');return e.scrollTop+e.clientHeight>=e.scrollHeight-2}""")
    bottom=scroller.evaluate("""e=>{const last=e.lastElementChild.getBoundingClientRect(),r=e.getBoundingClientRect();
      return r.bottom-last.bottom}""")
    assert bottom>=14,bottom
    assert abs(page.evaluate("scrollY")-old_scroll)<1
    assert abs(close.bounding_box()["y"]-before["y"])<1
    screenshot("list-bottom")
    close.click()
    expect(opener).to_be_focused()

    spell.click()
    page.mouse.click(3,3)
    expect(detail).to_have_count(0)
    expect(spell).to_be_focused()

    home=context.new_page()
    home.goto(url.rstrip("/"))
    home.get_by_role("button",name="创建房间",exact=True).click()
    old_dialog=home.get_by_role("dialog")
    expect(old_dialog.get_by_label("你的昵称")).to_be_visible()
    assert old_dialog.locator(".zone-sheet-heading").count()==0
    home.keyboard.press("Escape")
    expect(old_dialog).to_have_count(0)
    context.close()
    print(f"{width}x{height}: centered, padded single/list/converted cards, inner scroll, fixed close, returned focus and existing home dialog.")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("--captures",type=Path)
    parser.add_argument("--site-ui",action="store_true")
    args=parser.parse_args()
    url=urlparse(args.url)
    assert url.hostname in {"127.0.0.1","localhost","::1"} or (args.site_ui and url.scheme=="https" and (url.hostname or "").endswith(".chatgpt.site"))
    root=Path(__file__).resolve().parents[2]
    data=json.loads(subprocess.check_output(["node","--import","tsx","tests/browser/zone-dialog-fixture.ts"],cwd=root,encoding="utf-8"))
    edge=Path(os.environ.get("PROGRAMFILES(X86)",""))/"Microsoft/Edge/Application/msedge.exe"
    exe=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=exe)
        for width,height in ((1360,900),(320,568),(568,320),(320,260)):
            check(browser,args.url,data,width,height,args.captures)
        browser.close()


if __name__=="__main__":
    main()
