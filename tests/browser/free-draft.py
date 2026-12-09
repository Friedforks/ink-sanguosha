"""Exercise the full-roster selection UI with five human sessions against a running local app."""
import argparse
import runpy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


helpers = runpy.run_path(str(Path(__file__).with_name('live-table.py')))
table = helpers['table_request']


def observe_action(response):
    return response.url.endswith('/api/table') and response.request.method == 'POST' and (
        response.request.post_data_json or {}).get('op') == 'act'


def verify(url):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=helpers['browser_path'](), headless=True)
        contexts = [browser.new_context(viewport={'width': 1366, 'height': 880}) for _ in range(6)]
        code = ''
        try:
            home = contexts[0].new_page()
            home.goto(url)
            home.get_by_role('button', name='创建房间', exact=True).click()
            dialog = home.get_by_role('dialog')
            compose = dialog.get_by_label('全桌身份构成')
            for n, counts in [(5,[1,1,2,1]),(6,[1,1,3,1]),(7,[1,2,3,1]),(8,[1,2,4,1])]:
                dialog.get_by_role('button', name=str(n)+' 人', exact=True).click()
                assert compose.locator('span').all_text_contents() == [
                    role+' '+str(count) for role,count in zip(['主公','忠臣','反贼','内奸'],counts)]
            dialog.get_by_role('button',name='5 人',exact=True).click()
            dialog.get_by_label('选将方式').select_option('free')
            expect(dialog.get_by_text('开放当前全部',exact=False)).to_contain_text('138')
            expect(dialog.locator('input[name=ruleset]')).to_have_count(0)
            dialog.locator('input[required]').first.fill('澄江')
            with home.expect_response(lambda r:r.url.endswith('/api/table') and r.request.post_data_json.get('op')=='create') as created:
                dialog.locator('button[type=submit]').click()
            room=created.value.json()['room'];code=room['code']
            assert room['ruleset']=='all' and room['draftMode']=='free'
            expect(home.get_by_label('全桌身份构成')).to_contain_text('反贼 2')
            for seat,ctx in enumerate(contexts[:5]):
                if seat: table(url,ctx,'join',code,name='来客'+str(seat))
                table(url,ctx,'seat',code,kind='human',index=seat)
            viewer=contexts[5]
            table(url,viewer,'join',code,name='观众')
            lord=table(url,contexts[0],'start',code)['pendingSeat']
            actor=contexts[lord].new_page()
            actor.goto(url+'/?room='+code)
            picker=actor.get_by_label('全武将自由选将')
            expect(picker.get_by_role('status')).to_contain_text('138')
            expect(actor.get_by_label('全桌身份构成')).to_contain_text('内奸 1')
            actor.set_viewport_size({'width':360,'height':740})
            search=picker.get_by_label('搜索可选武将')
            search.fill('神司马懿')
            picker.get_by_role('button',name='查看神司马懿',exact=True).click()
            preview=picker.get_by_label('待确认的武将')
            expect(preview).to_contain_text('拜印')
            opener=preview.get_by_role('button',name='查看极略技能说明')
            opener.click()
            sheet=actor.get_by_role('dialog',name='极略 · 技能说明')
            expect(sheet).to_contain_text('弃一枚忍')
            for name in ['鬼才','放逐','集智','制衡','完杀']:
                sheet.get_by_role('button',name='查看'+name+'技能说明').click()
                child=actor.get_by_role('dialog',name=name+' · 技能说明')
                expect(child.locator('p')).to_be_visible()
                assert len(child.locator('p').inner_text())>10
                child.get_by_role('button',name='返回极略',exact=False).click()
            actor.keyboard.press('Escape')
            expect(opener).to_be_focused()
            assert table(url,contexts[lord],'state',code)['decision']['options'][0]['id'].startswith('hero:')
            search.fill('不存在的武将');expect(picker.get_by_role('status')).to_contain_text('0')
            picker.get_by_role('button',name='清除筛选').click()
            picker.get_by_label('筛选可选武将包').select_option('mountain')
            expect(picker.get_by_role('status')).to_contain_text('10')
            search.fill('绝境')
            choice=picker.get_by_role('button',name='查看神赵云',exact=True)
            choice.click()
            expect(picker.get_by_label('待确认的武将')).to_contain_text('龙魂')
            assert all(not p['hero'] for p in table(url,viewer,'state',code)['game']['players'])
            assert actor.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
            confirm=picker.get_by_role('button',name='确认选择神赵云',exact=True)
            confirm.scroll_into_view_if_needed()
            with actor.expect_response(observe_action):
                confirm.click()
            spectator=table(url,viewer,'state',code)
            assert spectator['decision'] is None
            assert spectator['game']['players'][lord]['hero']=='神赵云'
            actor.get_by_role('button', name='蜀', exact=True).click()
            nxt=(lord+1)%5
            next_view=contexts[nxt].new_page(); next_view.goto(url+'/?room='+code)
            next_picker=next_view.get_by_label('全武将自由选将')
            expect(next_picker.get_by_role('status')).to_contain_text('137')
            expect(next_picker.get_by_role('button',name='查看神赵云',exact=True)).to_have_count(0)
            next_picker.get_by_label('筛选可选武将包').select_option('fame2011Jie')
            expect(next_picker.get_by_role('status')).to_contain_text('7')
            next_picker.get_by_label('搜索可选武将').fill('破军')
            expect(next_picker.get_by_role('button',name='查看徐盛',exact=True)).to_have_count(0)
            next_picker.get_by_role('button',name='查看界徐盛',exact=True).click()
            expect(next_picker.get_by_label('待确认的武将')).to_contain_text('伤害加一')
            with next_view.expect_response(observe_action):
                next_picker.get_by_role('button',name='确认选择界徐盛',exact=True).click()
            for _ in range(3):
                seat=table(url,viewer,'state',code)['pendingSeat']
                private=table(url,contexts[seat],'state',code)['decision']
                hero=private['options'][0]
                table(url,contexts[seat],'act',code,decisionId=private['id'],optionId=hero['id'])
            end=table(url,viewer,'state',code)['game']
            assert end['round']==1 and len(set(p['hero'] for p in end['players']))==5
            assert end['players'][nxt]['hero']=='界徐盛'
            assert end['players'][lord]['faction']=='蜀' and sum('role' in p for p in end['players'])==1
        finally:
            if code: table(url,contexts[0],'close',code)
            for ctx in contexts: ctx.close()
            browser.close()
    print('Passed real free draft: 5–8 seat counts, full pool, skill search, pack filters, mobile confirmation, privacy and game start.')


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('url');verify(parser.parse_args().url.rstrip('/'))
