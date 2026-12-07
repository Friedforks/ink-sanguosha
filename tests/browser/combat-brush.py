"""Exercise the board-sized brush effects with public events from the real rules engine."""
import argparse
import json
from pathlib import Path
import runpy
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def check(origin, captures):
    assert urlparse(origin).hostname in {"127.0.0.1", "localhost", "::1"}
    root = Path(__file__).resolve().parents[2]
    executable = runpy.run_path(str(root / "tests/browser/live-table.py"))["browser_path"]()
    with subprocess.Popen(["node", "--import", "tsx", "tests/browser/target-room.ts"], cwd=root,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
                          encoding="utf-8") as fixture, sync_playwright() as pw:
        def request(**fields):
            fixture.stdin.write(json.dumps(fields) + "\n")
            fixture.stdin.flush()
            reply = json.loads(fixture.stdout.readline())
            assert "room" in reply, reply
            return reply["room"]

        def act(seat, prefix):
            decision = request(op="state", seat=seat)["decision"]
            choice = next(o for o in decision["options"] if o["id"].startswith(prefix))
            request(op="act", seat=seat, decisionId=decision["id"], optionId=choice["id"])

        with pw.chromium.launch(headless=True, executable_path=executable) as browser:
            for width, height in [(1440, 900), (390, 844)]:
                ctx = browser.new_context(viewport={"width": width, "height": height})
                page = ctx.new_page()
                page.route("**/api/table", lambda route: route.fulfill(
                    json={"room": request(**{**route.request.post_data_json, "seat": -1})}))

                def reset(scenario):
                    request(op="reset", size=8, scenario=scenario)
                    page.goto(origin.rstrip('/') + "/?room=TARGET")
                    expect(page.locator('.round-seat')).to_have_count(8)
                    page.evaluate("""() => {
                      const observed = window.seenBrush = {};
                      function sample() {
                        const cue = document.querySelector('[data-brush-cue]');
                        if (cue) {
                          const kind = cue.dataset.brushCue;
                          const groups = cue.querySelectorAll('.blade-stroke, .guard-seal, .impact-seal, .volley-ray, .target-halo');
                          for (const group of groups) {
                            const box = group.getBoundingClientRect();
                            if (getComputedStyle(group).opacity < .6) continue;
                            const record = observed[kind] ??= {width:0, height:0, count:0, inert:true};
                            record.width=Math.max(record.width,box.width);
                            record.height=Math.max(record.height,box.height);
                            record.count=Math.max(record.count,groups.length);
                            record.inert &&= getComputedStyle(group).pointerEvents === 'none';
                          }
                        }
                        requestAnimationFrame(sample);
                      }
                      requestAnimationFrame(sample);
                    }""")

                def await_cue(cue, min_size, groups=1):
                    page.wait_for_function("""([key, size, count]) => {
                      const r = window.seenBrush[key];
                      return r && r.inert && Math.max(r.width,r.height)>=size && r.count>=count;
                    }""", arg=[cue, min_size, groups], timeout=14000)
                    if captures:
                        captures.mkdir(parents=True, exist_ok=True)
                        page.wait_for_timeout(80)
                        page.locator('.round-stage').screenshot(path=str(captures / f'{width}-{cue}.png'))

                reset("slash")
                act(0, "card:")
                act(0, "seat:1")
                await_cue("slash", 75)
                act(1, "card:")
                await_cue("dodge", 53)
                assert "impact-slash" not in page.evaluate("window.seenBrush")

                reset("choice")
                act(0, "card:")
                act(0, "seat:1")
                await_cue("impact-slash", 53)

                for scenario, kind in [("chainFire", "fire"), ("chainThunder", "thunder")]:
                    reset(scenario)
                    act(0, "card:")
                    act(0, "seat:1")
                    await_cue(kind, 75)
                    await_cue("impact-" + kind, 53)

                reset("group")
                act(0, "card:")
                await_cue("invasion", 75, 7)
                await_cue("invasion-target", 40)
                act(7, "card:")
                await_cue("counter", 53)
                act(2, "card:")
                await_cue("parry", 53)
                page.emulate_media(reduced_motion="reduce")
                reset("choice")
                act(0, "card:")
                act(0, "seat:1")
                expect(page.locator(".settled-track, .live-track").first).to_be_attached(timeout=10000)
                assert page.evaluate("Object.keys(window.seenBrush).length") == 0
                print(f"{width}×{height}: slash, dodge, confirmed damage, elemental attacks, 7 invasion targets and reduced motion passed.", flush=True)
                ctx.close()
        fixture.stdin.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("origin")
    parser.add_argument("--captures", type=Path)
    args = parser.parse_args()
    check(args.origin, args.captures)
