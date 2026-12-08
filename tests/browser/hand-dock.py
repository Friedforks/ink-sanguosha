"""Verify the personal hand dock against real eight-player engine snapshots and actions."""
import argparse
import json
from pathlib import Path
import re
import runpy
import subprocess

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
BROWSER = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]
SIZES = [(1920, 1080), (1440, 900), (390, 844), (320, 650), (844, 390)]


def check_decision_dock(page, ask, reset, actions, capture=None):
    bar = page.get_by_role("region", name="当前操作")
    heading = page.locator(".personal-hand .hand-heading")
    flyout = bar.locator(".decision-flyout")
    hud = page.locator(".battle-hud")
    touch = page.evaluate("matchMedia('(pointer: coarse)').matches")

    def press(button):
        button.tap() if touch else button.click()

    def check_anchor():
        expect(bar).to_be_visible()
        expect(heading).to_be_in_viewport()
        b, h = bar.bounding_box(), heading.bounding_box()
        gap = h["y"] - (b["y"] + b["height"])
        assert -1 <= gap <= 18, ("Decision must sit directly above the hand", gap, b, h)

    def check_flyout():
        expect(flyout).to_be_visible()
        f, b, top = flyout.bounding_box(), bar.bounding_box(), hud.bounding_box()
        assert f["y"] + f["height"] <= b["y"] + 1, ("Panel covers the decision and hand", f, b)
        assert f["y"] >= top["y"] + top["height"] - 1, ("Panel extends behind the room header", f, top)

    reset("dockResponse")
    expect(bar).to_contain_text("闪")
    check_anchor()
    toggle = heading.locator(".dock-toggle")
    if toggle.is_visible():
        press(toggle)
        expect(page.locator("#personal-hand-cards")).to_be_hidden()
        check_anchor()
        press(toggle)
        expect(page.locator("#personal-hand-cards")).to_be_visible()
    before = ask(op="state")["game"]["players"][0]
    card = next(c for c in before["hand"] if c["name"] == "闪")
    if capture:
        page.evaluate("document.fonts.ready")
        page.locator(".personal-hand .painted-card-art").evaluate_all("els=>Promise.all(els.map(e=>e.decode()))")
        page.screenshot(path=str(capture), animations="disabled")
    press(page.locator(f'.personal-hand [data-hand-card="{card["id"]}"] .printed-card'))
    expect(bar).to_have_count(0)
    assert len(actions) == 1 and ask(op="state")["game"]["players"][0]["hp"] == before["hp"]

    reset("rende")
    trigger = bar.get_by_role("button", name="发动技能")
    press(trigger)
    check_anchor()
    check_flyout()
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    expect(flyout).to_be_hidden()

    reset("stargaze")
    press(bar.locator('[data-skill-choice="invoke"]'))
    expect(flyout.locator("[data-stargaze]")).to_be_visible()
    check_flyout()
    press(flyout.get_by_role("button", name="确认牌序"))
    expect(page.locator("[data-stargaze]")).to_have_count(0)


