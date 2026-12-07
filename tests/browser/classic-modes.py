"""Exercise all four room modes, deck labels, private draft and first reveal on a running server."""
import argparse
import runpy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name("live-table.py")))
request, decision, act = (helpers[k] for k in ("table_request", "current_decision", "act"))


def room_from_dialog(page, origin, mode, size):
    page.goto(origin)
    page.get_by_role("button", name="创建房间", exact=True).click()
    dialog = page.get_by_role("dialog")
    selector=dialog.get_by_label("对战玩法")
    if mode=="identity":
        expect(selector).to_have_value("identity")
    selector.select_option(mode)
    count=160 if mode in ("military8","identity") else 108
    expect(selector.locator("option:checked")).to_contain_text(str(count)+" 张")
    expect(selector.locator("..").locator("small")).to_contain_text(str(count)+" 张")
    dialog.locator("input[required]").first.fill("房主")
    sizes = dialog.get_by_role("group", name="参战人数")
    sizes.get_by_role("button", name=str(size) + " 人", exact=True).click()
    if mode == "military8":
        expect(sizes.get_by_role("button")).to_have_count(1)
    with page.expect_response(lambda r: r.url.endswith("/api/table") and (r.request.post_data_json or {}).get("op") == "create") as result:
        dialog.locator("button[type=submit]").click()
    room = result.value.json()["room"]
    assert room["mode"] == mode and room["size"] == size
    expect(page.get_by_role("heading", name="房间准备")).to_be_visible()
    expect(page.locator(".table-heading .eyebrow")).to_contain_text(str(count)+" 张牌")
    return room["code"]


def main(origin):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=helpers["browser_path"]())
        clients = [browser.new_context(viewport={"width": 1200, "height": 850}) for _ in range(4)]
        watch = browser.new_context()
        host = clients[0].new_page()
        errors = []
        host.on("pageerror", lambda error: errors.append(str(error)))
        for mode,size in [("identity",5),("standard",6),("military8",8)]:
            code = room_from_dialog(host, origin, mode, size)
            request(origin, clients[0], "close", code)
            host = clients[0].new_page()
        code = room_from_dialog(host, origin, "kingdoms", 4)
        try:
            for i, client in enumerate(clients):
                if i:
                    request(origin, client, "join", code, name="军师" + str(i))
                request(origin, client, "seat", code, kind="human", index=i)
            request(origin, watch, "join", code, name="观战")
            request(origin, clients[0], "start", code)
            actor, room, d = decision(origin, code, clients, watch)
            page = clients[actor].new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(origin + "/?room=" + code)
            expect(page.locator("[data-kingdom-candidate]")).to_have_count(4)
            page.locator("[data-kingdom-candidate] summary").first.click()
            expect(page.locator("[data-kingdom-candidate] details[open] p").first).to_be_visible()
            for _ in range(2):
                options = page.locator(".kingdom-draft-card button:enabled")
                with page.expect_response(lambda r: r.url.endswith("/api/table") and (r.request.post_data_json or {}).get("op") == "act"):
                    options.first.click()
            for _ in range(6):
                seat, _, d = decision(origin, code, clients, watch)
                act(origin, code, clients[seat], d, d["options"][0])
            seat, _, d = decision(origin, code, clients, watch)
            assert "准备阶段" in d["prompt"]
            act(origin, code, clients[seat], d, next(o for o in d["options"] if o["id"] == "deputy"))
            spectator = watch.new_page()
            spectator.on("pageerror", lambda error: errors.append(str(error)))
            spectator.goto(origin + "/?room=" + code)
            expect(spectator.locator(".kingdom-half")).to_have_count(8)
            expect(spectator.locator(".kingdom-half.revealed")).to_have_count(1)
            public = request(origin, watch, "state", code, **{"as": "all"})
            assert public["game"]["players"][seat]["kingdom"]["head"] is None
            assert not errors, errors
        finally:
            request(origin, clients[0], "close", code)
            browser.close()
    print("PASS four lobby modes and their real deck labels, military eight-seat lobby, four clients, private two-step draft and first reveal")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    main(parser.parse_args().origin.rstrip("/"))
