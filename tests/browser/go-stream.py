"""Verify push, HTTP fallback and automatic recovery against a running Go table."""
import argparse
from pathlib import Path
from runpy import run_path

from playwright.sync_api import expect, sync_playwright

live = run_path(str(Path(__file__).with_name("live-table.py")))
table = live["table_request"]


def check(url, browser):
    host, guest = browser.new_context(), browser.new_context()
    code = table(url, host, "create", name="房主", size=5)["code"]
    try:
        table(url, guest, "join", code, name="流更新测试")
        page = host.new_page()
        # Use real sockets; the switch emulates a browser or proxy refusing upgrades.
        page.add_init_script("""
          window.inkProbe = {blocked:false, frames:[], polls:0};
          const nativeFetch = window.fetch;
          window.fetch = function(input, init) {
            if (input === '/api/table' && JSON.parse(init.body).op === 'state') inkProbe.polls++;
            return nativeFetch.apply(this, arguments);
          };
          window.WebSocket = class extends WebSocket {
            constructor(url, protocols) {
              if (inkProbe.blocked) throw new DOMException('Upgrade blocked', 'SecurityError');
              super(url, protocols);
              inkProbe.socket = this;
              this.addEventListener('message', e => inkProbe.frames.push(JSON.parse(e.data).type));
            }
          };
        """)
        page.goto(f"{url}/?room={code}")
        page.wait_for_function("inkProbe.frames.includes('snapshot')")
        count = page.evaluate("inkProbe.polls")
        table(url, guest, "seat", code, index=1, kind="human")
        seat = page.locator(".lobby-seat h3").nth(1)
        expect(seat).to_have_text("流更新测试")
        page.wait_for_function("inkProbe.frames.includes('delta')")
        page.wait_for_timeout(2700)  # Two full HTTP poll intervals.
        assert page.evaluate("inkProbe.polls") == count

        page.evaluate("inkProbe.blocked = true; inkProbe.socket.close()")
        table(url, guest, "seat", code, index=1, kind="empty")
        expect(seat).to_have_text("空席")
        assert page.evaluate("inkProbe.polls") > count
        page.evaluate("inkProbe.blocked = false")
        page.wait_for_function("inkProbe.frames.filter(t => t === 'snapshot').length >= 2")
        table(url, guest, "seat", code, index=2, kind="human")
        expect(page.locator(".lobby-seat h3").nth(2)).to_have_text("流更新测试")
    finally:
        table(url, host, "close", code)
        host.close()
        guest.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:3180")
    with sync_playwright() as driver:
        browser = driver.chromium.launch(headless=True, executable_path=live["browser_path"]())
        try:
            check(parser.parse_args().url.rstrip("/"), browser)
        finally:
            browser.close()
    print("Authorized snapshot, delta, idle polling suppression, HTTP fallback and resubscription passed.")
