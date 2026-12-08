"""Check every gallery illustration and its matching rule dialog.

Usage: python tests/browser/card-gallery.py [http://127.0.0.1:5181]
Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to select a Chromium executable.
"""
import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlparse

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


def check_gallery(page, url, paintings):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url, wait_until="networkidle")
    page.get_by_role("button", name="规则手册", exact=True).click()
    page.get_by_role("button", name="卡牌", exact=True).click()
    cards = page.locator(".gallery-card")
    expect(cards).to_have_count(len(paintings))
    dialog = page.get_by_role("dialog")
    for painting in paintings:
        name = painting["name"]
        button = page.get_by_role("button", name=f"查看{name}的牌面与效果", exact=True)
        button.scroll_into_view_if_needed()
        image = button.locator("img")
        image.evaluate("img => img.decode()")
        source = image.evaluate("img => img.currentSrc")
        assert Path(urlparse(source).path).name == painting["file"] + ".webp", (name, source)
        if name in ("火杀", "雷杀"):
            dimensions = image.evaluate(r"""async img => {
                return Promise.all(img.srcset.split(",").map(async candidate => {
                    const [path, descriptor] = candidate.trim().split(/\s+/);
                    const bitmap = await createImageBitmap(await (await fetch(path)).blob());
                    const result = [descriptor, bitmap.width, bitmap.height];
                    bitmap.close();
                    return result;
                }));
            }""")
            assert dimensions == [["240w", 240, 360], ["640w", 640, 960]], (name, dimensions)

        button.click()
        expect(dialog.locator("h2")).to_have_text(name)
        expect(dialog.get_by_role("heading", name="牌的效果")).to_be_visible()
        detail = dialog.locator(".painted-card-art")
        detail.evaluate("img => img.decode()")
        assert Path(urlparse(detail.evaluate("img => img.currentSrc")).path).name == painting["file"] + ".webp"
        dialog.get_by_role("button", name="关闭", exact=True).click()

    page.set_viewport_size({"width": 390, "height": 844})
    cards.first.scroll_into_view_if_needed()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    first_name=cards.first.locator('.gallery-caption strong').inner_text()
    cards.first.click()
    expect(dialog.locator("h2")).to_have_text(first_name)
    assert not errors, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5181")
    args = parser.parse_args()
    catalog = Path(__file__).resolve().parents[2] / "art" / "card-paintings.json"
    paintings = json.loads(catalog.read_text(encoding="utf-8"))["paintings"]
    assert paintings and len({item["file"] for item in paintings}) == len(paintings)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(headless=True, executable_path=browser_path())
        try:
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            check_gallery(page, args.url.rstrip("/"), paintings)
        finally:
            browser.close()
    print(f"Verified {len(paintings)} distinct illustrations and rule dialogs, plus the mobile layout.")


if __name__ == "__main__":
    main()
