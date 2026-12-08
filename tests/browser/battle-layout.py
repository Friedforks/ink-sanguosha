"""Check the table, private controls and public log against a local build."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlparse

from table_tools import open_tools, close_tools
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
BROWSER_PATH = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]


def main(origin):
    assert urlparse(origin).hostname in {"localhost", "127.0.0.1", "::1"}
    with subprocess.Popen(
        ["node", "--import", "tsx", "tests/browser/target-room.ts"], cwd=ROOT,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8"
    ) as fixture, sync_playwright() as pw:
        def request(**fields):
            fixture.stdin.write(json.dumps(fields) + "\n")
            fixture.stdin.flush()
            result = json.loads(fixture.stdout.readline())
            assert "room" in result, result
            return result["room"]

        browser = pw.chromium.launch(executable_path=BROWSER_PATH(), headless=True)
        try:
            for width, height, count in [(1440, 900, 8), (1280, 720, 8), (1024, 768, 8),
                                         (390, 844, 5), (320, 700, 8), (844, 390, 8)]:
                request(op="reset", size=count, scenario="batchDiscard")
                page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
                page.route("**/api/table", lambda route: route.fulfill(json={"room": request(**route.request.post_data_json)}))
                page.goto(origin.rstrip("/") + "/?room=TARGET")
                expect(page.locator(".round-seat")).to_have_count(count)
                expect(page.get_by_role("heading", name="我的手牌 4 张")).to_be_visible()
                board = page.locator(".round-board").bounding_box()
                hand = page.locator(".hand-section").bounding_box()
                assert board["y"] < 190, (width, board)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), width
                assert board["width"] >= width * 0.96, (width, board)
                assert hand["y"] >= board["y"] + board["height"] - 1, (width, board, hand)
                assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1"), (width, height)
                expect(page.locator(".hud-phase-track span")).to_have_count(6)
                expect(page.locator(".hud-phase-track [aria-current=step]")).to_have_text("弃牌")
                expect(page.locator(".battle-hud [data-deck-anchor]")).to_be_visible()
                expect(page.locator(".hand-dock-rail")).to_be_visible()
                expect(page.locator("[data-card-batch]")).to_be_visible()
                for card in page.locator(".hand-card").all():
                    bounds = card.bounding_box()
                    assert bounds["y"] + bounds["height"] <= height + 1, (width, bounds)
                page.get_by_role("button", name="房间操作").click()
                settings = page.get_by_role("dialog", name="房间操作")
                expect(settings.get_by_role("combobox", name="侧栏动画效果")).to_be_visible()
                expect(settings.get_by_label("全桌身份构成")).to_be_visible()
                settings.get_by_role("button", name="关闭", exact=True).click()

                log = page.get_by_role("button", name="战报", exact=True)
                log.click()
                expect(log).to_have_attribute("aria-expanded", "true")
                rows = page.locator("#battle-log li")
                assert rows.first.inner_text() == request(op="state")["game"]["log"][-1]
                assert page.locator(".round-board").bounding_box() == board
                expect(page.get_by_role("button", name="伤害", exact=True)).to_be_visible()
                page.get_by_role("button", name="收起战报").click()
                expect(log).to_have_attribute("aria-expanded", "false")
                open_tools(page,"牌区").get_by_role("button", name="角色详情").click()
                dialog = page.get_by_role("dialog")
                dossier = dialog.locator(".player-read")
                expect(dossier).to_have_attribute("data-inspect-seat", "0")
                if width >= 960:
                    assert dialog.bounding_box()["width"] >= 650
                assert dossier.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
                dossier.evaluate("el => el.scrollTo({top:el.scrollHeight, behavior:'instant'})")
                close = dialog.get_by_role("button", name="关闭", exact=True)
                assert close.evaluate("""el => {
                  const r = el.getBoundingClientRect();
                  return el.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
                }""")
                close.click()
                page.close()
                print(f"{width}×{height}, {count} seats: passed", flush=True)

            observer = browser.new_page()
            observer.route("**/api/table", lambda route: route.fulfill(
                json={"room": request(**route.request.post_data_json, seat=-1)}))
            observer.goto(origin.rstrip("/") + "/?room=TARGET")
            open_tools(observer,"牌区")
            expect(observer.get_by_role("heading", name="观战席")).to_be_visible()
            close_tools(observer)
            observer.get_by_role("button", name="战报",exact=True).click()
            observer.get_by_label("实况字幕").locator("summary").click()
            messages = request(op="state", seat=-1)["game"]["log"]
            expect(observer.get_by_label("实况字幕").locator("p")).to_have_text(messages[-2:])
            expect(observer.locator(".personal-hand")).to_have_count(0)
            observer.close()
        finally:
            browser.close()
            fixture.stdin.close()


if __name__ == "__main__":
    main(sys.argv[1])
