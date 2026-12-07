"""The public lobby preview runs the real board effects locally, including on direct links."""
import runpy
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


BROWSER = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]


def check(browser, origin, width, height, reduced=False):
    with browser.new_context(viewport={"width": width, "height": height},
                             reduced_motion="reduce" if reduced else "no-preference") as context:
        page = context.new_page()
        requests = []
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/api/table", lambda route: (requests.append(route.request.post_data_json), route.abort()))
        page.goto(origin)
        trigger = page.get_by_role("button", name="试看特效")
        expect(trigger).to_be_in_viewport()
        trigger.click()
        dialog = page.get_by_role("dialog", name="对局特效试看")
        expect(dialog).to_be_visible()
        arena = dialog.locator("[data-preview-card]")
        expect(arena).to_have_attribute("data-preview-card", "火杀")
        assert dialog.bounding_box()["width"] <= width
        if reduced:
            expect(dialog).to_contain_text("已减少动态效果（系统设置）")
            expect(dialog.locator(".event-flights")).to_have_count(0)
            expect(dialog.get_by_text("赵云受到 1 点火焰伤害")).to_be_visible()
        else:
            flight = dialog.locator('[data-flight="start"][data-to-anchor="seat-1"]')
            expect(flight).to_be_visible()
            assert not flight.evaluate("el => el.closest('.flight-viewport') !== null")
            dialog.get_by_role("button",name="重播").click()
            blade = dialog.locator('[data-brush-cue="fire"] .blade-stroke')
            page.wait_for_function("""() => {
                const time = document.querySelector('.preview-arena .blade-stroke')?.getAnimations()[0]?.currentTime;
                return time >= 475 && time < 850;
            }""")
            dialog.get_by_role("button",name="暂停").click()
            expect(dialog.get_by_text("已暂停")).to_be_visible()
            expect(blade).to_be_visible()
            expect(flight).to_be_visible()
            page.wait_for_function("""() => {
                const animations = document.querySelector('.preview-arena').getAnimations({subtree:true});
                return animations.length && animations.every(a => a.playState === 'paused' && !a.pending);
            }""")
            css_pose = "el => [getComputedStyle(el).transform,getComputedStyle(el).opacity]"
            held = [flight.evaluate(css_pose), blade.evaluate(css_pose)]
            elapsed = blade.evaluate("el => el.getAnimations()[0].currentTime")
            assert float(held[1][1]) > 0.2
            page.wait_for_timeout(1200)
            later = [flight.evaluate(css_pose), blade.evaluate(css_pose)]
            assert held == later, (width, held, later)
            expect(arena).to_have_attribute("data-preview-step","0")
            page.evaluate("""() => {
                const stage = document.querySelector('.preview-arena');
                const button = [...document.querySelectorAll('.preview-controls button')].find(b=>b.textContent==='继续');
                button.addEventListener('click',()=>window.resumedAt=performance.now(),{once:true});
                const next = new MutationObserver(()=>{
                    if(stage.dataset.previewStep==='1') {
                        window.elapsedAfterResume=performance.now()-window.resumedAt;
                        next.disconnect();
                    }
                });
                next.observe(stage,{attributes:true,attributeFilter:['data-preview-step']});
            }""")
            dialog.get_by_role("button",name="继续").click()
            expect(dialog.locator('[data-brush-cue="impact-fire"]')).to_be_visible()
            took = page.evaluate("window.elapsedAfterResume")
            assert abs(took-(1100-elapsed)) < 220, (elapsed,took)
            for card in ["雷杀","杀","南蛮入侵"]:
                dialog.get_by_role("button",name=card,exact=True).click()
                expect(arena).to_have_attribute("data-preview-card",card)
                expect(dialog.locator('[data-flight="start"]')).to_be_visible()
                if card == "杀":
                    expect(dialog.get_by_text("赵云打出闪，抵消这张杀")).to_be_visible()
            expect(dialog.get_by_text("轮到赵云响应南蛮入侵")).to_be_visible()
            dialog.get_by_role("button",name="暂停").click()
            dialog.get_by_role("button",name="重播").click()
            expect(arena).to_have_attribute("data-preview-step","0")
            expect(dialog.get_by_role("button",name="暂停")).to_be_visible()
            dialog.get_by_role("button",name="暂停").click()
            dialog.get_by_role("button",name="雷杀",exact=True).click()
            expect(dialog.locator('[data-brush-cue="thunder"]')).to_be_visible()
            expect(dialog.get_by_role("button",name="暂停")).to_be_visible()
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(trigger).to_be_focused()
        assert not requests and not errors, (requests, errors)
        # On an explicit preview link, resuming a saved room waits until the preview is closed.
        page.evaluate("sessionStorage.setItem('ink-room','ABC123')")
        page.goto(origin+"/?demo=effects")
        expect(dialog).to_be_visible()
        expect(dialog.locator('[data-preview-card="火杀"]')).to_be_visible()
        assert not requests
        with page.expect_request(lambda req: req.url.endswith("/api/table")):
            dialog.get_by_role("button", name="关闭特效试看").click()
        assert requests[0]["op"] == "state" and requests[0]["code"] == "ABC123"
        assert "demo=effects" not in page.url
        print(f"{width}x{height} reduced={reduced}: lobby, local effects, replay and saved room passed.",flush=True)


if __name__ == "__main__":
    origin = sys.argv[1].rstrip("/")
    with sync_playwright() as pw, pw.chromium.launch(executable_path=BROWSER()) as browser:
        for settings in [(1440,900),(390,844),(320,650,True),(844,390)]:
            check(browser,origin,*settings)
