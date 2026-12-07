"""Check room chat across real engine battle and report views on a local site preview."""
import argparse
import copy
import json
import os
from pathlib import Path
import subprocess
import time
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def fixture(script, stdin=None):
    root = Path(__file__).resolve().parents[2]
    result = subprocess.run(["node", "--import", "tsx", "tests/browser/" + script],
                            cwd=root, input=stdin, capture_output=True, text=True,
                            encoding="utf-8", check=True)
    data = json.loads(result.stdout)
    return data.get("room", data)


def check(browser, url, live, ended, width, captures):
    context = browser.new_context(viewport={"width": width, "height": 800}, has_touch=width < 500)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    room = copy.deepcopy(live)
    room["seats"][1].update(name="青竹", kind="model")
    room["chatMembers"] = [{"seat": 0, "name": "甲"}, {"seat": None, "name": "山客"}]
    room["phase"], room["game"], room["decision"] = "lobby", None, None
    room["chat"] = []
    sent, acts = [], []
    retry_once = False

    def append(text, name="青竹", seat=1, kind="model", mentions=None, names=None):
        rows = room["chat"]
        seq = (rows[-1]["seq"] if rows else 0) + 1
        rows.append(dict(seq=seq, name=name, seat=seat, kind=kind, text=text,
                         mentions=mentions or [], mentionNames=names or [], at=round(time.time() * 1000)))
        room["chat"] = rows[-100:]

    def api(route):
        nonlocal retry_once
        body = route.request.post_data_json
        if body["op"] == "chat":
            sent.append(body)
            if retry_once:
                retry_once = False
                return route.fulfill(status=429, json={"error": "发送太快，请稍后重试"})
            append(body["text"], room["me"], None if room["pureAI"] else 0,
                   "spectator" if room["pureAI"] else "human")
        if body["op"] == "act":
            acts.append(body)
        route.fulfill(json={"room": room})

    page.route("**/api/table", api)
    page.goto(url.rstrip("/") + "/?room=TARGET")
    button = page.get_by_role("button", name="房间聊天", exact=True)
    panel = page.get_by_role("region", name="房间聊天记录")
    draft = page.get_by_role("textbox", name="聊天内容")
    send = panel.get_by_role("button", name="发送", exact=True)
    close = page.get_by_role("button", name="收起聊天")

    def opened():
        if button.get_attribute("aria-expanded") != "true":
            button.click()
        expect(draft).to_be_visible()

    def delivered(text):
        with page.expect_response(lambda r: r.url.endswith("/api/table")
                                  and r.request.post_data_json["op"] == "chat"):
            send.click()
        expect(panel.locator(".table-chat-message p").filter(has_text=text).last).to_be_visible()
        assert sent[-1]["text"] == text and sent[-1]["clientId"]

    opened()
    expect(panel).to_contain_text("还没有消息")
    panel.get_by_role("button", name="提及房间成员").click()
    panel.get_by_role("option").filter(has_text="山客").click()
    expect(draft).to_have_value("@山客 ")
    draft.fill("@山客 准备开局")
    delivered("@山客 准备开局")
    close.click()
    append("@甲 看这里", mentions=[0], names=["甲"])
    expect(button.locator(".tagged")).to_be_visible(timeout=7000)
    opened()
    expect(panel.locator("mark")).to_have_text("@甲")
    expect(button.locator("b")).to_have_count(0)
    panel.get_by_role("button", name="提及 青竹", exact=True).click()
    expect(draft).to_have_value("@青竹 ")
    draft.fill("@2")
    draft.press("Enter")
    expect(draft).to_have_value("@2号 ")
    draft.fill("留着这份草稿")
    close.click()
    page.reload()
    opened()
    expect(draft).to_have_value("留着这份草稿")
    retry_once = True
    send.click()
    expect(panel.get_by_role("alert")).to_contain_text("发送太快")
    expect(draft).to_have_value("留着这份草稿")
    delivered("留着这份草稿")
    assert sent[-1]["clientId"] == sent[-2]["clientId"]
    draft.fill("🀄" * 160)
    expect(send).to_be_enabled()
    draft.fill("🀄" * 161)
    expect(send).to_be_disabled()
    draft.fill("")
    for i in range(45):
        append(f"讨论第{i+1}步 " + ("军" * (140 if i == 44 else 5)))
    expect(panel.get_by_text("讨论第45步", exact=False).last).to_be_visible(timeout=7000)
    feed = panel.get_by_role("log")
    assert feed.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    feed.evaluate("e=>{e.scrollTop=0; e.dispatchEvent(new Event('scroll'))}")
    expect(panel.get_by_role("button", name="回到最新")).to_be_visible()
    append("新计划")
    panel.get_by_role("button", name="1 条新消息").click(timeout=7000)
    assert feed.evaluate("e=>e.scrollHeight-e.scrollTop-e.clientHeight<30")
    if captures:
        captures.mkdir(exist_ok=True, parents=True)
        panel.screenshot(path=str(captures / f"chat-{width}.png"))
    close.click()

    room.update(phase="playing", game=copy.deepcopy(live["game"]), decision=copy.deepcopy(live["decision"]))
    expect(page.locator(".round-seat")).to_have_count(8, timeout=7000)
    opened()
    draft.fill("出牌前先讨论")
    delivered("出牌前先讨论")
    close.click()
    assert not acts
    with page.expect_response(lambda r:r.url.endswith('/api/table') and r.request.post_data_json.get('op')=='act'):
        page.locator(".personal-hand .hand-card.legal .printed-card").first.click()
    assert len(acts) == 1
    room.update(pureAI=True, host=False, me="山客", decision=None)
    for s in room["seats"]:
        s["mine"], s["kind"] = False, "model"
    page.reload()
    opened()
    draft.fill("旁观者也能说话")
    delivered("旁观者也能说话")
    expect(panel.locator(".table-chat-message").last).to_contain_text("旁观")
    close.click()

    room.update(phase="ended", game=ended["game"], pendingSeat=None)
    expect(page.get_by_role("heading", name="反贼获胜")).to_be_visible(timeout=7000)
    opened()
    draft.fill("再会")
    delivered("再会")
    expect(panel).to_contain_text("新计划")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    box = panel.bounding_box()
    assert box and box["x"] >= 0 and box["x"]+box["width"] <= width+1
    assert not errors, errors
    print(f"{width}px passed room, game, report, spectator, keyboard and mentions, retry, unread, Unicode and play selection.")
    context.close()


