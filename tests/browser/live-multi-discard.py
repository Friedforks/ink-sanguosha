"""Verify an atomic two-card discard in a real five-human room with a mobile spectator.

Usage: python tests/browser/live-multi-discard.py [http://127.0.0.1:5196]
No fixture routes, seeded decks, model keys or pre-existing rooms are used.
"""
import argparse
import importlib.util
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


spec = importlib.util.spec_from_file_location("live_table", Path(__file__).with_name("live-table.py"))
live = importlib.util.module_from_spec(spec)
spec.loader.exec_module(live)


def public_count(room, seat):
    assert room["decision"] is None, "Spectator received a private decision"
    players = room["game"]["players"]
    assert all("hand" not in player for player in players), "Spectator received private cards"
    return players[seat]["handCount"]


def run(url, browser):
    clients = [browser.new_context(viewport={"width": 1360, "height": 900}) for _ in live.NAMES]
    viewer = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    host = clients[0]
    code = None
    try:
        code = live.table_request(url, host, "create", size=len(clients), name=live.NAMES[0], draftMode="free")["code"]

        def request(context, op="state", **fields):
            return live.table_request(url, context, op, code, **fields)

        for seat, client in enumerate(clients):
            if seat:
                request(client, "join", name=live.NAMES[seat])
            request(client, "seat", kind="human", index=seat)
        request(viewer, "join", name="观战小满")
        start = request(host, "start")
        lord = next(p["seat"] for p in start["game"]["players"] if p.get("role") == "主公")
        for hero in ("黄月英", "关羽", "张飞", "吕布", "马超"):
            seat, _, decision = live.current_decision(url, code, clients, viewer)
            if hero == "黄月英":
                assert seat == lord, "The publicly announced lord must draft first"
            option = next(o for o in decision["options"] if o["id"] == "hero:" + hero)
            live.act(url, code, clients[seat], decision, option)

        seat, initial, play = live.current_decision(url, code, clients, viewer)
        owner = initial["game"]["players"][seat]
        assert seat == lord and owner["hero"] == "黄月英" and owner["hp"] == 4
        hand_ids = [c["id"] for c in owner["hand"]]
        assert owner["handCount"] == len(hand_ids) == 6
        actor = clients[seat]
        page = actor.new_page()
        watch = viewer.new_page()
        errors = []
        for tab in (page, watch):
            tab.on("pageerror", lambda error: errors.append(str(error)))
            tab.goto(f"{url}/?room={code}")

        hand = page.locator(".personal-hand")
        expect(hand).to_have_attribute("data-personal-seat", str(seat))
        watch.get_by_role("button", name="牌桌工具",exact=True).click()
        expect(watch.get_by_role("heading", name="观战席")).to_be_visible()
        watch.keyboard.press("Escape")
        expect(watch.locator(".personal-hand, .decision-panel, [data-hand-card], [data-card-batch]")).to_have_count(0)
        counter = f'.round-seat[data-seat="{seat}"] .seat-strip [title^="手牌"]'
        expect(watch.locator(counter)).to_have_attribute("title", "手牌 6 张")
        watch.evaluate(r"""selector => {
          window.handCounts = [];
          const record = () => {
            const number = document.querySelector(selector)?.title.match(/\d+/);
            if (number && window.handCounts.at(-1) !== Number(number[0]))
              window.handCounts.push(Number(number[0]));
          };
          record();
          new MutationObserver(record).observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['title']});
        }""", counter)

        end = next(o for o in play["options"] if o["id"] == "end")
        page.get_by_role("button", name=end["label"], exact=True).click()
        panel = page.locator("[data-card-batch]")
        expect(panel).to_contain_text("已选 0 / 2")
        expect(panel.locator("[data-batch-submit]")).to_have_count(0)
        decision = request(actor)["decision"]
        assert decision["multiCards"]["min"] == decision["multiCards"]["max"] == 2
        baseline = request(viewer)
        assert public_count(baseline, seat) == 6
        posts = []

        def record_action(req):
            if req.url.endswith("/api/table") and req.method == "POST":
                payload = req.post_data_json
                if payload.get("op") == "act":
                    posts.append(payload)

        page.on("request", record_action)
        faces = hand.locator("[data-batch-card]")
        expect(faces).to_have_count(6)
        ids = [int(value) for value in faces.evaluate_all("els => els.map(el => el.dataset.batchCard)")]
        assert set(ids) == set(hand_ids)
        for index, count in ((0, 1), (0, 0), (1, 1)):
            face = faces.nth(index)
            face.click()
            expect(panel).to_contain_text(f"已选 {count} / 2")
            expect(face).to_have_attribute("aria-pressed", "true" if count else "false")
            public = request(viewer)
            assert public_count(public, seat) == 6
            assert public["game"]["log"] == baseline["game"]["log"]
            assert public["game"]["discardCount"] == baseline["game"]["discardCount"]
            private = request(actor)
            assert private["decision"]["id"] == decision["id"]
            assert [c["id"] for c in private["game"]["players"][seat]["hand"]] == hand_ids
            assert not posts, "An unfinished selection sent an action"

        with page.expect_response(lambda r: r.url.endswith("/api/table")
                                  and r.request.method == "POST"
                                  and r.request.post_data_json.get("op") == "act") as submitted:
            faces.nth(2).click()
        assert submitted.value.ok, submitted.value.status
        expect(panel).to_have_count(0)
        assert len(posts) == 1, posts
        payload = posts[0]
        assert payload["optionId"] == "cards-batch" and payload["decisionId"] == decision["id"], payload
        assert json.loads(payload["cardIds"]) == ids[1:3], payload
        remaining = request(actor)["game"]["players"][seat]["hand"]
        assert {c["id"] for c in remaining} == set(hand_ids) - set(ids[1:3])
        public = request(viewer)
        assert public_count(public, seat) == 4
        assert public["game"]["discardCount"] == baseline["game"]["discardCount"] + 2
        expect(watch.locator(counter)).to_have_attribute("title", "手牌 4 张", timeout=15000)
        expect(watch.locator(".personal-hand, .decision-panel, [data-hand-card], [data-card-batch]")).to_have_count(0)
        assert watch.evaluate("window.handCounts") == [6, 4]
        assert not errors, errors
    finally:
        try:
            if code:
                assert live.table_request(url, host, "close", code)["phase"] == "closed"
        finally:
            for context in [viewer, *clients]:
                context.close()
    print(f"PASS: lord seat {lord + 1}, 4 HP; one cards-batch for the selected two cards, "
          "mobile spectator saw 6 -> 4 with private hands hidden; room closed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5196")
    args = parser.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(headless=True, executable_path=live.browser_path())
        try:
            run(args.url.rstrip("/"), browser)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
