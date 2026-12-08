"""Verify private choices and nested skill descriptions on the live client with deterministic engine states."""
import json
import runpy
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse

from table_tools import open_tools
from playwright.sync_api import expect, sync_playwright


def verify(origin):
    assert urlparse(origin).hostname in {'localhost', '127.0.0.1', '::1'}
    folder = Path(__file__).resolve().parent
    live = runpy.run_path(str(folder / 'live-table.py'))
    bridge = subprocess.Popen(['node', '--import', 'tsx', 'tests/browser/target-room.ts'],
        cwd=folder.parents[1], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf-8')

    def request(op, seat=0, **params):
        bridge.stdin.write(json.dumps(dict(op=op, seat=seat, **params)) + '\n')
        bridge.stdin.flush()
        return json.loads(bridge.stdout.readline())['room']

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=live['browser_path']())
            for width in [1440, 390]:
                page = browser.new_page(viewport={'width':width,'height':850})
                page.route('**/api/table', lambda route: route.fulfill(json={'room': request(**route.request.post_data_json)}))
                for scenario, name in [('avatarOffer','鬼才'),('stealOffer','制衡'),('awakenedSima','极略')]:
                    room = request('reset', scenario=scenario, size=5)
                    decision = room['decision']
                    page.goto(origin + '/?room=TARGET')
                    if scenario == 'awakenedSima':
                        open_tools(page,'牌区').get_by_role('button', name='角色详情', exact=True).click()
                        player = page.get_by_role('dialog')
                        expect(player.get_by_role('heading',name='极略 · 获得')).to_be_visible()
                        player.get_by_role('button',name='查看放逐技能说明').click()
                        sheet = page.get_by_role('dialog', name='放逐 · 技能说明')
                        expect(sheet.locator('p')).to_contain_text('翻面')
                    else:
                        option = page.get_by_role('button',name='查看'+name+'技能说明')
                        option.click()
                        sheet = page.get_by_role('dialog', name=name+' · 技能说明')
                        expect(sheet.locator('p')).to_contain_text('判定' if name=='鬼才' else '弃置')
                        if scenario == 'avatarOffer':
                            assert request('state', seat=-1)['decision'] is None
                    sheet.get_by_role('button',name='关闭技能说明').click()
                    assert request('state')['decision']['id'] == decision['id']
                page.close()
            browser.close()
    finally:
        bridge.stdin.close()
        bridge.wait()
    print('Passed: private avatar / steal offers and awakened 神司马懿 dossiers at 390px and 1440px.')


if __name__=='__main__':
    verify(sys.argv[1].rstrip('/'))
