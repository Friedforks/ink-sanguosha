"""Run a five-player browser smoke test against a running game server.

Usage: python tests/browser/live-table.py [http://127.0.0.1:5181]
Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to select a Chromium executable.
The test creates an all-human room and closes it on exit.
"""
import argparse
import os
from pathlib import Path

from playwright.sync_api import BrowserContext, expect, sync_playwright


NAMES = ("青山", "山月", "风荷", "白川", "清溪")


def browser_path():
    override = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
    if override:
        return override
    if os.name == "nt":
        for location in ("ProgramFiles(x86)", "ProgramFiles"):
            root = os.environ.get(location)
            if root:
                edge = Path(root) / "Microsoft/Edge/Application/msedge.exe"
                if edge.is_file():
                    return str(edge)
    return None  # Playwright's installed Chromium.


def table_request(url, context: BrowserContext, operation, code="", **fields):
    response = context.request.post(
        f"{url}/api/table",
        data={"op": operation, "code": code, **fields},
        timeout=35000,
    )
    body = response.json()
    assert response.ok, (operation, response.status, body.get("error"))
    return body["room"]


def current_decision(url, code, clients, viewer):
    public_seat = table_request(url, viewer, "state", code)["pendingSeat"]
    # Private response windows identify their owner only to the relevant seat.
    candidates = [public_seat] if public_seat is not None else range(len(clients))
    for seat in candidates:
        room = table_request(url, clients[seat], "state", code)
        if room["decision"]:
            return seat, room, room["decision"]
    raise AssertionError("The started game has no pending decision in any seat.")


def act(url, code, context, decision, option):
    return table_request(
        url, context, "act", code, decisionId=decision["id"], optionId=option["id"]
    )


def find_hand_play(url, code, clients, viewer):
    for _ in range(75):
        seat, room, decision = current_decision(url, code, clients, viewer)
        hand = {card["id"]: card for card in room["game"]["players"][seat]["hand"]}
        options = decision["options"]
        if "出牌阶段" in decision["prompt"]:
            for option in options:
                if option["id"].startswith("card:") and option.get("cardId") in hand:
                    return seat, decision, option, hand[option["cardId"]]
        fallback = next(
            (o for o in options if o["id"] in {"pass", "end", "confirm", "done"}),
            options[0],
        )
        act(url, code, clients[seat], decision, fallback)
    raise AssertionError("No ordinary legal hand play appeared in 75 decisions.")


def check_game(url, browser):
    clients = [
        browser.new_context(viewport={"width": 1440, "height": 960}) for _ in NAMES
    ]
    viewer = browser.new_context()
    code = table_request(url, clients[0], "create", size=len(NAMES), name=NAMES[0])["code"]
    errors = []
    try:
        for seat, client in enumerate(clients):
            if seat:
                table_request(url, client, "join", code, name=NAMES[seat])
            table_request(url, client, "seat", code, kind="human", index=seat)
        table_request(url, viewer, "join", code, name="观众")
        table_request(url, clients[0], "start", code)

        for index, _ in enumerate(clients):
            seat, _, decision = current_decision(url, code, clients, viewer)
            assert all(o["id"].startswith("hero:") for o in decision["options"])
            if index:
                act(url, code, clients[seat], decision, decision["options"][0])
                continue
            page = clients[seat].new_page()
            page.goto(f"{url}/?room={code}")
            candidates = page.get_by_label("本席候选武将")
            preview = candidates.get_by_label("待确认的武将")
            expect(candidates.locator(".draft-general")).to_have_count(len(decision["options"]))
            for option in decision["options"]:
                name = option["id"][5:]
                candidates.get_by_role("button", name="查看" + name, exact=True).click()
                expect(preview.get_by_role("heading", name=name, exact=True)).to_be_visible()
                expect(preview.locator(".draft-skills p").first).to_be_visible()
            assert table_request(url, clients[seat], "state", code)["decision"]["id"] == decision["id"]
            first = decision["options"][0]["id"][5:]
            candidates.get_by_role("button", name="查看" + first, exact=True).click()
            with page.expect_response(lambda r: r.url.endswith("/api/table") and r.request.post_data_json.get("op")=="act"):
                preview.get_by_role("button", name="确认选择" + first, exact=True).click()
            page.close()

        seat, decision, option, card = find_hand_play(url, code, clients, viewer)
        actor = clients[seat]
        page = actor.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        room_url = f"{url}/?room={code}"
        page.goto(room_url)
        hand = page.locator(".personal-hand")
        expect(hand).to_have_attribute("data-personal-seat", str(seat))

        other = (seat + 1) % len(clients)
        page.locator(f'.round-seat[data-seat="{other}"]').click()
        dialog = page.get_by_role("dialog")
        expect(dialog.locator(".player-read")).to_have_attribute("data-inspect-seat", str(other))
        for heading in ("武将技能", "装备区", "判定区"):
            expect(dialog.get_by_role("heading", name=heading).first).to_be_visible()
        expect(hand).to_have_attribute("data-personal-seat", str(seat))
        dialog.get_by_role("button", name="关闭", exact=True).click()

        item = hand.locator(f'[data-hand-card="{card["id"]}"]')
        item.locator(".card-inspect").click()
        expect(dialog.locator("h2")).to_have_text(card["name"])
        expect(dialog.get_by_role("heading", name="牌的效果")).to_be_visible()
        paper = dialog.locator("[data-paper-card]")
        expect(paper).to_have_attribute("data-paper-card", card["name"])
        paper.evaluate("img => img.decode()")
        assert paper.evaluate("img => img.currentSrc.startsWith('data:image/svg+xml,')")
        assert table_request(url, actor, "state", code)["decision"]["id"] == decision["id"]
        dialog.get_by_role("button", name="关闭", exact=True).click()

        def is_act(response):
            return (
                response.url.endswith("/api/table")
                and response.request.method == "POST"
                and (response.request.post_data_json or {}).get("op") == "act"
            )

        sent = []
        page.on("request", lambda req: sent.append(req.post_data_json) if req.url.endswith("/api/table")
                and req.method == "POST" and req.post_data_json.get("op") == "act" else None)
        item.locator(".card-inspect").click()
        assert not sent
        with page.expect_response(is_act, timeout=12000) as submitted:
            dialog.locator(".card-choices button").filter(has_text=option["label"]).first.click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_role("button", name="确认出牌", exact=True)).to_have_count(0)
        result = submitted.value
        assert result.ok and result.request.post_data_json["optionId"] == option["id"]
        assert len(sent) == 1

        spectator = viewer.new_page()
        spectator.on("pageerror", lambda error: errors.append(str(error)))
        spectator.goto(room_url)
        expect(spectator.locator(".spectator-panel")).to_be_visible()
        expect(spectator.locator(".personal-hand")).to_have_count(0)
        expect(spectator.locator(".decision-panel")).to_have_count(0)
        public = table_request(url, viewer, "state", code)
        assert all("hand" not in p for p in public["game"]["players"])
        assert not errors, errors
    finally:
        table_request(url, clients[0], "close", code)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5181")
    args = parser.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(headless=True, executable_path=browser_path())
        try:
            check_game(args.url.rstrip("/"), browser)
        finally:
            browser.close()
    print("Five-player room passed inspection, fixed-hand, card action and spectator checks.")


if __name__ == "__main__":
    main()
