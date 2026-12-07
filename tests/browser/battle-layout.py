"""Check the table, private controls and public log against a local build."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlparse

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
                                         (390, 844, 5), (320, 700, 8)]:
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
                if width >= 960:
                    assert board["width"] > width * 0.60, (width, board)
                    assert hand["x"] >= board["x"] + board["width"], (width, board, hand)
                    for card in page.locator(".hand-card").all():
                        bounds = card.bounding_box()
                        assert bounds["y"] + bounds["height"] <= height, (width, bounds)
                    expect(page.get_by_role("combobox", name="侧栏动画效果")).to_be_visible()
                else:
                    assert hand["y"] >= board["y"] + board["height"], (width, board, hand)

                log = page.get_by_role("button", name="战报", exact=True)
                log.click()
                expect(log).to_have_attribute("aria-expanded", "true")
                rows = page.locator("#battle-log li")
                assert rows.first.inner_text() == request(op="state")["game"]["log"][-1]
                assert rows.first.bounding_box()["y"] < page.locator(".round-board").bounding_box()["y"]
                page.get_by_role("button", name="收起战报").click()
                expect(log).to_have_attribute("aria-expanded", "false")
                page.get_by_role("button", name="角色详情").click()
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
            expect(observer.get_by_role("heading", name="最近战况")).to_be_visible()
            messages = request(op="state", seat=-1)["game"]["log"]
            expect(observer.locator(".spectator-recent li")).to_have_text(messages[-4:][::-1])
            expect(observer.locator(".personal-hand")).to_have_count(0)
            observer.close()
        finally:
            browser.close()
            fixture.stdin.close()


if __name__ == "__main__":
    main(sys.argv[1])
