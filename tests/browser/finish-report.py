"""Check the real engine's finish screen in desktop and mobile Chromium."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("url", nargs="?", default="http://127.0.0.1:5188")
parser.add_argument("--captures", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
room = json.loads(subprocess.check_output(
    ["node", "--import", "tsx", "tests/browser/report-fixture.ts"], cwd=root, encoding="utf-8"
))
edge = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe"
binary = os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=binary)
    for width, height in [(1400, 920), (390, 844), (320, 640)]:
        page = browser.new_page(viewport={"width": width, "height": height}, has_touch=width<500)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/api/table", lambda route: route.fulfill(json={"room": room}))
        page.goto(args.url.rstrip("/") + "/?room=REPORT")
        expect(page.get_by_role("heading", name="反贼获胜")).to_be_visible()
        latest = page.get_by_role("region", name="公共亮牌")
        expect(latest).to_contain_text("判定结果")
        expect(latest).to_contain_text("乐不思蜀")
        expect(page.locator("[data-report-seat]")).to_have_count(8)
        expect(page.locator("[data-report-seat='0']")).to_contain_text("主公")
        if args.captures:
            args.captures.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=str(args.captures / f"report-{width}.png"), animations="disabled")
        page.get_by_role("button", name="交锋明细").click()
        expect(page.locator('[data-from="0"][data-to="2"]')).to_contain_text("1 次伤害 ／ 2 点")
        expect(page.locator('[data-from="2"][data-to="0"]')).to_contain_text("1 次伤害 ／ 1 点")
        page.get_by_label("对照范围").select_option("all")
        expect(page.locator(".folio-exchange")).to_have_count(7)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.get_by_role("button", name="回看牌桌").click()
        expect(page.locator(".round-seat")).to_have_count(8)
        page.get_by_role("button", name="查看终局战报").click()
        page.get_by_role("button", name="牌局记录").click()
        expect(page.locator(".folio-log")).to_contain_text("反贼 获胜")
        page.reload()
        expect(page.get_by_role("heading", name="反贼获胜")).to_be_visible()
        assert not errors, errors
        page.close()
    browser.close()
print("Verified eight-seat final report, directed totals, role reveal, log, table return and reconnect at three widths.")