def live_chat(browser, url):
    """Use isolated browser identities and real room storage without intercepting requests."""
    host = browser.new_context()
    guest = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
    endpoint = url.rstrip("/") + "/api/table"

    def post(ctx, data):
        response = ctx.request.post(endpoint, data=data)
        assert response.ok, (response.status, response.text()[:250])
        assert "application/json" in response.headers.get("content-type", ""), (response.url, response.status)
        return response.json()["room"]

    code = None
    try:
        created = post(host, {"op": "create", "name": "朝云", "size": 5})
        code = created["code"]
        seated = post(host, {"op": "seat", "code": code, "index": 0, "kind": "human"})
        assert seated["seats"][0]["mine"] and seated["seats"][0]["kind"] == "human"
        joined = post(guest, {"op": "join", "code": code, "name": "山客"})
        assert not any(s["mine"] for s in joined["seats"])
        pages = [ctx.new_page() for ctx in (host, guest)]
        for page in pages:
            page.goto(url.rstrip("/") + "/?room=" + code)
            page.get_by_role("button", name="房间聊天", exact=True).click()
        author, observer = pages
        observer.get_by_role("button", name="收起聊天").click()
        author.get_by_role("button", name="提及房间成员").click()
        author.get_by_role("option").filter(has_text="山客").click()
        author.get_by_role("textbox", name="聊天内容").press("End")
        author.keyboard.insert_text("你看得到吗？")
        author.get_by_role("button", name="发送", exact=True).click()
        guest_chat = observer.get_by_role("button", name="房间聊天", exact=True)
        expect(guest_chat.locator(".tagged")).to_be_visible(timeout=20000)
        guest_chat.click()
        message = observer.locator(".table-chat-message").filter(has_text="你看得到吗？")
        expect(message).to_be_visible(timeout=20000)
        expect(message.locator("mark")).to_have_text("@山客")
        observer.get_by_role("textbox", name="聊天内容").fill("@1号 看到了")
        observer.get_by_role("button", name="发送", exact=True).click()
        reply = author.locator(".table-chat-message").filter(has_text="看到了")
        expect(reply).to_be_visible(timeout=20000)
        expect(reply.locator("mark")).to_have_text("@1号")
        assert "旁观" in reply.inner_text()
        observer.reload()
        observer.get_by_role("button", name="房间聊天", exact=True).click()
        expect(observer.locator(".table-chat-message")).to_have_count(2)
        state = post(host, {"op":"state", "code":code})
        assert state["chatReplyPending"] is False and not state["chatReplies"]
        expect(observer.locator(".table-chat-replies")).to_have_count(0)
        print(f"Two browser sessions verified both mentions, unread feedback, saved history and idle model status at {urlparse(url).hostname}.")
    finally:
        if code:
            post(host, {"op": "close", "code": code})
        guest.close()
        host.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("--captures", type=Path)
    parser.add_argument("--live", action="store_true", help="Also create a temporary real room in the local database")
    parser.add_argument("--live-only", action="store_true", help="Only test a real temporary room, locally or on a supplied HTTPS ChatGPT Site")
    args = parser.parse_args()
    parsed = urlparse(args.url)
    local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    assert local or (args.live_only and parsed.scheme=="https" and (parsed.hostname or "").endswith(".chatgpt.site"))
    edge = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe"
    executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=executable)
        if not args.live_only:
            live = fixture("target-room.ts", '{"op":"state"}\n')
            ended = fixture("report-fixture.ts")
            for width in (1360, 320):
                check(browser, args.url, live, ended, width, args.captures)
        if args.live or args.live_only:
            live_chat(browser, args.url)
        browser.close()


if __name__ == "__main__":
    main()
