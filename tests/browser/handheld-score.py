"""Verify actual Web Audio playback from a local official 4.6.2 APK without uploading any audio."""
import argparse
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from music import MONITOR

def verify(url, apk):
    project = Path(__file__).resolve().parents[2]
    payload = subprocess.run(['node','--import','tsx','tests/browser/target-room.ts'], cwd=project, input='{"op":"state"}\n', capture_output=True, text=True, encoding='utf8', check=True)
    fixture = json.loads(payload.stdout)
    with sync_playwright() as p:
        edge=Path(os.environ.get('ProgramFiles(x86)','')) / 'Microsoft/Edge/Application/msedge.exe'
        browser=p.chromium.launch(headless=True,executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE') or (str(edge) if edge.is_file() else None))
        page=browser.new_page(viewport={'width':1150,'height':860})
        page.add_init_script(MONITOR)
        errors, uploads = [], []
        page.on('pageerror', lambda e:errors.append(str(e)))
        def inspect_post(request):
            if request.method != 'POST' or request.url.startswith(url + '/cdn-cgi/challenge-platform/'):
                return
            if not request.url.endswith('/api/table') or len(request.post_data_buffer or b'') > 4000:
                uploads.append(request.url)
        page.on('request', inspect_post)
        page.route('**/api/table', lambda r:r.fulfill(json=fixture))
        page.goto(url+'/?room=TARGET')
        pane=page.locator('.ink-music')
        trigger=page.get_by_role('button',name='背景音乐设置')
        def open_panel():
            if trigger.get_attribute('aria-expanded')!='true': trigger.click()
        def heard(duration, looping):
            page.wait_for_function('([duration,loop]) => played.some(p=>p.source.loop===loop && Math.abs(p.duration-duration)<.22)',arg=[duration,looping],timeout=25000)
            if looping: page.wait_for_function('audible()')
        open_panel()
        page.get_by_role('button',name='手杀原声',exact=True).click()
        page.get_by_label('读取本机手杀安装包').set_input_files(str(apk))
        expect(pane).to_have_attribute('data-score-source','handheld',timeout=30000)
        heard(221.599,True)
        page.get_by_role('button',name='动作音效',exact=True).click()
        page.get_by_label('选择动作或牌名、技能').select_option('hit')
        page.get_by_role('button',name='试听',exact=True).click()
        heard(.549,False)
        page.get_by_label('选择动作或牌名、技能').select_option('card:杀')
        page.get_by_role('button',name='试听',exact=True).click()
        heard(1.019,False)
        page.get_by_role('button',name='背景音乐',exact=True).click()
        expect(page.get_by_label('背景音乐音量')).to_be_visible()
        trigger.click()
        page.get_by_role('button',name='对战大厅',exact=True).click()
        heard(154.099,True)
        open_panel()
        page.get_by_role('button',name='全部声音静音').click()
        expect(pane).to_have_attribute('data-audio-state','muted')
        page.get_by_role('button',name='全部声音静音').click()
        page.get_by_role('button',name='手杀原声',exact=True).click()
        page.get_by_role('button',name='断开',exact=True).click()
        expect(pane).to_have_attribute('data-score-source','local')
        assert not errors and not uploads,(errors,uploads)
        browser.close()
    print('Verified original APK battle/lobby music, two original action cues, volume, mute, disconnect and local-only reading.')

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('url')
    args.add_argument('apk',type=Path)
    opt=args.parse_args()
    verify(opt.url.rstrip('/'),opt.apk.resolve())
