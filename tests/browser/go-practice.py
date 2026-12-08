"""Verify local practice through the built Go browser entry and real WASM inference."""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=sys.argv[2] if len(sys.argv) > 2 else None)
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(sys.argv[1].rstrip("/") + "/?practice=1")
    page.get_by_role("button", name="1　基本牌").click()
    page.locator(".practice-options button").filter(has_text="桃").first.click()
    page.get_by_role("heading", name="挑战成功").wait_for()
    page.get_by_role("button", name="返回练习场").click()
    page.get_by_label("本地对手").select_option("neural")
    page.get_by_role("button", name="开始练习").click()
    page.wait_for_function("""() => {
      const button = document.querySelector('.practice-options button');
      if (button && !document.body.innerText.includes('ONNX 本地推理')) button.click();
      if (document.body.innerText.includes('未能加载')) throw Error('WASM inference failed');
      return document.body.innerText.includes('ONNX 本地推理');
    }""", timeout=90000, polling=300)
    assert not errors, errors
    browser.close()
    print("tutorial and trained identity model passed")
