"""Check shared dialogs and the in-game mobile action dock with an actual eight-seat engine fixture."""
import json
import runpy
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
BROWSER = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]

def main(origin):
    assert urlparse(origin).hostname in {"localhost", "127.0.0.1", "::1"}
    with subprocess.Popen(["node","--import","tsx","tests/browser/target-room.ts"],cwd=ROOT,
        stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding="utf-8") as fixture, sync_playwright() as pw:
        def engine(**fields):
            fixture.stdin.write(json.dumps(fields)+"\n")
            fixture.stdin.flush()
            result = json.loads(fixture.stdout.readline())
            assert "room" in result,result
            return result["room"]

        browser = pw.chromium.launch(executable_path=BROWSER())
        for width, height in [(390,844),(320,650),(844,390)]:
            page = browser.new_page(viewport={"width":width,"height":height},has_touch=True)
            page.goto(origin)
            if width <= 680:
                menu = page.get_by_role("button",name="打开导航菜单")
                menu.click()
                drawer = page.get_by_role("dialog",name="主导航")
                expect(drawer.get_by_role("button",name="关闭菜单")).to_be_focused()
                for _ in range(12):
                    page.keyboard.press("Tab")
                    assert drawer.evaluate("el=>el.contains(document.activeElement)")
                page.keyboard.press("Escape")
                expect(menu).to_be_focused()
                menu.click()
                drawer.get_by_role("button",name="武将图鉴").click()
                expect(page.get_by_role("heading",name="武将图鉴")).to_be_visible()
                expect(drawer).to_have_count(0)
            engine(op="reset",size=8,scenario="slash")
            page.route("**/api/table",lambda route: route.fulfill(json={"room":engine(**route.request.post_data_json)}))
            page.goto(origin+"/?room=TARGET")
            for control in [page.get_by_role("button",name="背景音乐设置"),page.get_by_role("button",name="房间聊天")]:
                expect(control).to_be_visible()
            assert page.locator(".topbar").bounding_box()["height"]<=48
            dock=page.locator(".dock-toggle")
            expect(dock).to_have_attribute("aria-expanded","true")
            dock.click()
            expect(page.locator("#personal-hand-cards")).to_be_hidden()
            dock.click()
            expect(page.locator("#personal-hand-cards")).to_be_visible()
            page.locator(".hand-card .printed-card").filter(has=page.get_by_text("杀",exact=True)).first.click()
            expect(dock).to_have_attribute("aria-expanded","false")
            target=page.locator('.round-seat[data-seat="1"]')
            expect(target).to_have_attribute("data-targetable","true")
            target.click()
            assert not page.evaluate("document.documentElement.scrollWidth>innerWidth+1")
            page.close()
            print(f"{width}x{height}: responsive header, hand folding and live target passed.",flush=True)
        browser.close()

if __name__=="__main__":
    main(sys.argv[1].rstrip("/"))
