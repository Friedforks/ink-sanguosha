"""Run on a local preview with the real rules, room projection and live client."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from urllib.parse import urlparse
from table_tools import open_tools, close_tools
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
            executable=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE') or (str(edge) if edge.is_file() else None)
            browser=pw.chromium.launch(executable_path=executable)
            for width,height in [(1360,900),(390,844),(320,650)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
                page=ctx.new_page()
                errors,posts=[],[]
                page.on('pageerror',lambda x:errors.append(str(x)))
                def route_api(route):
                    data=route.request.post_data_json
                    if data['op']=='act':posts.append(data)
                    route.fulfill(json={'room':request(**data)})
                page.route('**/api/table',route_api)
                tray=page.get_by_role('region',name='公共亮牌')
                def reset(scenario):
                    request('reset',size=8,scenario=scenario)
                    page.goto(args.url.rstrip('/')+'/?room=TARGET')
                    expect(page.locator('.round-seat')).to_have_count(8)
                def capture(name):
                    if args.captures:
                        args.captures.mkdir(parents=True,exist_ok=True)
                        tray.screenshot(path=str(args.captures/f'{name}-{width}.png'))

                center=page.get_by_role('region',name='桌面亮牌')
                reset('revealJudge')
                expect(center).to_contain_text('翻判定牌')
                pause=center.get_by_role('button',name='暂停桌面亮牌')
                pause.click()
                expect(center.get_by_role('button',name='继续桌面亮牌')).to_have_attribute('aria-pressed','true')
                open_tools(page,'亮牌')
                expect(tray).to_have_attribute('data-reveal-seq','1')
                expect(tray).to_contain_text('翻判定牌')
                tile=tray.locator('.reveal-scroll .reveal-tile').first
                expect(tile).to_have_css('animation-name','none')
                decision=request('state')['decision']
                option=next(o for o in decision['options'] if o['id'].startswith('card:') and '桃' in o['label'])
                request('act',decisionId=decision['id'],optionId=option['id'])
                expect(tray).to_have_attribute('data-reveal-seq','2',timeout=8500)
                expect(tray.get_by_text('新判定',exact=True)).to_be_visible()
                expect(tile).to_have_css('animation-name','reveal-deal')
                page.emulate_media(reduced_motion='reduce')
                expect(tile).to_have_css('animation-name','none')
                page.emulate_media(reduced_motion='no-preference')
                tray.get_by_role('button',name='暂停自动展示').click()
                capture('改判')
                tray.get_by_role('button',name='下一条亮牌').click()
                expect(tray).to_contain_text('雷击未命中')
                tray.get_by_role('button',name='上一条亮牌').click()
                expect(tray).to_contain_text('鬼才')
                page.reload()
                open_tools(page,'亮牌')
                expect(tray).to_have_attribute('data-reveal-seq','3')
                expect(tile).to_have_css('animation-name','none')

                reset('revealHarvest')
                card=page.locator('.personal-hand .hand-card.legal .printed-card').filter(has=page.get_by_text('五谷丰登',exact=True)).first
                card.click()
                choices=page.locator('.decision-options button:has(.harvest-choice)')
                expect(choices).to_have_count(8)
                expect(center.locator('[data-reveal-card]')).to_have_count(8,timeout=8500)
                assert center.evaluate('e=>e.closest(".round-stage")!==null')
                open_tools(page,'亮牌')
                expect(tray.locator('[data-reveal-card]')).to_have_count(8,timeout=8500)
                assert tray.evaluate('(e)=>e.getBoundingClientRect().right<=document.documentElement.clientWidth')
                assert tray.evaluate('e=>!e.closest(".battle-console")')
                capture('五谷')
                # Claiming a card keeps the same DOM pool and the reader's horizontal position.
                scroll=tray.locator('.reveal-scroll')
                scroll.evaluate('(e)=>{window.harvestFirst=e.firstElementChild;e.scrollLeft=e.scrollWidth}')
                previous_scroll=scroll.evaluate('(e)=>e.scrollLeft')
                tray.get_by_role('button',name='暂停自动展示').click()
                count=len(posts)
                close_tools(page)
                with page.expect_response(lambda r:r.url.endswith('/api/table') and r.request.post_data_json.get('op')=='act'):
                    choices.first.click()
                open_tools(page,'亮牌')
                expect(tray.get_by_role('button',name='下一条亮牌')).to_be_enabled()
                tray.get_by_role('button',name='下一条亮牌').click()
                expect(tray.locator('.just-picked')).to_have_count(1)
                expect(tray.locator('.just-picked')).to_contain_text('取得')
                assert len(posts)==count+1
                assert scroll.evaluate('(e)=>e.firstElementChild===window.harvestFirst')
                assert abs(scroll.evaluate('(e)=>e.scrollLeft')-previous_scroll)<=1
                reset('stargaze')
                decision=request('state')['decision']
                request('act',decisionId=decision['id'],optionId='invoke')
                assert request('state',-1)['game']['reveals']==[]
                page.reload()
                expect(center).to_have_count(0)
                open_tools(page,'亮牌')
                expect(tray).to_have_count(0)
                assert not errors,errors
                ctx.close()
                print(f'{width}x{height}: judge, retrial, queue, reload, harvest and privacy passed',flush=True)
            browser.close()
    finally:
        fixture.terminate()


if __name__=='__main__':
    main()
