"""Measure the same eight-seat elemental chain on a built local table, with a cold lobby."""
import argparse
import gzip
import json
import math
from pathlib import Path
import runpy
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
browser_path = runpy.run_path(str(HERE / "live-table.py"))["browser_path"]


def measure(browser, origin, fixture, width, height, slowdown):
    def request(**fields):
        fixture.stdin.write(json.dumps(fields) + "\n")
        fixture.stdin.flush()
        result = json.loads(fixture.stdout.readline())
        assert "room" in result, result
        return result["room"]

    request(op="reset", size=8, scenario="chainFire")
    with browser.new_context(viewport={"width": width, "height": height},
                             has_touch=width < 600, device_scale_factor=1) as context:
        page = context.new_page()
        cdp = context.new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": slowdown})
        scripts = {}
        def collect(response):
            if response.request.resource_type == "script" and response.ok:
                scripts[response.url] = response
        page.on("response", collect)
        page.goto(origin, wait_until="networkidle")
        lobby_size = sum(len(gzip.compress(response.body(), mtime=0)) for response in scripts.values())
        assert not any(any(chunk in url for chunk in ("PixiEngineHost-", "WebGLRenderer-", "CombatDirector-")) for url in scripts), list(scripts)
        page.remove_listener("response", collect)
        page.route("**/api/table", lambda route: route.fulfill(json={"room":request(
            **{**route.request.post_data_json,"seat":-1})}))
        page.goto(origin + "/?room=TARGET")
        expect(page.locator(".round-seat")).to_have_count(8)
        expect(page.locator(".round-stage")).to_have_attribute("data-pixi-state","ready",timeout=20000)
        page.wait_for_timeout(1100)
        page.evaluate("""() => {
          const bench = window.frameBench = {frames:[], videos:0, peak:0, pulses:0};
          document.addEventListener('ink:chain-pulse',()=>bench.pulses++);
          let previous = 0;
          function sample(t) {
            if (previous) bench.frames.push(t-previous);
            previous=t;
            const active = [...document.querySelectorAll('.portrait video')].filter(v=>!v.paused && !v.ended);
            bench.videos=Math.max(bench.videos, active.length);
            bench.peak=Math.max(bench.peak, document.querySelectorAll('.portrait video').length);
            bench.raf=requestAnimationFrame(sample);
          }
          bench.raf=requestAnimationFrame(sample);
        }""")
        for prefix in ["card:", "seat:1"]:
            decision = request(op="state")["decision"]
            option = next(o["id"] for o in decision["options"] if o["id"].startswith(prefix))
            request(op="act", decisionId=decision["id"], optionId=option)
        expect(page.locator(".round-seat[data-chained=true]")).to_have_count(0,timeout=10000)
        page.wait_for_timeout(5500)
        values = page.evaluate("() => {cancelAnimationFrame(frameBench.raf);return frameBench}")
        frames = sorted(values["frames"])
        assert len(frames) > 30 and values["pulses"] >= 2, values["pulses"]
        assert values["videos"] == values["peak"] == 0
        return dict(viewport=[width,height], cpu=slowdown, lobbyJsGzipBytes=lobby_size,
                    samples=len(frames), p95ms=round(frames[math.ceil(len(frames)*.95)-1],2),
                    maxPlayingPortraits=values["videos"], maxMountedPortraitVideos=values["peak"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("origin")
    args = parser.parse_args()
    assert urlparse(args.origin).hostname in {"localhost","127.0.0.1","::1"}
    with subprocess.Popen(["node","--import","tsx","tests/browser/target-room.ts"],
                          cwd=Path.cwd(),stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                          text=True,encoding="utf-8") as fixture, sync_playwright() as pw:
        with pw.chromium.launch(headless=True,executable_path=browser_path()) as browser:
            for settings in [(1440,900,1),(390,844,4)]:
                print(json.dumps(measure(browser,args.origin.rstrip("/"),fixture,*settings)), flush=True)
