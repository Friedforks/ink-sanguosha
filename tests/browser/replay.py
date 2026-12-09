"""Exercise replay recording, download and local-only playback on a real server.

Usage: python tests/browser/replay.py [http://127.0.0.1:5198]
Creates a fresh five-human room, closes it in finally, and deletes temporary downloads.
"""
import argparse
import json
import runpy
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright


helpers = runpy.run_path(str(Path(__file__).with_name("live-table.py")))
table, current, act = (helpers[k] for k in ("table_request", "current_decision", "act"))
names = ("青松", "秋水", "北雁", "南星", "归舟")
message = "观战记录，刚才这张牌已经打出。"


def make_play(url, clients, spectator, code):
    for _ in clients:
        who, _, decision = current(url, code, clients, spectator)
        act(url, code, clients[who], decision, decision["options"][0])
    actor, decision, option, card = helpers["find_hand_play"](url, code, clients, spectator)
    page = clients[actor].new_page()
    page.goto(url + "/?room=" + code)
    item = page.locator(f'.personal-hand [data-hand-card="{card["id"]}"]')
    item.locator(".card-inspect").click()
    with page.expect_response(lambda r: r.url.endswith("/api/table") and
                              (r.request.post_data_json or {}).get("op") == "act") as submitted:
        page.get_by_role("dialog").locator(".card-choices button").filter(has_text=option["label"]).first.click()
    assert submitted.value.ok
    page.close()
    for _ in range(24):
        visible = table(url, spectator, "state", code)["game"]
        if visible["lastCard"] and visible["lastCard"]["id"] == card["id"]:
            return card
        who, _, decision = current(url, code, clients, spectator)
        options = decision["options"]
        follow = next((o for o in options if o["id"] == "confirm"), None)
        if not follow:
            follow = next((o for o in options if o["id"].startswith("seat:")), None)
        if not follow:
            follow = next((o for o in options if o["id"] == "pass"), options[0])
        act(url, code, clients[who], decision, follow)
    raise AssertionError("Selected card was never used.")


def send_chat(page):
    page.get_by_role("button", name="房间聊天", exact=True).click()
    chat = page.get_by_role("region", name="房间聊天记录")
    chat.get_by_role("textbox", name="聊天内容").fill(message)
    with page.expect_response(lambda r: r.url.endswith("/api/table") and
                              (r.request.post_data_json or {}).get("op") == "chat") as sent:
        chat.get_by_role("button", name="发送", exact=True).click()
    assert sent.value.ok
    expect(chat).to_contain_text(message)
    page.get_by_role("button", name="收起聊天").click()


def save_room_replay(page, path):
    page.get_by_role("button", name="观看与保存回放").click()
    sheet = page.get_by_role("dialog", name="对局回放")
    read = sheet.get_by_role("button", name="读取房间回放")
    try:
        read.click(timeout=10000)
    except Exception:
        print("Visible dialogs:",page.locator('[role="dialog"]').all_text_contents(), flush=True)
        print("Visible alerts:",page.get_by_role("alert").all_text_contents(), flush=True)
        raise
    save = sheet.get_by_role("button", name="保存回放文件")
    expect(save).to_be_visible(timeout=30000)
    expect(sheet.get_by_text("公开视角", exact=False)).to_be_visible()
    with page.expect_download() as download:
        save.click()
    assert download.value.suggested_filename.endswith("-公开.sgsreplay.json")
    download.value.save_as(path)
    return json.loads(path.read_text(encoding="utf-8"))


def verify_public(data, code, card):
    assert data["format"] == "ink-sanguosha-replay" and data["version"] == 1
    assert data["meta"]["code"] == code and data["meta"]["scope"] == "public"
    assert data["meta"]["origin"] == "start" and not data["meta"]["complete"]
    frames = data["frames"]
    assert len(frames) >= 8 and frames[0]["phase"] == "选将"
    assert [f["rev"] for f in frames] == sorted({f["rev"] for f in frames})
    assert any(f.get("last") and f["last"]["id"] == card["id"] for f in frames)
    assert any(l["kind"] == "chat" and message in l["text"] for f in frames for l in f["lines"])
    for frame in frames:
        assert all(key not in frame for key in ("choice", "zones")), frame["rev"]
        assert len(frame["players"]) == 5
        assert all("hand" not in p and p.get("role") in (None, "主公") for p in frame["players"])
        assert all(l["kind"] not in ("decision", "hand", "look") for l in frame["lines"])
    return len(frames)


