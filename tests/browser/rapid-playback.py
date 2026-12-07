"""Two real-engine actions submitted while the first animation is still playing."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
BROWSER = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]


def main(origin):
    assert urlparse(origin).hostname in {"localhost", "127.0.0.1", "::1"}
    with subprocess.Popen(["node", "--import", "tsx", "tests/browser/target-room.ts"],
                          cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding="utf-8") as engine, sync_playwright() as pw:
        def request(**command):
            engine.stdin.write(json.dumps(command) + "\n")
            engine.stdin.flush()
            return json.loads(engine.stdout.readline())["room"]

        request(op="reset", size=5, scenario="choice")
        with pw.chromium.launch(executable_path=BROWSER()) as browser:
            def open_seat(seat):
                page = browser.new_page(viewport={"width":1440, "height":900})
                page.route("**/api/table", lambda route: route.fulfill(
                    json={"room":request(**{**route.request.post_data_json, "seat":seat})}))
                page.goto(origin.rstrip("/") + "/?room=TARGET")
                expect(page.locator(".round-seat")).to_have_count(5)
                page.evaluate("""() => {
                    window.cues = [];
                    new MutationObserver(() => {
                        const cue = document.querySelector('.round-seat [data-motion]');
                        const last = window.cues.at(-1);
                        if (last && !last.end && last.el !== cue) last.end = performance.now();
                        if (cue && cue !== last?.el) {
                            window.cues.push({el:cue, seat:cue.closest('[data-seat]').dataset.seat,
                                phase:cue.dataset.motion, text:cue.textContent, start:performance.now()});
                        }
                    }).observe(document.querySelector('.round-stage'), {childList:true,subtree:true});
                }""")
                return page

            actor = open_seat(0)
            spectator = open_seat(-1)
            def card(name):
                return actor.locator(".personal-hand .hand-card.legal .printed-card").filter(
                    has=actor.get_by_text(name, exact=True)).first

            card("无中生有").click()
            card("杀").click()
            actor.locator('.round-seat[data-seat="1"][data-targetable="true"]').click()
            assert request(op="state", seat=-1)["game"]["players"][1]["hp"] == 3
            # Private controls have already reached the next decision while the first
            # public sequence is playing. Both views must eventually show the same events.
            expect(actor.get_by_role("button",name="结束出牌",exact=True)).to_be_enabled()
            for page in [actor,spectator]:
                page.wait_for_function("window.cues.some(c => c.phase === 'damage' && c.end)", timeout=12000)
                cues = page.evaluate("window.cues.map(c=>[c.seat,c.phase,c.text,Math.round(c.end-c.start)])")
                assert [c[:3] for c in cues] == [
                    ["0","start","无中生有"], ["0","draw","摸 2"],
                    ["0","start","杀"], ["1","damage","−1"]], cues
                assert all(c[3] >= 420 for c in cues if c[1] in {"start","damage"}), cues
                print("player" if page is actor else "spectator", cues, flush=True)
            actor.reload()
            expect(actor.locator(".round-seat")).to_have_count(5)
            expect(actor.locator(".seat-effect")).to_have_count(0)


if __name__ == "__main__":
    main(sys.argv[1])
