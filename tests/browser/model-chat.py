"""Verify that model chat is scheduled independently of game moves and slow responses."""
import argparse
import copy
import json
import os
from pathlib import Path
import subprocess
import time
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def message(seq, seat, name, text):
    return dict(seq=seq, seat=seat, name=name, text=text, mentions=[], mentionNames=[],
                kind="model" if seat else "human", publicSpeech=True, at=round(time.time()*1000))


def verify(browser, origin, initial, width):
    ctx = browser.new_context(viewport={"width": width, "height": 820}, has_touch=width < 500, service_workers="block")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    room = copy.deepcopy(initial)
    room["game"]["round"] = 1
    for seat in room["seats"][1:]:
        seat.update(kind="model", name="deepseek-flash")
    room.update(chat=[message(1, 3, "deepseek-flash", "你好")],
                chatReplies=[], chatReplyPending=False)
    held_chat, held_ticks, moves, clocks = [], [], [], {}
    def handle(route):
        payload = route.request.post_data_json
        op = payload["op"]
        if op == "chat":
            entry = message(2, 0, room["me"], payload["text"])
            entry.update(mentions=[6], mentionNames=["deepseek-flash"])
            ack = copy.deepcopy(room)
            ack["chat"].append(entry)
            ack.update(chatReplies=[dict(seq=2, seat=6, state="queued")], chatReplyPending=True)
            held_chat.append((route, ack))
            return
        if op == "chatTick":
            held_ticks.append((route, copy.deepcopy(room)))
            clocks.setdefault("first_tick", time.monotonic())
            return
        if op == "act":
            moves.append(payload)
            room["game"]["round"] = 1 + len(moves)
            room["decision"]["id"] += "-new"
        elif op == "create":
            room.update(code="NEWTBL", phase="lobby", game=None, decision=None, pendingSeat=None,
                        chat=[], chatReplies=[], chatReplyPending=False)
        route.fulfill(json={"room": room})
    page.route("**/api/table", handle)
    page.goto(origin.rstrip("/") + "/?room=TARGET")
    chat = page.get_by_role("button", name="房间聊天", exact=True)
    panel = page.get_by_role("region", name="房间聊天记录")
    draft = page.get_by_role("textbox", name="聊天内容")
    round_label = page.locator(".round-header b")
    expect(round_label).to_have_text("第 1 轮")
    def open_chat():
        if chat.get_attribute("aria-expanded") != "true":
            chat.click()
    def move(number):
        if chat.get_attribute("aria-expanded") == "true":
            page.get_by_role("button", name="收起聊天").click()
        page.locator(".personal-hand .hand-card.legal .printed-card").first.click()
        expect(round_label).to_have_text(f"第 {number+1} 轮")
        assert len(moves) == number
    def ticks(n):
        for _ in range(70):
            if len(held_ticks) >= n:
                return
            page.wait_for_timeout(65)
        raise AssertionError(f"expected {n} independent chat requests, got {len(held_ticks)}")
    open_chat()
    panel.get_by_role("button", name="提及 deepseek-flash").click()
    expect(draft).to_have_value("@4号 ")
    draft.fill("@deepseek")
    panel.get_by_role("option").filter(has_text="7号席").click()
    expect(draft).to_have_value("@7号 ")
    draft.press("End")
    page.keyboard.insert_text(" 你怎么看？")
    with page.expect_request(lambda r: r.url.endswith("/api/table") and r.post_data_json["op"]=="chat"):
        panel.get_by_role("button", name="发送", exact=True).click()
    move(1)  # A pending human chat POST must never lock a card.
    route, stale = held_chat.pop()
    assert not held_ticks
    room.update(chat=stale["chat"],chatReplies=stale["chatReplies"],chatReplyPending=True)
    # This acknowledgement contains an obsolete game turn.
    clocks["ack"] = time.monotonic()
    route.fulfill(json={"room": stale})
    ticks(1)
    assert 0 <= clocks["first_tick"] - clocks["ack"] < .9
    open_chat()
    status = panel.locator('[data-chat-reply-seat="6"]')
    expect(status).to_have_attribute("data-state", "queued")
    room["chatReplies"][0]["state"] = "thinking"
    expect(status).to_have_attribute("data-state", "thinking", timeout=7000)
    expect(status).to_contain_text("7号")
    assert room["pendingSeat"] != 6
    assert round_label.inner_text() == "第 2 轮"
    move(2)  # The specified bot is talking during the human's turn.
    room["paused"]="游戏暂停，聊天继续"
    room["chat"].append(message(3,0,room["me"],"@3号 你也可以说说"))
    room["chatReplies"].append(dict(seq=3,seat=2,state="queued"))
    ticks(2)  # A different bot can answer while the first call and the game are waiting.
    room["paused"]=None
    page.evaluate("""() => {
      window.roundHistory = []
      new MutationObserver(() => window.roundHistory.push(document.querySelector('.round-header b')?.textContent))
        .observe(document.querySelector('.round-header'), {subtree:true, childList:true, characterData:true})
    }""")
    room["chat"].append(message(4,6,"deepseek-flash","我会留一张牌。"))
    room["chat"].append(message(5,2,"deepseek-flash","我也赞同。"))
    room.update(chatReplies=[], chatReplyPending=False)
    route, stale = held_ticks[0]
    route.fulfill(json={"room":stale})
    other_route, stale = held_ticks[1]
    other_route.fulfill(json={"room":stale})
    open_chat()
    expect(panel.get_by_text("我会留一张牌。")).to_be_visible(timeout=6000)
    expect(status).to_have_count(0)
    expect(round_label).to_have_text("第 3 轮")
    assert all(w in {"第 3 轮", None} for w in page.evaluate("roundHistory"))
    room["chatReplies"]=[dict(seq=2,seat=6,state="failed",reason="调用额度已用完")]
    expect(status).to_contain_text("调用额度已用完", timeout=7000)
    expect(status).to_contain_text("回复失败")

    room.update(phase="lobby", game=None, decision=None, pendingSeat=None, paused=None, pureAI=True,
                chatReplies=[dict(seq=0,seat=3,state="queued")], chatReplyPending=True)
    ticks(3)
    expect(panel.locator('[data-chat-reply-seat="3"]')).to_contain_text("等待回复")
    page.get_by_role("button", name="收起聊天").click()
    page.get_by_role("button", name="离开房间", exact=True).click()
    page.get_by_role("dialog").get_by_role("button", name="离开房间", exact=True).click()
    page.get_by_role("button", name="创建房间", exact=True).click()
    modal = page.get_by_role("dialog")
    modal.get_by_label("你的昵称").fill("再来一局")
    modal.locator('button[type="submit"]').click()
    expect(chat).to_be_visible()
    open_chat()
    expect(panel).to_contain_text("房间 NEWTBL")
    old_route, _ = held_ticks[2]
    old_route.fulfill(status=503, json={"error":"旧房间连接已结束"})
    expect(panel.get_by_text("旧房间连接已结束",exact=False)).to_have_count(0)
    expect(panel.locator(".table-chat-message")).to_have_count(0)
    assert not errors, errors
    ctx.close()
    print(f"{width}px passed same-name seat mentions, actions during both pending writes, queued/thinking/failed status, "
          "new authoritative reads, fresh-room isolation, two concurrent speaking seats, a paused game and a proactive lobby reply.")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("--site-ui",action="store_true",help="Use deployed UI assets and intercept every game API request")
    args=parser.parse_args()
    parsed=urlparse(args.url)
    assert parsed.hostname in {"127.0.0.1","localhost","::1"} or (
        args.site_ui and parsed.scheme=="https" and (parsed.hostname or "").endswith(".chatgpt.site"))
    root=Path(__file__).resolve().parents[2]
    fixture=subprocess.run(["node","--import","tsx","tests/browser/target-room.ts"], cwd=root,
                        input='{"op":"state"}\n', capture_output=True, encoding="utf-8",check=True)
    room=json.loads(fixture.stdout)["room"]
    edge=Path(os.environ.get("PROGRAMFILES(X86)","")) / "Microsoft/Edge/Application/msedge.exe"
    exe=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=exe)
        for size in (1280,390):
            verify(browser,args.url,room,size)
        browser.close()


if __name__=="__main__":
    main()
