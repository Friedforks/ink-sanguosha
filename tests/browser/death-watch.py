"""Verify post-death hand sharing in a disposable five-human room on a running server."""
import re
import runpy
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

live = runpy.run_path(str(Path(__file__).with_name("live-table.py")))


def check(url, browser):
    clients = [browser.new_context(viewport={"width": 1440, "height": 900}) for _ in range(5)]
    observer = browser.new_context()
    host = clients[0]
    code = ""

    def api(client, op="state", **fields):
        return live["table_request"](url, client, op, code, **fields)

    try:
        code = api(host, "create", name="观战验证0", size=5, draftMode="free")["code"]
        for seat, ctx in enumerate(clients):
            if seat:
                api(ctx, "join", name=f"观战验证{seat}")
            api(ctx, "seat", index=seat, kind="human")
        api(observer, "join", name="看客")
        api(host, "start")
        order = []
        for hero in ("刘备", "黄盖", "张飞", "马超", "吕布"):
            seat, _, d = live["current_decision"](url, code, clients, observer)
            order.append(seat)
            api(clients[seat], "act", decisionId=d["id"], optionId="hero:" + hero)
        fallen, target = order[1], order[2]
        # 黄盖 is not the lord. Use 苦肉 until he dies, and decline rescue.
        for _ in range(65):
            if not api(observer)["game"]["players"][fallen]["alive"]:
                break
            seat, _, d = live["current_decision"](url, code, clients, observer)
            choices = [o["id"] for o in d["options"]]
            priority = (["skill:苦肉"] if seat == fallen else []) + ["pass", "end", "done", "confirm", "cancel"]
            choice = next((c for c in priority if c in choices), choices[0])
            api(clients[seat], "act", decisionId=d["id"], optionId=choice)
        else:
            raise AssertionError("黄盖 did not die before the setup limit")

        before = api(clients[fallen])
        assert before["phase"] == "playing"
        assert "hand" not in before["game"]["players"][target]
        requester, approver = (clients[i].new_page() for i in (fallen, target))
        requester.set_viewport_size({"width": 390, "height": 844})
        for page in (requester, approver):
            page.goto(f"{url}/?room={code}")

        def request():
            requester.get_by_role("button", name="申请观战", exact=True).click()
            picker = requester.get_by_role("dialog", name="选择观战席位")
            picker.get_by_role("button", name=re.compile(rf"申请观战\s*{target + 1}号席")).click()
            expect(requester.get_by_role("button", name="取消申请")).to_be_visible()
            approver.get_by_role("button", name="观战申请", exact=True).click()
            return approver.get_by_role("dialog", name="观战授权")

        request().get_by_role("button", name="拒绝", exact=True).click()
        expect(requester.get_by_role("button", name="申请观战", exact=True)).to_be_visible()
        assert "hand" not in api(clients[fallen])["game"]["players"][target]
        if approver.get_by_role("dialog", name="观战授权").is_visible():
            approver.keyboard.press("Escape")
        request().get_by_role("button", name="同意", exact=True).click()
        hand = requester.get_by_role("region", name="观战手牌")
        expect(hand).to_be_visible()
        requester.reload()
        expect(hand).to_be_visible()
        shared = api(clients[fallen])["game"]["players"]
        assert shared[target]["hand"] == api(clients[target])["game"]["players"][target]["hand"]
        assert "role" not in shared[target] and "hand" not in api(observer)["game"]["players"][target]
        assert all("hand" not in p for p in shared if p["seat"] not in (fallen, target))
        assert shared[target]["hand"], "expected a card for the read-only detail check"
        shared_card = shared[target]["hand"][0]
        hand.get_by_role("button", name=re.compile(re.escape(shared_card["name"]))).first.click()
        expect(requester.get_by_role("dialog")).to_be_visible()
        requester.keyboard.press("Escape")
        requester.get_by_role("button", name="退出观战", exact=True).click()
        expect(hand).not_to_be_visible()
        assert "hand" not in api(clients[fallen])["game"]["players"][target]
        request().get_by_role("button", name="同意", exact=True).click()
        expect(hand).to_be_visible()
        hand.get_by_role("button").first.click()
        expect(requester.get_by_role("dialog")).to_be_visible()
        if not approver.get_by_role("dialog", name="观战授权").is_visible():
            approver.get_by_role("button", name="管理观战", exact=True).click()
        approver.get_by_role("dialog", name="观战授权").get_by_role("button", name="撤回授权").click()
        expect(hand).not_to_be_visible()
        expect(requester.get_by_role("dialog")).not_to_be_visible()
        assert "hand" not in api(clients[fallen])["game"]["players"][target]
        print("Passed real death, refusal, approval, reconnect, card inspection, exit and revocation.", flush=True)
    finally:
        if code:
            api(host, "close")
        for ctx in [*clients, observer]:
            ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch(headless=True, executable_path=live["browser_path"]()) as b:
            check(sys.argv[1].rstrip("/"), b)
