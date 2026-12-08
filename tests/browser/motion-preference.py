"""Reproduce a full-speed table on a reduced-motion device and test the site's override."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlparse

from table_tools import open_tools, close_tools
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
BROWSER = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]

# Record foreground bounds reported by the Pixi ticker across distinct frames.
SAMPLE = """() => {
    const poses = window.poses = {};
    function sample() {
        const canvas = document.querySelector('canvas[data-render-cue]');
        if (canvas && canvas.getBoundingClientRect().width && getComputedStyle(canvas).visibility === 'visible') {
            const d = canvas.dataset;
            const width = Number(d.renderWidth), height = Number(d.renderHeight);
            const pose = poses[d.renderCue] ??= {elapsed:0,size:0};
            pose.elapsed = Math.max(pose.elapsed, Number(d.renderElapsed));
            pose.size = Math.max(pose.size, width, height);
        }
        requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
}"""


def check(origin):
    assert urlparse(origin).hostname in {"127.0.0.1", "localhost", "::1"}
    with subprocess.Popen(["node", "--import", "tsx", "tests/browser/target-room.ts"], cwd=ROOT,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8") as fixture, sync_playwright() as pw:
        def request(**fields):
            fixture.stdin.write(json.dumps(fields) + "\n")
            fixture.stdin.flush()
            reply = json.loads(fixture.stdout.readline())
            assert "room" in reply, reply
            return reply["room"]

        def act(prefix):
            decision = request(op="state")["decision"]
            choice = next(o for o in decision["options"] if o["id"].startswith(prefix))
            request(op="act", decisionId=decision["id"], optionId=choice["id"])

        with pw.chromium.launch(executable_path=BROWSER()) as browser, browser.new_context(
            viewport={"width":1440,"height":1000}, reduced_motion="reduce"
        ) as context:
            page = context.new_page()
            page.route("**/api/table", lambda route: route.fulfill(json={"room":request(**route.request.post_data_json)}))
            table = page.get_by_role("group", name="牌桌演出设置")
            animation = table.get_by_role("combobox", name="动画效果", exact=True)
            pace = table.get_by_label("对战演出")
            root = page.locator("html")

            def reset(scenario):
                request(op="reset", size=8, scenario=scenario)
                page.goto(origin + "/?room=TARGET")
                expect(page.locator(".round-seat")).to_have_count(8)
                open_tools(page,"设置")
                page.evaluate(SAMPLE)

            def assert_motion(cue):
                page.wait_for_function("""cue => {
                  const p = window.poses[cue]; return p && p.elapsed > 90 && p.size > 55;
                }""",arg=cue,timeout=12000)
                print(cue, page.evaluate("window.poses"),flush=True)

            reset("choice")
            pace.select_option("full")
            expect(animation).to_have_value("system")
            expect(table).to_contain_text("已减少动态效果（系统设置）")
            expect(root).to_have_attribute("data-ink-motion","reduce")
            close_tools(page)
            act("card:")
            act("seat:1")
            expect(page.locator('.seat-effect[data-motion="damage"]')).to_contain_text("−1", timeout=10000)
            assert page.evaluate("Object.keys(poses).length") == 0

            reset("slash")
            animation.select_option(label="开启动画")
            expect(root).to_have_attribute("data-ink-motion","full")
            expect(pace).to_have_value("full")
            expect(table).not_to_contain_text("已减少动态效果")
            expect(page.locator(".round-stage")).to_have_attribute("data-pixi-state","ready")
            close_tools(page)
            act("card:")
            act("seat:1")
            assert_motion("slash")
            reset("group")
            expect(page.locator(".round-stage")).to_have_attribute("data-pixi-state","ready")
            expect(animation).to_have_value("full")
            expect(root).to_have_attribute("data-ink-motion","full")
            close_tools(page)
            act("card:")
            assert_motion("invasion")
            open_tools(page,"设置")

            demo = context.new_page()
            demo.goto(origin + "/?demo=effects")
            dialog = demo.get_by_role("dialog",name="对局特效试看")
            demo_choice = dialog.get_by_role("combobox",name="动画效果",exact=True)
            expect(demo_choice).to_have_value("full")
            expect(dialog.locator('canvas[data-pixi-layer=foreground]')).to_have_attribute('data-render-cue','fire',timeout=15000)
            demo_choice.select_option("reduce")
            expect(dialog).to_contain_text("已减少动态效果（游戏设置）")
            expect(dialog.locator(".preview-arena")).to_have_attribute("data-pixi-state","reduced")
            expect(dialog.locator("canvas[data-render-cue]")).to_have_count(0)
            expect(animation).to_have_value("reduce")
            expect(table).to_contain_text("已减少动态效果（游戏设置）")
            demo.close()

            page.emulate_media(reduced_motion="no-preference")
            page.reload()
            open_tools(page,"设置")
            expect(animation).to_have_value("reduce")
            expect(root).to_have_attribute("data-ink-motion","reduce")
            animation.select_option("system")
            expect(root).to_have_attribute("data-ink-motion","full")
            page.emulate_media(reduced_motion="reduce")
            expect(table).to_contain_text("已减少动态效果（系统设置）")
            page.emulate_media(reduced_motion="no-preference")
            expect(root).to_have_attribute("data-ink-motion","full")
            expect(pace).to_have_value("full")

            # Both values existed before the three-way choice was introduced.
            for value in ["reduce","full"]:
                page.evaluate("v=>localStorage.setItem('ink-motion',v)",value)
                page.reload()
                open_tools(page,"设置")
                expect(animation).to_have_value(value)
                expect(root).to_have_attribute("data-ink-motion",value)
            print("Full pacing, OS and site sources, persistence, legacy preferences and preview tab sync passed.",flush=True)
        fixture.stdin.close()


if __name__ == "__main__":
    check(sys.argv[1].rstrip("/"))