def check_iron_chain(page, ask, reset, actions, capture=None):
    """Click the physical card in an eight-seat game and check the resolved engine state."""
    touch = page.evaluate("matchMedia('(pointer: coarse)').matches")

    def press(button):
        if touch:
            button.tap()
        else:
            button.click()

    def deal(scenario):
        reset(scenario)
        game = ask(op="state")["game"]
        card_id = game["players"][0]["hand"][0]["id"]
        face = page.locator(f'.personal-hand [data-hand-card="{card_id}"] .printed-card')
        return game, card_id, face

    def choose(face):
        press(face)
        dialog = page.get_by_role("dialog")
        expect(dialog.get_by_role("button", name=re.compile("重铸"))).to_be_visible()
        assert not actions, "Opening card choices committed the card"
        return dialog

    def verify_draw(game, card_id):
        expect(page.locator(f'.personal-hand [data-hand-card="{card_id}"]')).to_have_count(0)
        after = ask(op="state")["game"]
        former = {card["id"] for card in game["players"][0]["hand"]}
        hand = {card["id"] for card in after["players"][0]["hand"]}
        assert former - hand == {card_id} and len(hand - former) == 1
        assert after["deckCount"] == game["deckCount"] - 1
        assert after["discardCount"] == game["discardCount"] + 1
        assert not any(p.get("chained") for p in after["players"])
        assert any("重铸" in entry for entry in after["log"])
        reveal = after["reveals"][-1]
        assert [card["id"] for card in reveal["cards"]] == [card_id] and "重铸" in reveal["note"]

    for scenario in ("chainToggle", "chainPangTong"):
        game, card_id, face = deal(scenario)
        dialog = choose(face)
        if scenario == "chainToggle":
            expect(dialog.get_by_role("button", name=re.compile("使用"))).to_be_visible()
            if capture:
                page.screenshot(path=str(capture), animations="disabled")
            page.keyboard.press("Escape")
            expect(dialog).not_to_be_visible()
            assert not actions
            dialog = choose(face)
        press(dialog.get_by_role("button", name=re.compile("重铸")))
        verify_draw(game, card_id)
        assert [action["optionId"] for action in actions] == [f"recast:{card_id}"]

    game, card_id, face = deal("chainRecastOnly")
    expect(face).to_contain_text("重铸")
    press(face)
    verify_draw(game, card_id)
    assert [action["optionId"] for action in actions] == [f"recast:{card_id}"]

    for link_seats in (False, True):
        game, card_id, face = deal("chainToggle")
        press(choose(face).get_by_role("button", name=re.compile("使用")))
        expect(page.get_by_role("dialog")).not_to_be_visible()
        seat = lambda n: page.locator(f'.round-seat[data-seat="{n}"][data-targetable="true"]')
        expect(seat(1)).to_be_visible()
        shortcut = page.locator(".decision-panel").get_by_role("button", name=re.compile("重铸"))
        expect(shortcut).to_be_visible()
        if not link_seats:
            press(shortcut)
            verify_draw(game, card_id)
            continue
        press(seat(1))
        expect(shortcut).to_have_count(0)
        press(seat(2))
        expect(page.locator('.round-seat[data-chained="true"]')).to_have_count(2)
        assert [action["optionId"] for action in actions] == [f"card:{card_id}", "seat:1", "seat:2"]
        assert ask(op="state")["game"]["deckCount"] == game["deckCount"]


