"""Exercise propagated damage on a local preview, including the reduced-motion layout."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2]
browser_path = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]


def main(origin):
    assert urlparse(origin).hostname in {"localhost", "127.0.0.1", "::1"}
    with subprocess.Popen(["node", "--import", "tsx", "tests/browser/target-room.ts"],
                          cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding="utf-8") as fixture, sync_playwright() as pw:
        def request(**fields):
            fixture.stdin.write(json.dumps(fields) + "\n")
            fixture.stdin.flush()
            reply = json.loads(fixture.stdout.readline())
            assert "room" in reply, reply
            return reply["room"]

        browser = pw.chromium.launch(headless=True, executable_path=browser_path())
        errors = []
        try:
            for variant, size, reduced in [("Fire", 1280, False), ("Thunder", 390, True)]:
                nature = variant.lower()
                context = browser.new_context(viewport={"width": size, "height": 900},
                                              reduced_motion="reduce" if reduced else "no-preference")
                page = context.new_page()
                page.on("pageerror", lambda ex: errors.append(str(ex)))
                page.route("**/api/table", lambda route: route.fulfill(json={"room": request(**route.request.post_data_json)}))
                request(op="reset", size=5, scenario="chain" + variant)
                page.goto(origin.rstrip("/") + "/?room=TARGET")
                face = page.locator(".personal-hand .hand-card.legal .printed-card").first
                name = "火杀" if variant == "Fire" else "雷杀"
                expect(face.locator(".printed-name")).to_have_text(name)
                hand_art = face.locator(".printed-art")
                hand_art.evaluate("img => img.decode()")
                source = hand_art.get_attribute("src")
                face.click()
                page.locator('.round-seat[data-seat="1"][data-targetable="true"]').click()
                observed = []
                for sender, target in [(0, 1), (1, 2), (1, 4)]:
                    arrow = page.locator(f'.ink-route.ink-{nature} .route-line[data-from="{sender}"][data-to="{target}"]')
                    expect(arrow).to_be_visible(timeout=10000)
                    heading = page.locator(f'[role="status"][data-impact="{nature}"]')
                    expect(heading).to_contain_text(f"{sender+1}号席 → {target+1}号席")
                    expect(heading).to_contain_text(f"{target+1}号席受到 1 点伤害")
                    expect(page.locator(f'.round-seat[data-seat="{target}"] .seat-effect.impact-{nature}')).to_be_visible()
                    if reduced:
                        assert arrow.evaluate("el => getComputedStyle(el).animationName") == "none"
                    observed.append(f"{sender+1}→{target+1}")
                table_art = page.locator(".resolution-card-art:visible, .felt-piles .discard-art:visible").first
                expect(table_art).to_have_attribute("src", source, timeout=12000)
                table_art.evaluate("img => img.decode()")
                print(f"{variant}, {size}px, reduced={reduced}: " + ", ".join(observed), flush=True)
                context.close()
            assert not errors, errors
        finally:
            browser.close()
            fixture.stdin.close()


if __name__ == "__main__":
    main(sys.argv[1])