def offline_player(ctx, url, path, data, width):
    assert not ctx.cookies()
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(12000)
    page.goto(url)
    page.get_by_role("button", name="对局回放", exact=True).click()
    sheet = page.get_by_role("dialog", name="对局回放")
    load = sheet.get_by_role("button", name="导入回放文件")
    expect(load).to_be_visible()
    expect(sheet.get_by_role("button", name="读取房间回放")).to_have_count(0)
    requests = []
    page.on("request", lambda r: requests.append(r.method + " " + r.url) if r.resource_type in ("fetch","xhr") else None)
    ctx.set_offline(True)
    with page.expect_file_chooser() as chooser:
        load.click()
    chooser.value.set_files(path)
    slider = sheet.get_by_role("slider", name="回放进度")
    expect(slider).to_have_value("0")
    frames = data["frames"]
    maximum = len(frames) - 1
    expect(slider).to_have_attribute("max", str(maximum))
    slider.scroll_into_view_if_needed()
    rect = slider.bounding_box()
    assert rect and 0 <= rect["x"] < width and rect["x"]+rect["width"] <= width+1
    y = rect["y"] + rect["height"]/2
    first, last = rect["x"]+8, rect["x"]+rect["width"]*.57
    if width < 500:
        touch = ctx.new_cdp_session(page)
        touch.send("Input.dispatchTouchEvent", {"type":"touchStart", "touchPoints":[{"x":first,"y":y}]})
        for at in range(1,11):
            touch.send("Input.dispatchTouchEvent", {"type":"touchMove", "touchPoints":[{"x":first+(last-first)*at/10,"y":y}]})
        touch.send("Input.dispatchTouchEvent", {"type":"touchEnd", "touchPoints":[]})
        touch.detach()
    else:
        page.mouse.move(first,y)
        page.mouse.down()
        page.mouse.move(last,y,steps=10)
        page.mouse.up()
    index = int(slider.input_value())
    assert 0 < index < maximum
    expect(sheet.locator(".rp-caption")).to_contain_text(f"{index+1} / {len(frames)} 步")
    expect(sheet.locator(".rp-caption")).to_contain_text(frames[index]["phase"])
    slider.press("Home")
    sheet.get_by_label("播放速度").select_option("2")
    sheet.get_by_role("button", name="播放", exact=True).click()
    expect(slider).not_to_have_value("0",timeout=5000)
    sheet.get_by_role("button", name="暂停", exact=True).click()
    stopped = slider.input_value()
    page.wait_for_timeout(1250)
    expect(slider).to_have_value(stopped)
    slider.press("End")
    expect(slider).to_have_value(str(maximum))
    ends = frames[-1]
    expect(sheet.locator(".rp-stage h3")).to_have_text(ends["winner"] or ends["last"]["name"])
    expect(sheet.get_by_role("region",name="此刻牌桌").get_by_role("button")).to_have_count(5)
    target = ends["players"][2]
    sheet.locator(".rp-seats button").nth(2).click()
    expect(sheet.locator(".rp-panel").first).to_contain_text(target["name"])
    expect(sheet.locator(".rp-panel").first).to_contain_text(str(target["handCount"])+" 张 · 牌面未公开")
    sheet.get_by_role("checkbox", name="包含此前步骤").check()
    expect(sheet.locator(".rp-journal")).to_contain_text(message)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    for payload, error in [(b"not json","文件不是有效的回放 JSON"),(b'{"version":99}',"无法识别回放")]:
        with page.expect_file_chooser() as chooser:
            load.click()
        chooser.value.set_files({"name":"bad.json","mimeType":"application/json","buffer":payload})
        expect(sheet.get_by_role("alert")).to_contain_text(error)
        expect(slider).to_have_value(str(maximum))
    # An excerpt from the same match retains the last revision and scope but has fewer frames.
    excerpt = {**data, "frames":[frames[0], frames[-1]]}
    with page.expect_file_chooser() as chooser:
        load.click()
    chooser.value.set_files({"name":"excerpt.json", "mimeType":"application/json",
                             "buffer":json.dumps(excerpt,ensure_ascii=False).encode("utf-8")})
    expect(slider).to_have_attribute("max","1")
    expect(slider).to_have_value("0")
    expect(sheet.locator(".rp-caption")).to_contain_text("1 / 2 步")
    assert not requests, requests
    assert not errors, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:5198")
    url = parser.parse_args().url.rstrip("/")
    with sync_playwright() as driver, TemporaryDirectory() as tmp:
        browser = driver.chromium.launch(headless=True,executable_path=helpers["browser_path"]())
        clients = [browser.new_context(viewport={"width":1440,"height":900}) for _ in names]
        spectator = browser.new_context(viewport={"width":390,"height":844},has_touch=True,is_mobile=True)
        code = ""
        try:
            code = table(url,clients[0],"create",size=5,name=names[0])["code"]
            for i, client in enumerate(clients):
                if i:
                    table(url,client,"join",code,name=names[i])
                table(url,client,"seat",code,kind="human",index=i)
            table(url,spectator,"join",code,name="远观")
            table(url,clients[0],"start",code)
            card = make_play(url,clients,spectator,code)
            desktop = clients[0].new_page()
            desktop.on("pageerror", lambda error: print("Browser error:", error, flush=True))
            desktop.goto(url + "/?room=" + code)
            send_chat(desktop)
            mobile = spectator.new_page()
            mobile.goto(url + "/?room=" + code)
            exports = []
            for page, width in [(desktop,1440),(mobile,390)]:
                path = Path(tmp) / ("replay-" + str(width) + ".json")
                data = save_room_replay(page,path)
                count = verify_public(data,code,card)
                fresh = browser.new_context(viewport={"width":width,"height":844},has_touch=width==390,is_mobile=width==390)
                try:
                    offline_player(fresh,url,path,data,width)
                finally:
                    fresh.close()
                exports.append(data)
                print(f"{width}px passed: {count} frames, {path.stat().st_size} bytes.",flush=True)
            # A timer may advance while checking a slow device. Compare the common historical prefix.
            prefix = min(len(d["frames"]) for d in exports)
            assert exports[0]["frames"][:prefix] == exports[1]["frames"][:prefix]
        finally:
            try:
                if code:
                    table(url,clients[0],"close",code)
                    print("Closed test room "+code+".",flush=True)
            finally:
                browser.close()


if __name__ == "__main__":
    main()
