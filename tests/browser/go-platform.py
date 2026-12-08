"""Exercise two real browser identities on an isolated Go server with INK_MAIL_DIR."""
import argparse
import re
import uuid
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


def check(base, mailbox, browser):
    tag = uuid.uuid4().hex[:7]
    people = []
    for i in range(2):
        ctx = browser.new_context()
        page = ctx.new_page()
        who, email = f"试牌{i}{tag}", f"p{i}-{tag}@example.org"
        page.goto(base + "/?platform=1")
        page.get_by_role("button", name="账号", exact=True).click()
        page.get_by_role("button", name="注册", exact=True).first.click()
        page.get_by_label("邮箱", exact=True).fill(email)
        page.get_by_label("昵称", exact=True).fill(who)
        page.get_by_label("密码", exact=True).fill("WindKingdom82!")
        page.get_by_role("button", name="发送验证码").click()
        expect(page.get_by_role("status")).to_contain_text("已发送")
        code = None
        for path in mailbox.glob("*.eml"):
            contents = path.read_text(encoding="utf8")
            if "To: " + email + "\n" in contents:
                code = re.search(r"验证码 (\d{6})", contents).group(1)
                break
        assert code, "test mailbox did not receive a verification message"
        page.get_by_label("邮箱验证码").fill(code)
        page.locator("form").get_by_role("button", name="注册", exact=True).click()
        expect(page.get_by_role("heading", name=who)).to_be_visible()
        page.get_by_role("button", name="好友", exact=True).click()
        people.append((ctx, page, who))
    a, b = people[0][1], people[1][1]
    a.get_by_label("玩家昵称").fill(people[1][2])
    a.get_by_role("button", name="发送好友申请").click()
    expect(a.get_by_text("申请已发出")).to_be_visible()
    b.get_by_role("button", name="刷新好友列表").click()
    b.get_by_role("button", name="同意", exact=True).click()
    b.get_by_role("button", name="私聊", exact=True).click()
    b.get_by_label("消息", exact=True).fill("牌局见")
    b.get_by_role("button", name="发送", exact=True).click()
    a.get_by_role("button", name="刷新好友列表").click()
    a.get_by_role("button", name="私聊", exact=True).click()
    expect(a.get_by_text("牌局见", exact=False)).to_be_visible()
    a.get_by_role("button", name="战绩", exact=True).click()
    expect(a.get_by_role("heading", name="最近战绩")).to_be_visible()
    a.get_by_role("button", name="赛事", exact=True).click()
    a.get_by_role("button", name="创建赛事",exact=True).click()
    a.get_by_label("赛事名称").fill("试剑" + tag)
    a.locator("form").get_by_role("button").last.click()
    expect(a.get_by_text("试剑" + tag, exact=True)).to_be_visible()
    # Simulate waking a long-running table/tab after its scheduled refresh time.
    a.evaluate("localStorage.setItem('ink.platform.renewAt', '1')")
    with a.expect_response(lambda r: r.url.endswith("/api/auth/refresh") and r.status == 200):
        a.reload()
    assert a.request.get(base + "/api/profile").json()["profile"]["handle"] == people[0][2]
    for ctx, _, _ in people:
        ctx.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("mailbox", type=Path)
    parser.add_argument("--channel", default="msedge")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel)
        check(args.url.rstrip("/"), args.mailbox, browser)
        browser.close()
    print("PASS two registrations, friend approval, private message, career, event and session rotation")

