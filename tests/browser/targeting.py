"""Run against a local preview: python tests/browser/targeting.py http://127.0.0.1:5181"""
import argparse
import json
import re
import os
from pathlib import Path
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("--captures", type=Path)
    args = parser.parse_args()
    assert urlparse(args.url).hostname in {"localhost", "127.0.0.1", "::1"}
    project = Path(__file__).resolve().parents[2]
    proc = subprocess.Popen(
        ["node", "--import", "tsx", "tests/browser/target-room.ts"], cwd=project,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
    )

    def request(op, seat=0, **fields):
        proc.stdin.write(json.dumps(dict(op=op, seat=seat, **fields)) + "\n")
        proc.stdin.flush()
        result = json.loads(proc.stdout.readline())
        assert "room" in result, result.get("error")
        return result["room"]

    def respond(seat, prefix):
        d = request("state", seat)["decision"]
        option = next(o for o in d["options"] if o["id"].startswith(prefix))
        return request("act", seat, decisionId=d["id"], optionId=option["id"])

    errors, posts = [], []
    with sync_playwright() as pw:
        executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        edge = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe"
        if executable is None and edge.is_file():
            executable = str(edge)
        browser = pw.chromium.launch(headless=True, executable_path=executable)
        context = browser.new_context()
        def route_api(route):
            data = route.request.post_data_json
            if data["op"] == "act":
                posts.append(data)
            route.fulfill(json={"room": request(**data)})
        def new_page(ctx):
            surface=ctx.new_page()
            surface.add_init_script("""
                window.inkFlights = [];
                window.combatCues = [];
                new MutationObserver(rows => {
                    for (const row of rows) {
                        const cue = row.target.getAttribute('data-brush-cue');
                        if (cue && window.combatCues.at(-1)!==cue) window.combatCues.push(cue);
                    }
                }).observe(document, {subtree:true, attributes:true, attributeFilter:['data-brush-cue']});
                window.addEventListener('click', e => {
                    const el = e.target.closest('[data-hand-card]');
                    if (el) {
                        const box = el.getBoundingClientRect();
                        window.lastPhysicalPlay = {x:box.x+box.width/2,y:box.y+box.height/2};
                    }
                }, true);
                window.addEventListener('ink:flight', ({detail}) => {
                    const canvas = document.querySelector('.battle-vfx-canvas');
                    const center = document.querySelector('[data-center-stage], .round-stage .table-center');
                    const box = canvas.getBoundingClientRect();
                    const c = center?.getBoundingClientRect();
                    const clicked = window.lastPhysicalPlay;
                    window.inkFlights.push({...detail, startError:clicked && Math.hypot(
                        box.left+detail.fromX*box.width/canvas.clientWidth-clicked.x,
                        box.top+detail.fromY*box.height/canvas.clientHeight-clicked.y),centerError: c && Math.hypot(
                        box.left + detail.toX * box.width/canvas.clientWidth - c.left-c.width/2,
                        box.top + detail.toY * box.height/canvas.clientHeight - c.top-c.height/2)});
                });
            """)
            surface.on("pageerror", lambda error: errors.append(str(error)))
            surface.route("**/api/table", route_api)
            return surface
        page = new_page(context)
        def reset(size, scenario):
            request("reset", size=size, scenario=scenario)
            page.goto(args.url.rstrip("/") + "/?room=TARGET")
            expect(page.locator(".round-seat")).to_have_count(size)
            if not page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"):
                expect(page.locator(".round-stage")).to_have_attribute("data-pixi-state", "ready", timeout=20000)
        def select_card(name):
            face = page.locator(".personal-hand .hand-card.legal .printed-card").filter(
                has=page.get_by_text(name, exact=True)
            ).first
            commit(face.click)
        def commit(click):
            before = len(posts)
            with page.expect_response(lambda res: res.url.endswith("/api/table") and res.request.post_data_json.get("op")=="act"):
                click()
            assert len(posts) == before+1
            expect(page.get_by_role("button",name="确认出牌",exact=True)).to_have_count(0)
        def pick_target(i):
            commit(seat(i).click)
        def seat(i):
            return page.locator(f'.round-seat[data-seat="{i}"]')
        def arrow(source, target):
            return page.locator(f'.round-stage svg [data-from="{source}"][data-to="{target}"]').first
        def capture(name):
            if args.captures:
                args.captures.mkdir(parents=True, exist_ok=True)
                page.locator(".round-board").screenshot(path=str(args.captures / (name + ".png")))
        try:
            for width, height in [(1440,900), (390,844), (320,650)]:
                if width == 390:
                    context.close()
                    context=browser.new_context(is_mobile=True,has_touch=True,device_scale_factor=1)
                    page=new_page(context)
                page.set_viewport_size({"width":width, "height":height})
                for size in (5,6,7,8):
                    reset(size, "slash")
                    select_card("杀")
                    expect(seat(1)).to_contain_text("可选")
                    assert "可选" not in seat(3).inner_text()
                    count = len(posts)
                    seat(1).focus()
                    expect(arrow(0,1)).to_be_attached()
                    if size==8:
                        page.get_by_role("button",name="查看马超技能",exact=True).click()
                        expect(page.get_by_role("dialog").locator("h2")).to_have_text("马超")
                        page.get_by_role("dialog").get_by_role("button",name="关闭",exact=True).click()
                    assert len(posts) == count and request("state",-1)["game"]["resolution"] is None
                    page.locator(".decision-options button").filter(has_text="取消").click()
                    assert request("state",-1)["game"]["resolution"] is None
                    select_card("杀")
                    commit(seat(1).tap if width < 500 else seat(1).click)
                    expect(arrow(0,1)).to_be_attached()
                    if size == 5:
                        page.wait_for_function("inkFlights.some(f=>f.visual==='card' && f.label==='杀' && f.toAnchor==='center')")
                        flight = page.evaluate("inkFlights.find(f=>f.label==='杀' && f.toAnchor==='center')")
                        assert flight['fromAnchor'] == 'hand-0' and flight['centerError'] < 3 and flight['startError'] < 3, flight
                    assert posts[-1]["optionId"] == "seat:1"
                    assert request("state",-1)["decision"] is None
                    page.reload()
                    expect(arrow(0,1)).to_be_attached()
                    gap=arrow(0,1).evaluate("""path=>{
                        const q=path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM());
                        const b=document.querySelector('.round-seat[data-seat="1"]').getBoundingClientRect();
                        return Math.hypot(Math.max(b.left-q.x,0,q.x-b.right), Math.max(b.top-q.y,0,q.y-b.bottom));
                    }""")
                    assert gap < 22, (width,size,gap)
                    expect(page.locator(".seat-effect")).to_have_count(0)
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                reset(8, "skillMarks")
                expect(page.locator('.dock-status')).to_have_attribute('aria-label', re.compile('雄乱'))
                badge = page.locator('[data-status-seat="1"]')
                expect(badge).to_have_text("雄乱+2")
                select_card("杀")
                before = len(posts)
                (badge.tap if width < 500 else badge.click)()
                statuses = page.get_by_role("region", name="当前状态")
                expect(statuses).to_contain_text("大雾")
                expect(statuses).to_contain_text("星 1")
                restriction = statuses.locator("dl > div").filter(has_text="雄乱")
                expect(restriction).to_contain_text("来自 1 号席")
                expect(restriction).to_contain_text("不能使用或打出手牌")
                page.get_by_role("dialog").get_by_role("button", name="关闭", exact=True).click()
                assert len(posts) == before
                expect(seat(1)).to_have_attribute("data-targetable", "true")
                reset(8, "crowdedZones")
                expect(page.locator("[data-seat-zone]")).to_have_count(4)
                # A fresh portrait wrapper must not put an adjacent seat above these zone buttons.
                blocked = page.locator(".round-seat, [data-seat-zone]").evaluate_all("""elements =>
                  elements.flatMap(el => {
                    el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
                    const b=el.getBoundingClientRect();
                    const hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
                    return el.contains(hit) ? [] : [el.getAttribute('aria-label')];
                  })""")
                assert not blocked, (width, blocked)
                for owner,zone in [(5,'judge'),(6,'equip')]:
                    control=page.locator(f'[data-owner-seat="{owner}"][data-seat-zone="{zone}"]')
                    (control.tap if width<500 else control.click)()
                    dialog=page.get_by_role('dialog')
                    expect(dialog.locator('[data-zone-card]')).to_have_count(1)
                    dialog.get_by_role('button',name='关闭',exact=True).click()
                print(f"Verified 5–8 seats at {width} pixels", flush=True)
            context.close()
            context=browser.new_context(viewport={"width":1440,"height":900})
            page=new_page(context)
            reset(8,"multiple")
            select_card("杀")
            pick_target(1)
            assert request("state",-1)["game"]["resolution"] is None
            pick_target(2)
            commit(page.locator(".decision-options button").filter(has_text="确认").click)
            r = request("state",-1)["game"]["resolution"]
            assert [t["seat"] for t in r["targets"]] == [1,2]
            for scenario, name in [("response","闪"),("rescue","桃")]:
                reset(5,scenario)
                d = request("state")["decision"]
                assert d and d["seat"] == 0
                select_card(name)
                if scenario == "response":
                    expect(seat(0).locator('[data-motion="response"]')).to_have_text("闪")
                    page.wait_for_function("inkFlights.some(f=>f.fromAnchor==='hand-0' && f.visual==='card' && f.label==='闪')")
                    page.wait_for_function("combatCues.includes('dodge')")
                else:
                    expect(seat(1).locator('[data-motion="heal"]')).to_contain_text("+1")
                    page.wait_for_function("combatCues.includes('recover')")
                state = request("state")["game"]["players"]
                assert state[0]["handCount"] == 0
                assert state[0]["hp"] == 4 and (scenario != "rescue" or state[1]["hp"] == 1)
            reset(5, "batchBalance")
            page.locator('[data-batch-card]').first.click()
            # Sample rendered frames from before the action. Sequential locator
            # assertions can miss a short animation between polling intervals.
            page.evaluate("""() => {
                const seen = window.balancePlayback = {stages: [], art: false, flight: false};
                const seat = document.querySelector('.round-seat[data-seat="0"]');
                function sample(now) {
                    const badge = seat.querySelector('[data-motion]');
                    const stage = badge?.dataset.motion;
                    if (stage && badge.getBoundingClientRect().width > 0) {
                        if (seen.stages.at(-1) !== stage) seen.stages.push(stage);
                        if (stage === 'skill' && badge.textContent === '制衡') {
                            seen.art ||= !!seat.querySelector('.skill-art')?.getBoundingClientRect().width;
                        }
                        if (stage === 'draw' && badge.textContent.includes('摸 1')) {
                            seen.start ??= now;
                            seen.flight ||= inkFlights.some(f=>f.visual==='draw' && f.fromAnchor==='deck' && f.toAnchor==='hand-0' && f.label==='');
                        }
                    }
                    if (seen.start !== undefined && stage !== 'draw') seen.end = now;
                    else requestAnimationFrame(sample);
                }
                requestAnimationFrame(sample);
            }""")
            commit(page.locator('[data-batch-submit]').click)
            page.wait_for_function("window.balancePlayback.end !== undefined", timeout=6000)
            timeline = page.evaluate("window.balancePlayback")
            assert timeline['stages'] == ['skill', 'draw'] and timeline['art'] and timeline['flight'], timeline
            assert timeline['end'] - timeline['start'] >= 480, timeline
            reset(5,"choice")
            before = len(posts)
            faces = page.locator(".hand-row .printed-card")
            page.get_by_role("button",name="房间操作").click()
            page.get_by_role("button",name="返回大厅",exact=True).click()
            page.get_by_role("button",name="规则手册",exact=True).click()
            page.get_by_role("button",name="我的牌桌",exact=True).click()
            assert len(posts) == before
            request("shorten")
            expect(page.locator(".round-board")).to_contain_text("等待结算",timeout=7000)
            faces.last.click()
            assert len(posts) == before
            reset(8,"redirect")
            select_card("杀")
            pick_target(1)
            respond(1,"liuli:")
            respond(1,"seat:2")
            expect(arrow(0,2)).to_be_attached(timeout=8000)
            reset(8,"group")
            select_card("南蛮入侵")
            expect(arrow(0,1)).to_be_attached()
            # The last seat protects the first target. Only the public target is identified before the play.
            assert request("state",-1)["pendingSeat"] is None
            respond(7,"card:")
            expect(arrow(0,2)).to_be_attached(timeout=8000)
            capture("南蛮入侵-第二席响应")
            respond(2,"card:")
            expect(arrow(0,4)).to_be_attached(timeout=8000)
            expect(page.locator('.route-line[data-line^="target-"]')).to_have_count(1)
            r=request("state",-1)["game"]["resolution"]
            assert [t["result"] for t in r["targets"][:3]] == ["countered","answered","hit"]
            page.emulate_media(reduced_motion="reduce")
            page.reload()
            expect(arrow(0,4)).to_be_attached()
            expect(page.locator(".seat-effect")).to_have_count(0)
            capture("南蛮入侵-逐席结算")
            reset(5, "response")
            select_card("闪")
            expect(seat(0).locator('[data-motion="response"]')).to_have_text("闪")
            expect(page.locator('.round-stage')).to_have_attribute('data-pixi-state','reduced')
            assert page.evaluate('inkFlights.length') == 0
            expect(seat(0).locator('.motion-accent')).to_be_hidden()
            assert not errors, errors
            print("Verified target clicks, previews, cancellation, multi-target attacks, redirects, AOE, reconnect and reduced motion.")
        finally:
            browser.close()
            proc.stdin.close()
            proc.wait(timeout=10)


if __name__ == "__main__":
    main()
