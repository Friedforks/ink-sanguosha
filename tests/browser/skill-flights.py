"""Measure public skill flight endpoints against real DOM seats and equipment after resize."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from urllib.parse import urlparse

from table_tools import open_tools, close_tools
from playwright.sync_api import expect, sync_playwright

MONITOR = """
window.inkFlights = []
document.addEventListener('ink:flight', event => {
  const f = event.detail, viewport = event.target.closest('[data-battle-viewport]')
  const foreground = viewport.querySelector('.battle-vfx-canvas')
  const rect = foreground.getBoundingClientRect()
  const error = (anchor, x, y) => {
    const [kind,seat] = anchor.split('-')
    let el
    if (kind === 'seat') el = viewport.querySelector('.round-seat[data-seat="'+seat+'"]')
    if (kind === 'equip') el = viewport.querySelector('[data-owner-seat="'+seat+'"][data-seat-zone="equip"]')
    if (kind === 'deck') el = viewport.querySelector('.stock-card') || viewport.querySelector('[data-deck-anchor]')
    if (!el) return null
    const target = el.getBoundingClientRect()
    return Math.hypot(rect.x + x * rect.width / foreground.clientWidth - target.x - target.width/2,
                      rect.y + y * rect.height / foreground.clientHeight - target.y - target.height/2)
  }
  window.inkFlights.push({start:f.fromAnchor,end:f.toAnchor,text:f.label,visual:f.visual,
    fromError:error(f.fromAnchor,f.fromX,f.fromY),toError:error(f.toAnchor,f.toX,f.toY),
    passive:getComputedStyle(foreground).pointerEvents==='none'})
})
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    args = parser.parse_args()
    assert urlparse(args.url).hostname in {'localhost','127.0.0.1','::1'}
    root = Path(__file__).resolve().parents[2]
    fixture = subprocess.Popen(['node','--import','tsx','tests/browser/target-room.ts'],cwd=root,
                               stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding='utf8')

    def room(op, seat=-1, **fields):
        fixture.stdin.write(json.dumps(dict(op=op,seat=seat,**fields))+'\n')
        fixture.stdin.flush()
        data=json.loads(fixture.stdout.readline())
        assert 'error' not in data, data
        return data['room']

    def decide(*choices):
        for option in choices:
            d=room('state',0)['decision']
            assert option in {o['id'] for o in d['options']}, (option,d)
            room('act',0,decisionId=d['id'],optionId=option)

    try:
        with sync_playwright() as pw:
            exe=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE')
            edge=Path(os.environ.get('PROGRAMFILES(X86)',''))/'Microsoft/Edge/Application/msedge.exe'
            browser=pw.chromium.launch(executable_path=exe or (str(edge) if edge.is_file() else None))
            page=browser.new_page()
            page.add_init_script(MONITOR)
            viewer=-1
            page.route('**/api/table',lambda route: route.fulfill(json={'room':room('state',viewer)}))
            for width,height in [(1440,900),(390,844),(320,650),(844,390)]:
                for scenario in ['inkExchange','inkOranges','stargaze']:
                    room('reset',0,size=8,scenario=scenario)
                    page.set_viewport_size({'width':height,'height':width})
                    page.goto(args.url.rstrip('/')+'/?room=TARGET')
                    expect(page.locator('.round-seat')).to_have_count(8)
                    expect(page.locator('.round-stage')).to_have_attribute('data-pixi-state','ready',timeout=20000)
                    # Rotate after mounting. Arrows, zones and flights must all use the new geometry.
                    page.set_viewport_size({'width':width,'height':height})
                    page.evaluate('() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
                    if scenario=='inkExchange':
                        decide('skill:甘露','target:1','target:3')
                        visual='exchange'
                        expected=[('equip-1','equip-3'),('equip-3','equip-1')]
                    elif scenario=='inkOranges':
                        decide('give','target:3')
                        visual='orange'
                        expected=[('seat-0','seat-3')]
                    else:
                        decide('invoke')
                        visual='stargaze'
                        expected=[('deck','seat-0')]
                    page.wait_for_function('visual=>inkFlights.some(f=>f.visual===visual)',
                                           arg=visual,timeout=12000)
                    flights=[f for f in page.evaluate('inkFlights') if f['visual']==visual]
                    assert [(f['start'],f['end']) for f in flights]==expected, flights
                    for f in flights:
                        assert f['passive'] and f['toError'] is not None and f['toError']<4, f
                        assert f['fromError'] is not None and f['fromError']<4, f
                    if scenario=='stargaze':
                        assert not room('state')['decision']
                        assert all(f['text'] in (None, '', '观星') for f in flights), flights
                # The same public directions and outcome text remain available without flying glyphs.
                page.emulate_media(reduced_motion='reduce')
                room('reset',0,size=8,scenario='inkOranges')
                page.goto(args.url.rstrip('/')+'/?room=TARGET')
                expect(page.locator('.round-seat')).to_have_count(8)
                open_tools(page,'设置')
                expect(page.get_by_role('group',name='牌桌演出设置')).to_contain_text('已减少动态效果（系统设置）')
                close_tools(page)
                decide('give','target:3')
                expect(page.locator('[data-line="skill-3"][data-from="0"][data-to="3"]')).to_be_attached()
                expect(page.locator('[data-skill-cue="orange"]')).to_contain_text('获得一枚橘')
                assert not page.evaluate('inkFlights.some(f=>f.visual==="orange")')
                page.emulate_media(reduced_motion='no-preference')
                print(f'{width}x{height}: public skill routes align with their seats and zones, private stargazing faces hidden.',flush=True)
            # The caster goes straight back to their play phase. Keep their own
            # skill visible while the next legal action is already available.
            viewer=0
            room('reset',0,size=5,scenario='inkOranges')
            page.set_viewport_size({'width':1440,'height':900})
            page.goto(args.url.rstrip('/')+'/?room=TARGET')
            expect(page.locator('.round-seat')).to_have_count(5)
            decide('give','target:3')
            expect(page.locator('[data-skill-cue="orange"]')).to_contain_text('获得一枚橘',timeout=10000)
            expect(page.locator('[data-line="skill-3"][data-from="0"][data-to="3"]')).to_be_attached()
            expect(page.get_by_role('button',name='结束出牌',exact=True)).to_be_enabled()
            print('Caster sees their own skill path and result with the next action already enabled.',flush=True)
            browser.close()
    finally:
        fixture.stdin.close()
        fixture.wait(timeout=5)


if __name__=='__main__':
    main()
