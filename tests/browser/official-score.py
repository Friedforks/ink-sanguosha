"""Exercise the actual publisher's embedded audio. Requires internet and a local game preview."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


MEDIA_CLOCK = """
window.scoreMedia = new Set()
const originalPlay = HTMLMediaElement.prototype.play
HTMLMediaElement.prototype.play = function(...args) {
  window.scoreMedia.add(this)
  return originalPlay.apply(this, args)
}
window.scoreClock = () => Math.max(0, ...Array.from(scoreMedia)
  .filter(m => !m.paused && !m.muted && m.volume > 0 && m.readyState >= 3).map(m => m.currentTime))
"""


def verify(browser, url, fixture, width):
    ctx = browser.new_context(viewport={"width": width, "height": 844}, has_touch=width < 500)
    ctx.add_init_script(MEDIA_CLOCK)
    page = ctx.new_page()
    page.route("**/api/table", lambda route: route.fulfill(json=fixture))
    page.goto(url + "/?room=TARGET")
    music = page.locator(".ink-music")
    trigger = page.get_by_role("button", name="背景音乐设置")
    mute = page.get_by_role("button", name="全部声音静音")

    def open_panel():
        if trigger.get_attribute("aria-expanded") != "true":
            trigger.click()

    def running(scene, track_id):
        open_panel()
        iframe = music.locator(".scene-score-player")
        expect(music).to_have_attribute("data-scene", scene)
        expect(iframe).to_have_count(1)
        expect(iframe).to_have_attribute("src", "https://music.163.com/outchain/player?type=2&id=" +
                                        track_id + "&auto=1&height=66")
        frame = iframe.element_handle().content_frame()
        frame.wait_for_selector("#play", state="attached", timeout=60000)
        if frame.locator("#play").is_visible() and not frame.evaluate("scoreClock()"):
            frame.locator("#play").click()
        frame.wait_for_function("scoreClock() > .4", timeout=45000)
        clock = frame.evaluate("scoreClock()")
        frame.wait_for_function("start => scoreClock() > start + .3", arg=clock)
        return frame

    open_panel()
    page.get_by_role("button", name="手杀原声").click()
    page.get_by_role("button", name="用作大厅和对局配乐").click()
    expect(music).to_have_attribute("data-score-source", "official")
    battle = running("battle", "33789458")
    box = music.locator(".scene-score-player").bounding_box()
    assert box and box["x"] >= 0 and box["x"] + box["width"] <= width, box
    trigger.click()
    clock = battle.evaluate("scoreClock()")
    battle.wait_for_function("start => scoreClock() > start + .35", arg=clock)

    mobile_menu = page.get_by_role("button", name="打开导航菜单")
    if mobile_menu.is_visible():
        mobile_menu.click()
    page.get_by_role("button", name="对战大厅", exact=True).click()
    lobby = running("lobby", "33789457")
    assert battle.is_detached()
    mute.click()
    expect(music.locator("iframe")).to_have_count(0)
    expect(mute).to_have_attribute("aria-pressed", "true")
    page.reload()
    open_panel()
    expect(music).to_have_attribute("data-score-source", "official")
    expect(mute).to_have_attribute("aria-pressed", "true")
    expect(music.locator("iframe")).to_have_count(0)
    assert lobby.is_detached()
    mute.click()
    running("battle", "33789458")
    page.get_by_role("button", name="本地配乐").click()
    expect(music).to_have_attribute("data-score-source", "local")
    expect(music.locator("iframe")).to_have_count(0)
    expect(music).to_have_attribute("data-audio-state", "playing", timeout=15000)
    expect(page.get_by_role("slider", name="背景音乐音量")).to_be_visible()
    page.reload()
    open_panel()
    expect(music).to_have_attribute("data-score-source", "local")
    print(f"{width}px: two distinct source tracks advanced, continued with panel closed, "
          "switched with scene, muted across reload, resumed and returned to local music.")
    ctx.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    args = parser.parse_args()
    assert urlparse(args.url).hostname in {"127.0.0.1", "localhost", "::1"}
    directory = Path(__file__).resolve().parents[2]
    deal = subprocess.run(["node", "--import", "tsx", "tests/browser/target-room.ts"],
                          cwd=directory, input='{"op":"state"}\n', capture_output=True,
                          encoding="utf-8", check=True)
    fixture = json.loads(deal.stdout)
    edge = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe"
    executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=executable,
                                     args=["--autoplay-policy=user-gesture-required"])
        for width in (1280, 320):
            verify(browser, args.url.rstrip("/"), fixture, width)
        browser.close()


if __name__ == "__main__":
    main()
