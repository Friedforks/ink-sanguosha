"""Measure public skill flight endpoints against real DOM seats and equipment after resize."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

MONITOR = """
window.inkFlights = []
new MutationObserver(records => {
  for (const r of records) for (const el of r.addedNodes) {
    if (!(el instanceof Element)) continue
    const flights = el.matches('.fx-flight') ? [el] : el.querySelectorAll('.fx-flight')
    for (const f of flights) {
      const stage=document.querySelector('.round-stage').getBoundingClientRect()
      const error = (anchor,x,y) => {
        const [zone,id]=anchor.split('-')
        const query=zone==='seat' ? '.round-seat[data-seat="'+id+'"]' :
          zone==='equip' ? '[data-owner-seat="'+id+'"][data-seat-zone="equip"]' :
          zone==='deck' ? '.stock-card' : null
        const element=query && document.querySelector(query)
        if(!element) return null
        const r=element.getBoundingClientRect()
        return Math.hypot(stage.x+x-r.x-r.width/2,stage.y+y-r.y-r.height/2)
      }
      window.inkFlights.push({start:f.dataset.fromAnchor,end:f.dataset.toAnchor,text:f.textContent,
        fromError:error(f.dataset.fromAnchor,+f.dataset.fromX,+f.dataset.fromY),
        toError:error(f.dataset.toAnchor,+f.dataset.toX,+f.dataset.toY),
        classes:f.className,passive:getComputedStyle(f).pointerEvents==='none'})
    }
  }
}).observe(document,{subtree:true,childList:true})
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
                    page.wait_for_function('visual=>inkFlights.some(f=>f.classes.includes("flight-"+visual))',
                                           arg=visual,timeout=12000)
                    flights=[f for f in page.evaluate('inkFlights') if 'flight-'+visual in f['classes']]
                    assert [(f['start'],f['end']) for f in flights]==expected, flights
                    for f in flights:
                        assert f['passive'] and f['toError'] is not None and f['toError']<4, f
                        # During a pending choice the central stock can be replaced by the deck counter.
                        assert (f['fromError'] is None and f['start']=='deck') or f['fromError']<4, f
                    if scenario=='stargaze':
                        assert not room('state')['decision']
                        assert all(not f['text'] for f in flights)
                # The same public directions and outcome text remain available without flying glyphs.
                page.emulate_media(reduced_motion='reduce')
                room('reset',0,size=8,scenario='inkOranges')
                page.goto(args.url.rstrip('/')+'/?room=TARGET')
                expect(page.locator('.round-seat')).to_have_count(8)
                expect(page.get_by_role('group',name='牌桌演出设置')).to_contain_text('已减少动态效果（系统设置）')
                decide('give','target:3')
                expect(page.locator('[data-line="skill-3"][data-from="0"][data-to="3"]')).to_be_attached()
                expect(page.locator('[data-skill-cue="orange"]')).to_contain_text('获得一枚橘')
                assert not page.evaluate('inkFlights.some(f=>f.classes.includes("flight-orange"))')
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
