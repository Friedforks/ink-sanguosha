"""The public lobby preview runs the real board effects locally, including on direct links."""
from io import BytesIO
from PIL import Image, ImageChops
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
            expect(arena).to_have_attribute('data-pixi-state','ready',timeout=20000)
            canvas=arena.locator('canvas[data-pixi-layer=foreground]')
            dialog.get_by_role("button",name="重播").click()
            page.wait_for_function("""() => {
                const c=document.querySelector('.preview-arena canvas[data-render-cue="fire"]');
                return c && Number(c.dataset.renderElapsed)>=285 && Number(c.dataset.renderElapsed)<750;
            }""")
            dialog.get_by_role("button",name="暂停").click()
            expect(dialog.get_by_text("已暂停")).to_be_visible()
            elapsed=int(canvas.get_attribute('data-render-elapsed'))
            pose=Image.open(BytesIO(arena.screenshot())).convert('RGB')
            canvas.evaluate("el=>el.style.visibility='hidden'")
            bare=Image.open(BytesIO(arena.screenshot())).convert('RGB')
            canvas.evaluate("el=>el.style.removeProperty('visibility')")
            diff=ImageChops.difference(pose,bare).convert('L').histogram()
            assert sum(diff[15:])>120,(width,sum(diff[15:]))
            page.wait_for_timeout(1200)
            expect(arena).to_have_attribute("data-preview-step","0")
            assert elapsed==int(canvas.get_attribute('data-render-elapsed'))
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
                expect(canvas).to_have_attribute('data-render-cue',{'雷杀':'thunder','杀':'slash','南蛮入侵':'invasion'}[card])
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
            for name,cue in [('万箭齐发','arrows'),('铁索传火','impact-fire'),('铁索传雷','impact-thunder'),('濒死与阵亡','death')]:
                dialog.get_by_role('button',name=name,exact=True).click()
                expect(canvas).to_have_attribute('data-render-cue',cue,timeout=8000)
            dialog.get_by_role('button',name='技能横幅',exact=True).click()
            expect(arena).to_have_attribute('data-cut-in','武圣')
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
