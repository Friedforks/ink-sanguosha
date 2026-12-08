"""Static illustrated portraits in the gallery, detail sheet and during a real attack."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
BROWSER = runpy.run_path(str(Path(__file__).with_name("live-table.py")))["browser_path"]


def watch_movies(page):
    requests = []
    def record(request):
        path = urlsplit(request.url).path.lower()
        if path.startswith("/assets/heroes/") and path.endswith(".mp4"):
            requests.append(path)
    page.on("request", record)
    return requests


def painted_art(portrait):
    expect(portrait).to_be_visible()
    source, width = portrait.evaluate("""async el => {
        const css = getComputedStyle(el).backgroundImage;
        const image = new Image();
        image.src = css.slice(4,-1).replace(/^"|"$/g,'');
        await image.decode();
        return [new URL(image.src).pathname, image.naturalWidth];
    }""")
    assert source.startswith("/assets/heroes/") and source.endswith(".webp"), source
    assert width >= 200, (source, width)
    return source


def check_gallery(browser, origin):
    for system, saved in [("no-preference","full"), ("reduce",None), ("no-preference","reduce"), ("reduce","full")]:
        with browser.new_context(viewport={"width":1440,"height":900}, reduced_motion=system) as context:
            if saved:
                context.add_init_script(f"localStorage.setItem('ink-motion', {json.dumps(saved)})")
            page = context.new_page()
            movies = watch_movies(page)
            page.goto(origin)
            page.get_by_role("button",name="武将图鉴",exact=True).click()
            card = page.locator(".general-card").first
            source = painted_art(card.locator(".portrait"))
            card.click()
            detail = page.get_by_role("dialog")
            assert painted_art(detail.locator(".portrait")) == source
            # A previously prioritized portrait mounted its video on the next visible frame.
            page.evaluate("new Promise(resolve => requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
            expect(detail.locator("video")).to_have_count(0)
            page.keyboard.press("Escape")
            expect(detail).to_have_count(0)
            assert not movies, movies
            print(f"Gallery and detail use static WebP: system={system}, saved={saved}.",flush=True)


def check_battle(browser, origin):
    with subprocess.Popen(["node","--import","tsx","tests/browser/target-room.ts"], cwd=ROOT,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8") as game:
        def request(**fields):
            game.stdin.write(json.dumps(fields)+"\n")
            game.stdin.flush()
            reply = json.loads(game.stdout.readline())
            assert "room" in reply, reply
            return reply["room"]
        try:
            request(op="reset", size=5, scenario="choice")
            with browser.new_context(viewport={"width":1440,"height":900}) as context:
                context.add_init_script("localStorage.setItem('ink-motion', 'full')")
                page = context.new_page()
                movies = watch_movies(page)
                page.route("**/api/table",lambda route: route.fulfill(json={"room":request(**route.request.post_data_json)}))
                page.goto(origin+"/?room=TARGET")
                actor = page.locator('.round-seat.turn[data-seat="0"] .portrait')
                victim = page.locator('.round-seat[data-seat="1"] .portrait')
                before = [painted_art(actor), painted_art(victim)]
                page.locator(".personal-hand .hand-card.legal .printed-card").filter(
                    has=page.get_by_text("杀",exact=True)).click()
                page.locator('.round-seat[data-seat="1"][data-targetable="true"]').click()
                expect(page.locator('.round-seat[data-seat="1"] [data-motion="damage"]')).to_be_visible(timeout=12000)
                assert [painted_art(actor), painted_art(victim)] == before
                expect(page.locator(".round-seat video")).to_have_count(0)
                assert not movies, movies
                print("The acting and damaged seats keep their paintings while the attack effect plays.",flush=True)
        finally:
            game.stdin.close()


if __name__ == "__main__":
    origin = sys.argv[1].rstrip("/")
    assert urlsplit(origin).hostname in {"localhost","127.0.0.1","::1"}
    with sync_playwright() as pw, pw.chromium.launch(executable_path=BROWSER()) as browser:
        check_gallery(browser, origin)
        check_battle(browser, origin)