def verify(origin, captures):
    with subprocess.Popen(
        ["node", "--import", "tsx", "tests/browser/target-room.ts"], cwd=ROOT,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf8", text=True
    ) as fixture, sync_playwright() as pw, pw.chromium.launch(executable_path=BROWSER()) as browser:
        def ask(**data):
            fixture.stdin.write(json.dumps(data) + "\n")
            fixture.stdin.flush()
            reply = json.loads(fixture.stdout.readline())
            assert "room" in reply, reply
            return reply["room"]

        for width, height in SIZES:
            mobile = width <= 850
            ctx = browser.new_context(viewport={"width": width, "height": height}, has_touch=mobile,
                                      is_mobile=mobile, reduced_motion="reduce")
            page = ctx.new_page()
            page.set_default_timeout(6500)
            errors, actions = [], []
            seat = 0
            page.on("pageerror", lambda error: errors.append(str(error)))

            def api(route):
                data = dict(route.request.post_data_json, seat=seat)
                if data["op"] == "act":
                    actions.append(data)
                route.fulfill(json={"room": ask(**data)})

            page.route("**/api/table", api)
            dock = page.locator(".battle-console")
            cards = dock.locator(".spring-card .hand-card")
            rail = dock.get_by_role("complementary", name="我的装备与状态")
            fan = dock.locator("#personal-hand-cards")

            def reset(scenario, perspective=0):
                nonlocal seat
                seat = perspective
                ask(op="reset", scenario=scenario, size=8)
                page.goto(origin.rstrip("/") + "/?room=TARGET")
                expect(page.locator(".round-seat")).to_have_count(8)
                if seat >= 0:
                    expect(rail).to_be_visible()
                actions.clear()

            def bounds(item):
                return item.bounding_box()

            def check_fit():
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), width
                assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1"), (width, height)
                b, r, f = bounds(dock), bounds(rail), bounds(fan)
                assert r["x"] + r["width"] <= width + 1 and r["x"] >= 0, (width, r)
                assert b["y"] + b["height"] <= height + 1, (width, b)
                assert f["x"] + f["width"] <= r["x"] + 2, (width, r, f)
                assert dock.locator(".decision-panel,.command-skills,.board-tools-panel,.playback-controls,.battle-captions,.seat-portrait").count() == 0
                if cards.count():
                    assert bounds(cards.first)["y"] + bounds(cards.first)["height"] <= height + 1

            reset("dockSingle")
            expect(cards).to_have_count(1)
            check_fit()
            expect(dock.get_by_role("button",name="向后翻看手牌")).to_have_count(0)
            single = bounds(cards.first)
            if width >= 1000:
                assert abs(single["x"] + single["width"]/2 - width/2) <= 12, (width, single)
            cards.first.click()
            expect(page.locator(".round-seat[data-targetable=true]").first).to_be_visible()
            assert len(actions) == 1 and actions[0]["optionId"].startswith("card:")

            capture = None
            if captures and width == 1440:
                captures.mkdir(exist_ok=True, parents=True)
                capture = captures / "墨阵-手牌上方操作提示.png"
            check_decision_dock(page, ask, reset, actions, capture)

            reset("dockTable")
            expect(cards).to_have_count(6)
            check_fit()
            if captures and width in (1440,390):
                captures.mkdir(exist_ok=True, parents=True)
                page.evaluate("document.fonts.ready")
                page.locator(".painted-card-art").first.evaluate("img=>img.decode()")
                page.wait_for_timeout(330)
                filename = "墨阵-新版手牌区-" + ("桌面" if width == 1440 else "手机") + ".png"
                page.screenshot(path=str(captures / filename), animations="disabled")
            if width in (320, 390):
                next_cards = dock.get_by_role("button",name="向后翻看手牌")
                expect(next_cards).to_be_enabled()
                next_cards.click()
                page.wait_for_function("""() => {
                    const fan = document.querySelector('#personal-hand-cards');
                    const last = fan.lastElementChild.getBoundingClientRect();
                    return last.right <= fan.getBoundingClientRect().right + 1;
                }""", timeout=2200)
                expect(cards.last).to_be_in_viewport()
            equipment = rail.locator(".dock-equipment")
            equipment.click()
            dialog = page.get_by_role("dialog", name="装备区", exact=True)
            expect(dialog).to_contain_text("藤甲")
            expect(dialog).to_contain_text("的卢")
            page.keyboard.press("Escape")
            expect(equipment).to_be_focused()
            status = rail.locator(".dock-status")
            status.click()
            dialog = page.get_by_role("dialog", name="我的状态", exact=True)
            expect(dialog).to_contain_text("连环")
            page.keyboard.press("Escape")
            expect(status).to_be_focused()
            assert not actions

            reset("dockCrowded")
            expect(cards).to_have_count(24)
            check_fit()
            if fan.evaluate("el=>el.scrollWidth>el.clientWidth+2"):
                next_cards = dock.get_by_role("button",name="向后翻看手牌")
                expect(next_cards).to_be_enabled()
                next_cards.click()
                page.wait_for_function("document.querySelector('#personal-hand-cards').scrollLeft>0")
                expect(dock.get_by_role("button",name="向前翻看手牌")).to_be_enabled()
                fan.evaluate("el=>{el.scrollLeft=el.scrollWidth}")
                expect(next_cards).to_be_disabled()
            expect(cards.last).to_be_in_viewport()
            inspect = cards.last.locator(".card-inspect")
            inspect.click()
            expect(page.get_by_role("dialog").get_by_role("heading", name="牌的效果")).to_be_visible()
            page.keyboard.press("Escape")
            assert not actions

            reset("dockEmpty")
            expect(cards).to_have_count(0)
            expect(fan).to_contain_text("没有手牌")
            check_fit()
            reset("dockTable", perspective=-1)
            expect(dock).to_have_count(0)
            expect(page.locator("[data-hand-card]")).to_have_count(0)
            if width in (1440, 390, 320):
                capture = captures / "墨阵-铁索重铸.png" if captures and width == 1440 else None
                check_iron_chain(page, ask, reset, actions, capture)
                print(f"{width}x{height}: Iron Chain use, recast, target shortcut, Pang Tong and use restriction passed.", flush=True)
            assert not errors, errors
            print(f"{width}x{height} eight seats: centered hand, gear, status, targeting, overflow, empty hand and spectator passed.",flush=True)
            ctx.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--captures", type=Path)
    args = parser.parse_args()
    verify(args.origin, args.captures)

