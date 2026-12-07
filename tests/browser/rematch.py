"""Exercise the end-of-game controls using real server projections for two consecutive matches."""
import argparse
import json
from pathlib import Path
import runpy
import subprocess

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2]
browser_path = runpy.run_path(str(Path(__file__).with_name('live-table.py')))['browser_path']


def check(url):
    stages = json.loads(subprocess.check_output(
        ['node', '--import', 'tsx', 'tests/browser/report-fixture.ts', '--rematch'],
        cwd=root, encoding='utf-8'))
    stage = 'ended'
    post = []
    errors = []
    hold_viewer = True

    def route_for(uid):
        def serve(route):
            nonlocal stage
            data = route.request.post_data_json
            op = data['op']
            if op not in ('state', 'tick', 'chatTick'):
                post.append((uid, data))
                if uid == 'owner' and op == 'rematch' and stage == 'ended' and data.get('matchNumber') == 1:
                    stage = 'pending'
                elif uid == 'p1' and op == 'seat' and stage == 'pending' and data.get('matchNumber') == 2:
                    assert data['keepForRematch'] and data['limit'] == 5 and data['index'] == 7
                    stage = 'ready'
                elif uid == 'owner' and op == 'start' and stage == 'ready' and data.get('matchNumber') == 2:
                    stage = 'started'
                else:
                    route.fulfill(status=409,json={'error':'牌局已更新'})
                    return
            current = 'ended' if uid == 'watcher' and hold_viewer else stage
            route.fulfill(json={'room':stages[current][uid]})
        return serve

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=browser_path())
        pages = []
        for uid,width in [('owner',390),('p1',1280),('watcher',320)]:
            page = browser.new_page(viewport={'width':width,'height':845})
            page.on('pageerror',lambda error:errors.append(str(error)))
            page.route('**/api/table',route_for(uid))
            page.goto(url.rstrip('/')+'/?room=REPORT')
            expect(page.get_by_role('heading',name='反贼获胜')).to_be_visible()
            pages.append(page)
        host,guest,viewer = pages
        for page in (guest,viewer):
            expect(page.get_by_role('button',name='再来一局')).to_have_count(0)
            expect(page.get_by_text('等待房主决定是否再来一局')).to_be_visible()
        guest.get_by_role('button',name='房间聊天',exact=True).click()
        guest.get_by_role('textbox',name='聊天内容').fill('上一局未发的草稿')
        viewer.get_by_role('button',name='回看牌桌').click()
        viewer.get_by_role('button',name='查看终局战报').click()
        viewer.locator('[data-report-seat="0"] button').click()
        expect(viewer.get_by_role('dialog')).to_be_visible()

        host.get_by_role('button',name='再来一局').click()
        confirmation=host.get_by_role('dialog')
        expect(confirmation).to_contain_text('保留座位')
        confirmation.get_by_role('button',name='关闭',exact=True).click()
        assert not post
        host.get_by_role('button',name='回看牌桌').click()
        host.get_by_role('button',name='再来一局').click()
        confirmation.get_by_role('button',name='返回准备房间').click()
        for page in (guest,host):
            expect(page.get_by_role('heading',name='房间准备')).to_be_visible()
            expect(page.locator('.lobby-seat')).to_have_count(8)
            expect(page.get_by_text('待补 API Key',exact=True)).to_be_visible()
            assert page.url.endswith('?room=REPORT')
        expect(host.get_by_role('button',name='开始对局')).to_be_disabled()
        expect(host.get_by_role('button',name='重新接入')).to_have_count(0)
        expect(guest.get_by_text('调用次数已用完',exact=True)).to_be_visible()
        guest.get_by_role('button',name='房间聊天',exact=True).click()
        expect(guest.get_by_role('textbox',name='聊天内容')).to_have_value('')
        guest.get_by_role('button',name='收起聊天').click()

        guest.get_by_role('button',name='重新接入').click()
        model=guest.get_by_role('dialog')
        expect(model.get_by_label('API 地址')).to_have_value('https://models.example.com/v1/chat/completions')
        expect(model.get_by_label('模型 ID')).to_have_value('dry-run')
        opt_in=model.get_by_role('checkbox',name='同意此席在本房续局时沿用 API Key')
        expect(opt_in).not_to_be_checked()
        opt_in.check()
        model.get_by_label('该席调用上限').fill('5')
        model.get_by_label('API Key',exact=True).fill('fixture')
        model.get_by_role('button',name='接入模型').click()
        start=host.get_by_role('button',name='开始对局')
        expect(start).to_be_enabled()
        start.click()
        hold_viewer=False
        for page in pages:
            expect(page.get_by_role('heading',name='对弈牌桌')).to_be_visible()
            expect(page.get_by_role('button',name='再来一局')).to_have_count(0)
            expect(page.get_by_role('dialog')).to_have_count(0)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        viewer.reload()
        expect(viewer.get_by_role('heading',name='对弈牌桌')).to_be_visible()
        assert [data['op'] for _,data in post]==['rematch','seat','start']
        assert not errors, errors
        browser.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('url')
    check(parser.parse_args().url)
    print('PASS: owner rematch and cancellation, reserved seats, model consent and budget, clean chat and overlays, spectator reconnect, and second draft.')
