"""Reproduce a full-speed table on a reduced-motion device and test the site's override."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
BROWSER = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]

# Sample the painted pose, including the fly-card portal outside the application.
# A mounted SVG or a running animation on a hidden ancestor isn't a visible effect.
SAMPLE = """() => {
    const bounds = window.poses = {};
    function pose(key, el) {
        if (!el) return;
        const r=el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.right < 0 || r.bottom < 0 ||
            r.left >= innerWidth || r.top >= innerHeight) return;
        let opacity=1;
        for (let n=el;n instanceof Element;n=n.parentElement) {
            const css=getComputedStyle(n);
            if (css.display==='none' || css.visibility!=='visible') return;
            opacity *= Number(css.opacity);
        }
        if (opacity < .4) return;
        const now=[r.x,r.y,r.width,r.height];
        const record=bounds[key] ??= {start:now,delta:0,frames:0};
        record.frames++;
        record.delta=Math.max(record.delta,...now.map((v,i)=>Math.abs(v-record.start[i])));
    }
    function sample() {
        const brush=document.querySelector('[data-brush-cue]');
        if(brush) pose(brush.dataset.brushCue,brush.querySelector('.blade-stroke,.volley-ray'));
        pose('handFlight',document.querySelector('body > .flight-viewport [data-flight="start"]'));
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
                page.evaluate(SAMPLE)

            def assert_motion(cue):
                page.wait_for_function("""cue => [cue,'handFlight'].every(k=>{
                  const v=window.poses[k]; return v && v.frames>=2 && v.delta>8;
                })""",arg=cue,timeout=10000)
                print(cue, page.evaluate("window.poses"),flush=True)

            reset("choice")
            pace.select_option("full")
            expect(animation).to_have_value("system")
            expect(table).to_contain_text("已减少动态效果（系统设置）")
            expect(root).to_have_attribute("data-ink-motion","reduce")
            act("card:")
            act("seat:1")
            expect(page.locator('.seat-effect[data-motion="damage"]')).to_contain_text("−1", timeout=10000)
            assert page.evaluate("Object.keys(poses).length") == 0

            reset("choice")
            animation.select_option(label="开启动画")
            expect(root).to_have_attribute("data-ink-motion","full")
            expect(pace).to_have_value("full")
            expect(table).not_to_contain_text("已减少动态效果")
            page.evaluate("window.scrollTo(0,0)")
            act("card:")
            act("seat:1")
            assert_motion("slash")
            reset("group")
            expect(animation).to_have_value("full")
            expect(root).to_have_attribute("data-ink-motion","full")
            act("card:")
            assert_motion("invasion")

            demo = context.new_page()
            demo.goto(origin + "/?demo=effects")
            dialog = demo.get_by_role("dialog",name="对局特效试看")
            demo_choice = dialog.get_by_role("combobox",name="动画效果",exact=True)
            expect(demo_choice).to_have_value("full")
            expect(dialog.locator('[data-brush-cue="fire"]')).to_be_visible()
            demo_choice.select_option("reduce")
            expect(dialog).to_contain_text("已减少动态效果（游戏设置）")
            expect(dialog.locator("[data-brush-cue], .event-flights")).to_have_count(0)
            expect(animation).to_have_value("reduce")
            expect(table).to_contain_text("已减少动态效果（游戏设置）")
            demo.close()

            page.emulate_media(reduced_motion="no-preference")
            page.reload()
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
                expect(animation).to_have_value(value)
                expect(root).to_have_attribute("data-ink-motion",value)
            print("Full pacing, OS and site sources, persistence, legacy preferences and preview tab sync passed.",flush=True)
        fixture.stdin.close()


if __name__ == "__main__":
    check(sys.argv[1].rstrip("/"))
