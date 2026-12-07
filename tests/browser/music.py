"""Check real Web Audio playback in a local game preview: python tests/browser/music.py URL"""
import argparse
from io import BytesIO
import json
import math
import os
from pathlib import Path
import struct
import subprocess
from urllib.parse import urlparse
import wave

from playwright.sync_api import expect, sync_playwright


def sample(name, seconds, pitch):
    data = BytesIO()
    with wave.open(data, "wb") as file:
        file.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        file.writeframes(b"".join(struct.pack("<h", int(6000 * math.sin(2 * math.pi * pitch * i / 16000)))
                                  for i in range(round(seconds * 16000))))
    return {"name": name, "mimeType": "audio/wav", "buffer": data.getvalue()}


MONITOR = """
window.played = []
window.outputAnalysers = []
const startSource = AudioBufferSourceNode.prototype.start
AudioBufferSourceNode.prototype.start = function(...a) {
  window.played.push({ source:this, start:a[0], offset:a[1], duration:this.buffer.duration, end:this.loopEnd })
  return startSource.apply(this, a)
}
const stopSource = AudioBufferSourceNode.prototype.stop
AudioBufferSourceNode.prototype.stop = function(...a) {
  const play = window.played.find(e => e.source === this)
  if (play) play.stop = a[0]
  return stopSource.apply(this, a)
}
const connectNode = AudioNode.prototype.connect
AudioNode.prototype.connect = function(...a) {
  if (a[0] === this.context.destination && this instanceof GainNode) {
    window.musicAnalyser = this.context.createAnalyser()
    window.outputAnalysers.push(window.musicAnalyser)
    connectNode.call(window.musicAnalyser, a[0])
    a[0] = window.musicAnalyser
  }
  return connectNode.apply(this, a)
}
window.audible = () => {
  return window.outputAnalysers.some(analyser => {
    const data = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(data)
    return data.some(x => Math.abs(x) > .0005)
  })
}
"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    args = parser.parse_args()
    assert urlparse(args.url).hostname in {"localhost", "127.0.0.1", "::1"}
    project = Path(__file__).resolve().parents[2]
    deal = subprocess.run(["node", "--import", "tsx", "tests/browser/target-room.ts"],
                          cwd=project, input='{"op":"state"}\n', capture_output=True,
                          text=True, encoding="utf-8", check=True)
    room = json.loads(deal.stdout)
    assert "room" in room, room
    with sync_playwright() as pw:
        edge = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe"
        executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE") or (str(edge) if edge.is_file() else None)
        browser = pw.chromium.launch(headless=True, executable_path=executable,
                                     args=["--autoplay-policy=user-gesture-required"])
        context = browser.new_context()
        context.add_init_script(MONITOR)
        page = context.new_page()
        errors, requests, hosted_audio = [], [], []
        page.on("request", lambda req: hosted_audio.append(req.url) if "/audio/" in req.url else None)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda req: requests.append((req.url, req.post_data))
                if req.method != "GET" else None)
        page.route("**/api/table", lambda route: route.fulfill(json=room))
        page.goto(args.url.rstrip("/") + "/?room=TARGET")
        music = page.locator(".ink-music")
        trigger = page.get_by_role("button", name="背景音乐设置")
        enable = page.get_by_role("button", name="播放背景音乐")
        volume = page.get_by_role("slider", name="背景音乐音量")
        def scene(which):
            expect(music).to_have_attribute("data-scene", which)
        def playing(duration):
            expect(music).to_have_attribute("data-audio-state", "playing", timeout=15000)
            page.wait_for_function("d => Math.abs((played.at(-1)?.end || 0) - d) < .01", arg=duration)
            assert page.evaluate("played.at(-1).source.loop")
            page.wait_for_function("audible()")
        def go(label):
            page.get_by_role("button", name=label, exact=True).click()
        def panel():
            if trigger.get_attribute("aria-expanded") != "true":
                trigger.click()

        scene("battle")
        assert page.evaluate("played.length") == 0
        panel()
        expect(music).to_have_attribute("data-audio-state", "empty")
        expect(music.locator("strong")).to_have_text("可选择本地曲目")
        assert page.evaluate("played.length") == 0
        go("对战大厅")
        scene("lobby")
        expect(music).to_have_attribute("data-audio-state", "empty")
        panel()
        volume.focus()
        volume.press("Home")
        for _ in range(23):
            volume.press("ArrowRight")
        expect(music.locator("output")).to_have_text("23%")
        lobby = sample("local-lobby.wav", 1.125, 155)
        battle = sample("local-battle.wav", 1.375, 233)
        page.get_by_label("选择本地大厅曲目").set_input_files(lobby)
        playing(1.125)
        expect(page.get_by_label("选择本地对局曲目")).to_be_enabled()
        page.get_by_label("选择本地对局曲目").set_input_files(battle)
        expect(page.get_by_role("button", name="移除本地对局曲目")).to_be_enabled()
        go("我的牌桌")
        playing(1.375)
        crossfade = page.evaluate("played.at(-2).stop - played.at(-1).start")
        assert 1 <= crossfade < 1.4, crossfade
        panel()
        enable.click()
        expect(music).to_have_attribute("data-audio-state", "muted")
        page.reload()
        scene("battle")
        panel()
        expect(music).to_have_attribute("data-audio-state", "muted")
        expect(volume).to_have_value("23")
        expect(music.locator("strong")).to_have_text("local-battle.wav")
        assert page.evaluate("played.length") == 0
        enable.click()
        playing(1.375)
        page.get_by_role("button", name="移除本地对局曲目").click()
        expect(music).to_have_attribute("data-audio-state", "empty")
        go("对战大厅")
        playing(1.125)
        panel()
        page.get_by_label("选择本地大厅曲目").set_input_files(
            {"name": "broken.mp3", "mimeType": "audio/mpeg", "buffer": b"invalid audio"})
        expect(music.locator(".ink-music-notice")).to_contain_text("无法读取")
        playing(1.125)
        expect(music.locator("strong")).to_have_text("local-lobby.wav")
        page.keyboard.press("Escape")
        expect(trigger).to_be_focused()
        page.evaluate("""() => new Promise((resolve, reject) => {
            const req = indexedDB.open('ink-local-score-v1', 1)
            req.onsuccess = () => {
              const db = req.result, tx = db.transaction('tracks', 'readwrite')
              tx.objectStore('tracks').put({scene:'battle', name:'broken.wav', file:new Blob(['invalid'])})
              tx.oncomplete = () => { db.close(); resolve() }
              tx.onerror = () => reject(tx.error)
            }
        })""")
        page.reload()
        scene("battle")
        panel()
        expect(music).to_have_attribute("data-audio-state", "empty")
        expect(music.locator(".ink-music-notice")).to_contain_text("重新选择")
        expect(music.locator("strong")).to_have_text("可选择本地曲目")
        enable.click()
        go("动作音效")
        fx = page.get_by_role("button", name="播放动作音效")
        preview = page.get_by_role("button", name="试听", exact=True)
        preview.click()
        page.wait_for_function("played.some(e=>!e.source.loop && e.duration>0 && e.duration<0.5)")
        page.wait_for_function("audible()")
        expect(music).to_have_attribute("data-audio-state", "muted")
        page.get_by_role("combobox").select_option("skill:铁骑")
        page.get_by_label("选择本地动作音效").set_input_files(sample("local-skill.wav", .625, 327))
        expect(music.get_by_text("local-skill.wav")).to_be_visible()
        seq = room["room"]["game"]["events"][-1]["seq"] if room["room"]["game"].get("events") else 0
        room["room"]["game"].setdefault("events", []).append({"seq":seq+1,"type":"skill","label":"铁骑","from":0})
        page.wait_for_function("played.some(e=>!e.source.loop && Math.abs(e.duration-.625)<.005)", timeout=15000)
        fx.click()
        expect(preview).to_be_disabled()
        page.reload()
        scene("battle")
        panel()
        go("动作音效")
        expect(fx).to_have_attribute("aria-pressed","false")
        page.get_by_role("combobox").select_option("skill:铁骑")
        expect(music.get_by_text("local-skill.wav")).to_be_visible()
        expect(music.get_by_role("button",name="恢复",exact=True)).to_be_enabled()
        music.get_by_role("button",name="恢复",exact=True).click()
        go("手杀原声")
        assert page.locator(".ink-music iframe").count()==0
        go("打开音乐会播放器")
        expect(music.locator("iframe")).to_have_attribute("src","https://www.youtube-nocookie.com/embed/HhHaQhfaAe0")
        expect(music.get_by_role("link",name="在发行平台收听")).to_be_visible()
        go("背景音乐")
        assert music.locator("iframe").count()==0
        page.set_viewport_size({"width": 320, "height": 680})
        panel()
        box = page.get_by_role("region", name="背景音乐").bounding_box()
        assert box and box["x"] >= 0 and box["x"] + box["width"] <= 320
        assert not errors, errors
        assert not hosted_audio, hosted_audio
        assert all("local-lobby.wav" not in (body or "") and "local-battle.wav" not in (body or "")
                   and "broken.mp3" not in (body or "") for _, body in requests)
        print("Gesture gating, audible decoded loops, crossfade, local file persistence, volume and mute,"
              " missing or invalid tracks, generated cues without bundled audio, keyboard dismissal and 320px layout passed.")
        browser.close()


if __name__ == "__main__":
    main()
