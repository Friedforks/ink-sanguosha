"""Run against a local preview, using the real room, rules and browser controls."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('url')
    parser.add_argument('--captures',type=Path)
    args=parser.parse_args()
    assert urlparse(args.url).hostname in {'localhost','127.0.0.1','::1'}
    fixture=subprocess.Popen(['node','--import','tsx','tests/browser/target-room.ts'],
        cwd=Path(__file__).resolve().parents[2],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding='utf-8')
    def request(op,seat=0,**fields):
        fixture.stdin.write(json.dumps(dict(op=op,seat=seat,**fields))+'\n')
        fixture.stdin.flush()
        result=json.loads(fixture.stdout.readline())
        assert 'room' in result,result
        return result['room']
    try:
        with sync_playwright() as pw:
            edge=Path(os.environ.get('PROGRAMFILES(X86)',''))/'Microsoft/Edge/Application/msedge.exe'
            exe=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE') or (str(edge) if edge.is_file() else None)
            browser=pw.chromium.launch(executable_path=exe)
            for width,height in [(1360,900),(390,844),(320,650)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
                page=ctx.new_page()
                posts,errors=[],[]
                page.on('pageerror',lambda error:errors.append(str(error)))
                def serve(route):
                    data=route.request.post_data_json
                    if data['op']=='act':posts.append(data)
                    route.fulfill(json={'room':request(**data)})
                page.route('**/api/table',serve)
                panel=page.locator('[data-card-batch]')
                def reset(name):
                    state=request('reset',size=5,scenario=name)
                    page.goto(args.url.rstrip('/')+'/?room=TARGET')
                    expect(panel).to_be_visible()
                    assert request('state',-1)['decision'] is None
                    posts.clear()
                    return state['decision']['multiCards']['cards']
                def tile(id):
                    return page.locator(f'[data-batch-card="{id}"]')
                def choose(id):
                    button=tile(id)
                    if width<500:button.tap()
                    else:button.click()
                def check(ids):
                    assert len(posts)==1 and posts[0]['optionId']=='cards-batch',posts
                    assert set(json.loads(posts[0]['cardIds']))==set(ids),posts
                def snap(name):
                    if args.captures:
                        args.captures.mkdir(parents=True,exist_ok=True)
                        page.locator('.battle-console').screenshot(path=str(args.captures/f'{name}-{width}.png'))

                cards=reset('batchDiscard')
                ids=[c['id'] for c in cards]
                expect(panel).to_contain_text('已选 0 / 3')
                expect(panel.locator('[data-batch-submit]')).to_have_count(0)
                choose(ids[0]);choose(ids[1]);choose(ids[0])
                expect(panel).to_contain_text('已选 1 / 3')
                assert posts==[]
                page.locator(f'[data-hand-card="{ids[1]}"] .card-inspect').click()
                modal=page.get_by_role('dialog')
                expect(modal.get_by_text('当前用法',exact=True)).to_be_visible()
                modal.get_by_role('button',name='返回牌桌选牌').click()
                expect(tile(ids[1])).to_have_attribute('aria-pressed','true')
                panel.get_by_role('button',name='清空选择').click()
                expect(panel).to_contain_text('已选 0 / 3')
                tile(ids[0]).focus();page.keyboard.press('Space')
                expect(tile(ids[0])).to_have_attribute('aria-pressed','true')
                choose(ids[1]);snap('弃牌')
                assert posts==[]
                if width==1360:tile(ids[2]).evaluate('(el)=>{el.click();el.click()}')
                else:choose(ids[2])
                expect(panel).to_have_count(0)
                check(ids[:3])
                assert request('state',1)['decision']['seat']==1

                cards=reset('batchBalance')
                own=[c['id'] for c in cards if c['zone']=='手牌']
                equip=next(c['id'] for c in cards if c['zone']=='装备')
                finish=panel.locator('[data-batch-submit]')
                expect(finish).to_be_disabled()
                choose(own[0]);choose(equip)
                expect(finish).to_have_text('弃置 2 张')
                assert posts==[]
                page.reload()
                expect(panel).to_contain_text('已选 0 / 3')
                choose(own[0]);choose(equip)
                if width==1360:finish.evaluate('(el)=>{el.click();el.click()}')
                else:finish.focus();page.keyboard.press('Enter')
                expect(panel).to_have_count(0)
                check([own[0],equip])
                cards=reset('batchBalance')
                choose(cards[0]['id'])
                panel.get_by_role('button',name='取消操作').click()
                expect(panel).to_have_count(0)
                assert len(posts)==1 and posts[0]['optionId']=='cancel'

                cards=reset('batchRaid')
                hearts=[c['id'] for c in cards if c['suit']=='红桃']
                choose(hearts[0]);expect(tile(hearts[1])).to_be_disabled()
                choose(hearts[0]);expect(tile(hearts[1])).to_be_enabled()
                ids=[hearts[1]]+[c['id'] for c in cards if c['suit']!='红桃']
                for id in ids[:-1]:choose(id)
                expect(panel).to_contain_text('已选 3 / 4')
                assert posts==[]
                snap('魄袭')
                choose(ids[-1]);expect(panel).to_have_count(0);check(ids)

                cards=reset('batchStars')
                hand=next(c['id'] for c in cards if c['zone']=='手牌')
                star=next(c['id'] for c in cards if c['zone']=='星')
                finish=panel.locator('[data-batch-submit]')
                choose(star);expect(finish).to_be_disabled()
                choose(hand);expect(finish).to_be_enabled()
                finish.click();expect(panel).to_have_count(0);check([star,hand])
                result=request('state')['game']['players'][0]['hand']
                assert any(c['id']==star for c in result) and not any(c['id']==hand for c in result)

                cards=reset('batchIce')
                backs=page.locator('.batch-card-back')
                expect(backs).to_have_count(2)
                assert all(x=='随机手牌' for x in backs.all_inner_texts())
                assert not backs.locator('img,small').count()
                blind=[c for c in cards if c['id']<0]
                assert len(blind)==2 and all(c['name']=='随机手牌' and c['rank']==0 and c['suit']=='未知' for c in blind)
                visible=next(c['id'] for c in cards if c['id']>=0)
                choose(blind[0]['id']);expect(panel).to_contain_text('已选 1 / 2')
                assert posts==[]
                snap('寒冰剑')
                choose(visible);expect(panel).to_have_count(0)
                check([blind[0]['id'],visible])
                enemy=request('state',1)['game']['players'][1]
                assert enemy['handCount']==1 and enemy['equip']==[]

                # Resume an older client that already paid one card through the sequential API.
                cards=reset('batchDiscard')
                old=request('state')['decision']
                request('act',decisionId=old['id'],optionId='card:'+str(cards[0]['id']))
                page.reload()
                expect(panel).to_contain_text('已选 0 / 2')
                expect(tile(cards[0]['id'])).to_have_count(0)
                choose(cards[1]['id']);assert posts==[]
                choose(cards[2]['id']);expect(panel).to_have_count(0)
                check([cards[1]['id'],cards[2]['id']])

                cards=reset('batchBalance')
                old=request('state')['decision']
                request('act',decisionId=old['id'],optionId='card:'+str(cards[0]['id']))
                page.reload()
                finish=panel.get_by_role('button',name='完成此前选择')
                expect(finish).to_be_enabled()
                finish.click();expect(panel).to_have_count(0)
                check([])
                after=request('state')['game']['players'][0]
                assert cards[0]['id'] not in [c['id'] for c in after['hand']+after['equip']]

                cards=reset('batchDiscard')
                choose(cards[0]['id'])
                current=request('state')['decision']
                request('act',decisionId=current['id'],optionId='cards-batch',cardIds=json.dumps([c['id'] for c in cards[:3]]))
                expect(panel).to_have_count(0,timeout=7000)
                assert posts==[]
                cards=reset('batchDiscard')
                request('shorten')
                choose(cards[0]['id'])
                expect(panel).to_contain_text('已选 1 / 3')
                expect(tile(cards[1]['id'])).to_be_disabled(timeout=7500)
                expect(panel).to_contain_text('已选 0 / 3')
                assert not posts
                assert not errors,errors
                ctx.close()
                print(f'{width}x{height}: fixed, variable, mixed zones, constraints, cancel, keyboard, expiry, reconnect passed',flush=True)
            browser.close()
    finally:
        fixture.terminate()


if __name__=='__main__':
    main()
