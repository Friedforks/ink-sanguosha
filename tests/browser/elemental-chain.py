"""Exercise propagated damage on a local preview, including the reduced-motion layout."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlparse

from table_tools import open_tools, close_tools
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2]
browser_path = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]

MONITOR = """
window.inkChainPulses = []
document.addEventListener('ink:chain-pulse', event => {
    const d = event.detail, stage = event.target
    const surface = stage.closest('[data-battle-viewport]').querySelector('.battle-vfx-canvas')
    const box = surface.getBoundingClientRect()
    const endpointError = (seat,x,y) => {
        const seatBox = stage.querySelector('.round-seat[data-seat="'+seat+'"]').getBoundingClientRect()
        return Math.hypot(box.left+x*box.width/surface.clientWidth-seatBox.left-seatBox.width/2,
                          box.top+y*box.height/surface.clientHeight-seatBox.top-seatBox.height/2)
    }
    window.inkChainPulses.push({...d, sourceError:endpointError(d.from,d.fromX,d.fromY),
        targetError:endpointError(d.to,d.toX,d.toY), heading:stage.querySelector('[data-impact]')?.textContent})
})
"""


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
            def open_table(context, seat, model_table=False):
                page = context.new_page()
                page.add_init_script(MONITOR)
                page.on("pageerror", lambda ex: errors.append(str(ex)))
                page.route("**/api/table", lambda route: route.fulfill(
                    json={"room": request(**{**route.request.post_data_json, 'seat': seat, 'modelTableView':model_table})}))
                page.goto(origin.rstrip("/") + "/?room=TARGET")
                expect(page.locator(".round-stage")).to_be_visible()
                return page

            def assert_chains(page, seats):
                linked = page.locator('.round-seat[data-chained="true"]')
                expect(linked).to_have_count(len(seats), timeout=12000)
                for seat in seats:
                    button = page.locator(f'.round-seat[data-seat="{seat}"]')
                    expect(button.locator('.seat-chain-band')).to_be_visible()
                    assert "铁索横置" in button.get_attribute('aria-label')
                    assert button.locator('.seat-chain-band').evaluate(
                        "el => getComputedStyle(el).pointerEvents") == "none"
                if len(seats) > 1:
                    chain = page.locator('.table-chains')
                    expect(chain).to_have_attribute('data-linked-seats', ','.join(map(str, seats)))
                    assert chain.evaluate("""svg => {
                        if (getComputedStyle(svg).opacity === '0') {
                            const stage=svg.closest('.round-stage'), canvas=stage.querySelector('.battle-bg-canvas');
                            const seat=stage.querySelector('.seat-position');
                            return stage.dataset.pixiState==='ready' && canvas.querySelector('canvas') &&
                                Number(getComputedStyle(canvas).zIndex)<Number(getComputedStyle(seat).zIndex);
                        }
                        const route = svg.querySelector('path'), matrix = route.getScreenCTM();
                        const free = [...document.querySelectorAll('.round-seat:not([data-chained]) .seat-frame')]
                            .map(el => el.getBoundingClientRect());
                        const length = route.getTotalLength();
                        for (let step = 0; step <= length; step += 0.5) {
                            const {x, y} = route.getPointAtLength(step).matrixTransform(matrix);
                            if (free.some(r => x > r.left && x < r.right && y > r.top && y < r.bottom)) return false;
                        }
                        return true;
                    }"""), "Passive chain runs across an unlinked portrait"
                else:
                    expect(page.locator('.table-chains')).to_have_count(0)

            def act(prefix):
                decision = request(op='state')['decision']
                option = next(opt for opt in decision['options'] if opt['id'].startswith(prefix))
                request(op='act', decisionId=decision['id'], optionId=option['id'])

            request(op="reset", size=8, scenario="chainToggle")
            desktop = browser.new_context(viewport={"width": 1536, "height": 960})
            mobile = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
            actor, observer = open_table(desktop, 0), open_table(mobile, -1)
            open_tools(actor,"设置")
            expect(actor.get_by_label("对战演出")).to_have_value("quick")
            close_tools(actor)
            open_tools(observer,"设置")
            expect(observer.get_by_label("观战演出")).to_have_value("full")
            close_tools(observer)
            # Polling assertions can miss a short effect between two animation frames.
            actor.evaluate("""() => {
                window.chainBeats = new Set();
                const stage = document.querySelector('.round-stage');
                new MutationObserver(() => {
                    for (const band of stage.querySelectorAll('[data-chain-motion]')) {
                        if (band.getBoundingClientRect().width > 0) {
                            window.chainBeats.add(band.closest('[data-seat]').dataset.seat + ':' + band.dataset.chainMotion);
                        }
                    }
                }).observe(stage, {subtree:true, childList:true, attributes:true, attributeFilter:['data-chain-motion']});
            }""")
            for page in (actor, observer):
                assert_chains(page, [])
            # A single target, a connected pair, both unbound, and a recast use real rule decisions.
            for choices, seats in [(('card:', 'seat:1', 'confirm'), [1]),
                                   (('card:', 'seat:2', 'confirm'), [1, 2]),
                                   (('card:', 'seat:1', 'seat:2'), []),
                                   (('recast:',), [])]:
                for choice in choices:
                    act(choice)
                # Watch the transient beat before waiting for the spectator's next polling interval.
                if len(seats) == 1:
                    actor.wait_for_function("window.chainBeats.has('1:bind')", timeout=12000)
                elif len(choices) == 3 and not seats:
                    actor.wait_for_function("window.chainBeats.has('1:release')", timeout=12000)
                for page in (actor, observer):
                    assert_chains(page, seats)
                if len(seats) == 1:
                    expect(observer.locator('.round-seat[data-seat="1"]')).to_have_attribute('data-face', 'down')
                    observer.reload()
                    assert_chains(observer, seats)
            desktop.close()
            mobile.close()
            print("Iron Chain: single and double targets, face-down seat, recast, unbind, two viewpoints and refresh.", flush=True)
            for variant, size, height, reduced in [("Fire",1280,900,False), ("Thunder",390,844,False),
                                                    ("Fire",320,650,False), ("Thunder",844,390,False),
                                                    ("Thunder",390,844,True)]:
                nature = variant.lower()
                context = browser.new_context(viewport={"width": size, "height": height},
                                              reduced_motion="reduce" if reduced else "no-preference")
                request(op="reset", size=5, scenario="chain" + variant)
                page = open_table(context, 0)
                expect(page.locator('.round-stage')).to_have_attribute('data-pixi-state','reduced' if reduced else 'ready')
                assert_chains(page, [1, 2, 4])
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
                    if sender == 1:
                        if reduced:
                            discharge = arrow.locator('..').locator('.chain-discharge')
                            expect(discharge).to_be_visible()
                            assert discharge.evaluate("el => getComputedStyle(el).animationName") == 'none'
                        else:
                            expect(page.locator('canvas[data-pixi-layer=foreground]')).to_have_attribute('data-render-cue','impact-'+nature)
                    if reduced:
                        assert arrow.evaluate("el => getComputedStyle(el).animationName") == "none"
                    observed.append(f"{sender+1}→{target+1}")
                table_art = page.locator(".center-play-card:last-child .center-play-art, .resolution-card-art:visible, .felt-piles .discard-art:visible").first
                expect(table_art).to_have_attribute("src", source, timeout=12000)
                table_art.evaluate("img => img.decode()")
                assert_chains(page, [])
                pulses = page.evaluate('window.inkChainPulses')
                assert [(p['from'],p['to'],p['nature']) for p in pulses] == (
                    [] if reduced else [(1,2,nature),(1,4,nature)]), pulses
                assert all(p['sourceError'] < 4 and p['targetError'] < 4 and
                           f"{p['from']+1}号席 → {p['to']+1}号席" in p['heading'] for p in pulses), pulses
                print(f"{variant}, {size}×{height}, reduced={reduced}: " + ", ".join(observed), flush=True)
                context.close()
            # Preferences follow the viewer role, including two tabs sharing local storage.
            request(op="reset", size=8, scenario="chainFire")
            context = browser.new_context(viewport={"width":1440, "height":900})
            actor = open_table(context, 0)
            open_tools(actor,"设置")
            actor.get_by_label("对战演出").select_option("full")
            watcher = open_table(context, -1)
            open_tools(watcher,"设置")
            spectator_speed = watcher.get_by_label("观战演出")
            expect(spectator_speed).to_have_value("full")
            spectator_speed.select_option("quick")
            watcher.reload()
            open_tools(watcher,"设置")
            expect(spectator_speed).to_have_value("quick")
            actor.reload()
            open_tools(actor,"设置")
            expect(actor.get_by_label("对战演出")).to_have_value("full")
            act("card:")
            act("seat:1")
            jump = watcher.get_by_role("button", name="追上实况")
            expect(jump).to_be_visible(timeout=8000)
            jump.click()
            expect(jump).to_have_count(0)
            expect(watcher.locator("[data-vfx-active]")).to_have_count(0)
            watcher.reload()
            expect(watcher.locator(".round-stage")).to_be_visible()
            expect(watcher.locator("[data-vfx-active]")).to_have_count(0)
            context.close()
            print("Verified separate playback preferences, live catch-up and reconnect without replay.", flush=True)
            request(op="reset", size=8, scenario="chainFire")
            context = browser.new_context(viewport={"width":390,"height":844},reduced_motion="no-preference")
            watcher = open_table(context, -1, model_table=True)
            expect(watcher.locator('.round-stage')).to_have_attribute('data-pixi-state','ready')
            watcher.get_by_role('button',name='房间操作').click()
            selector = watcher.get_by_label('观战视角')
            expect(selector).to_have_value('')
            act('card:')
            act('seat:1')
            watcher.wait_for_function("window.inkChainPulses.length > 0",timeout=12000)
            selector.select_option('3')
            watcher.get_by_role('button',name='关闭',exact=True).click()
            expect(watcher.locator('.seat-position[data-ring-index="0"] .round-seat')).to_have_attribute('data-seat','3')
            expect(watcher.locator('.round-stage')).to_have_attribute('data-pixi-state','ready')
            expect(watcher.locator('[data-vfx-active],canvas[data-render-cue]')).to_have_count(0)
            before = watcher.evaluate("window.inkChainPulses.length")
            # Observe beyond an entire normal-speed beat to catch a stale queued chain target.
            watcher.wait_for_timeout(1250)
            assert watcher.evaluate("window.inkChainPulses.length") == before
            watcher.reload()
            expect(watcher.locator('.round-stage')).to_have_attribute('data-pixi-state','ready')
            expect(watcher.locator('[data-vfx-active],canvas[data-render-cue]')).to_have_count(0)
            assert watcher.evaluate("window.inkChainPulses.length") == 0
            context.close()
            print("Switching spectator seats mid-chain disposes the active and queued pulses.",flush=True)
            assert not errors, errors
        finally:
            browser.close()
            fixture.stdin.close()


if __name__ == "__main__":
    main(sys.argv[1])
