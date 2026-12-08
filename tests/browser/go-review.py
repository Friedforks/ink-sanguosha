"""Open a completed five-seat replay fixture, run the WASM critic, and test the legacy fallback."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

replay = json.loads(Path(sys.argv[2]).read_text(encoding="utf8"))
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=sys.argv[3] if len(sys.argv)>3 else None)
    page = browser.new_page()
    page.route("**/api/career/replay/fixture", lambda route: route.fulfill(json=replay))
    page.goto(sys.argv[1].rstrip("/") + "/?review=fixture")
    page.get_by_role("heading",name="当时的身份判断").wait_for(timeout=90000)
    page.get_by_text("已完成 ·", exact=False).wait_for(timeout=90000)
    page.get_by_role("button",name="查看价值变化最大处").click()
    assert "%" in page.locator("tbody").inner_text()
    assert len(page.locator("tbody tr").all()) == 5
    for frame in replay["frames"]:
        frame.pop("review",None)
    page.reload()
    page.get_by_role("heading",name="暂无模型采样").wait_for()
    browser.close()
    print("review critic, beliefs, key moment and legacy fallback passed")
