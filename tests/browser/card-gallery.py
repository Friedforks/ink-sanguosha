"""Check every gallery illustration and its matching rule dialog.

Usage: python tests/browser/card-gallery.py [http://127.0.0.1:5181]
Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to select a Chromium executable.
"""
import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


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


def check_gallery(page, url):
    errors, remote_art = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: remote_art.append(req.url) if any(
        key in req.url for key in ("/assets/cards/", "/assets/heroes/", "/assets/portraits.webp", "/assets/landscape.webp")
    ) else None)
    page.goto(url, wait_until="networkidle")
    page.get_by_role("button", name="规则手册", exact=True).click()
    page.get_by_role("button", name="卡牌", exact=True).click()
    cards = page.locator(".gallery-card")
    expect(cards).to_have_count(32)
    names = cards.locator(".gallery-caption strong").all_text_contents()
    assert len(set(names)) == len(names)
    seen = set()
    dialog = page.get_by_role("dialog")
    for name in names:
        button = page.get_by_role("button", name=f"查看{name}的牌面与效果", exact=True)
        image = button.locator("img")
        image.scroll_into_view_if_needed()
        image.evaluate("img => img.decode()")
        source = image.evaluate("img => img.currentSrc")
        assert source.startswith("data:image/svg+xml,") and source not in seen, name
        seen.add(source)
        expect(image).to_have_attribute("data-paper-card", name)
        button.click()
        expect(dialog.locator("h2")).to_have_text(name)
        expect(dialog.get_by_role("heading", name="牌的效果")).to_be_visible()
        expect(dialog.locator(".painted-card-art")).to_have_attribute("src", source)
        dialog.get_by_role("button", name="关闭", exact=True).click()

    page.set_viewport_size({"width": 390, "height": 844})
    cards.first.scroll_into_view_if_needed()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    cards.first.click()
    expect(dialog.locator("h2")).to_have_text(names[0])
    assert not errors, errors
    assert not remote_art, remote_art


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5181")
    args = parser.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(headless=True, executable_path=browser_path())
        try:
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            check_gallery(page, args.url.rstrip("/"))
        finally:
            browser.close()
    print("Verified 32 self-contained paper faces, rule dialogs and mobile layout.")


if __name__ == "__main__":
    main()
