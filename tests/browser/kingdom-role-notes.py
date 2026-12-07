"""Check private faction notes across four human seats and a spectator, through the normal room API."""
import argparse
from pathlib import Path
import runpy

from playwright.sync_api import expect, sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name('live-table.py')))
request = helpers['table_request']
decision = helpers['current_decision']
act = helpers['act']
factions = ['魏', '蜀', '吴', '群', '野心家']


def inspect(page, seat):
    page.locator(f'.round-seat[data-seat="{seat}"]').click()
    dialog = page.get_by_role('dialog')
    expect(dialog.locator(f'[data-inspect-seat="{seat}"]')).to_be_visible()
    return dialog


def main(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=helpers['browser_path']())
        clients = [browser.new_context(viewport={'width': 1180, 'height': 860}) for _ in range(4)]
        watcher = browser.new_context(viewport={'width': 390, 'height': 844})
        code = request(url, clients[0], 'create', name='验将一', mode='kingdoms', size=4)['code']
        try:
            for i, client in enumerate(clients):
                if i:
                    request(url, client, 'join', code, name='验将'+str(i+1))
                request(url, client, 'seat', code, index=i, kind='human')
            request(url, watcher, 'join', code, name='观阵')
            request(url, clients[0], 'start', code)
            for _ in range(8):
                seat, _, d = decision(url, code, clients, watcher)
                act(url, code, clients[seat], d, d['options'][0])
            target, _, reveal = decision(url, code, clients, watcher)
            assert any(o['id'] == 'deputy' for o in reveal['options']), reveal['prompt']
            author = (target+1) % 4
            peer = (target+2) % 4
            errors, writes, pages = [], [], []
            for context in (clients[author], clients[peer], watcher):
                page = context.new_page()
                def observe(req):
                    if req.url.endswith('/api/table') and req.method == 'POST':
                        op = req.post_data_json.get('op')
                        if op != 'state':
                            writes.append(op)
                page.on('request', observe)
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto(url+'/?room='+code)
                expect(page.locator('.round-seat')).to_have_count(4)
                pages.append(page)
            mine, other, spectate = pages
            role_editor = lambda d: d.get_by_role('region', name='私人势力标记')
            badge = lambda page: page.locator(f'.round-seat[data-seat="{target}"] .private-role-badge')
            self_detail = inspect(mine, author)
            expect(role_editor(self_detail)).to_have_count(0)
            self_detail.get_by_role('button', name='关闭', exact=True).click()

            before = request(url, watcher, 'state', code)
            dialog = inspect(mine, target)
            marks = role_editor(dialog)
            assert marks.get_by_role('button').all_text_contents() == factions + ['清除标记']
            for faction in factions:
                choice = marks.get_by_role('button', name=faction, exact=True)
                choice.click()
                expect(choice).to_have_attribute('aria-pressed', 'true')
            marks.get_by_role('button', name='清除标记').click()
            expect(marks.locator('[aria-pressed=true]')).to_have_count(0)
            marks.get_by_role('button', name='野心家', exact=True).click()
            dialog.get_by_role('button', name='关闭', exact=True).click()
            expect(badge(mine)).to_have_text('疑·野心家')
            mine.reload()
            expect(badge(mine)).to_have_text('疑·野心家')

            for page in (other, spectate):
                expect(badge(page)).to_have_count(0)
                foreign = inspect(page, target)
                expect(role_editor(foreign).locator('[aria-pressed=true]')).to_have_count(0)
                foreign.get_by_role('button', name='关闭', exact=True).click()
            foreign = inspect(other, target)
            role_editor(foreign).get_by_role('button', name='蜀', exact=True).click()
            foreign.get_by_role('button', name='关闭', exact=True).click()
            expect(badge(other)).to_have_text('疑·蜀')
            expect(badge(mine)).to_have_text('疑·野心家')
            expect(badge(spectate)).to_have_count(0)
            for perspective in ('all', target):
                after = request(url, watcher, 'state', code, viewAs=perspective)
                for field in ('game', 'seats', 'decision', 'chat'):
                    assert after[field] == before[field], field
            assert writes == [], writes

            # Keep a detail dialog open while the seat's actual faction becomes public.
            dialog = inspect(mine, target)
            act(url, code, clients[target], reveal, next(o for o in reveal['options'] if o['id'] == 'deputy'))
            public = request(url, watcher, 'state', code)['game']['players'][target]
            assert public['kingdom']['deputyShown'] and public['role']
            expect(role_editor(dialog)).to_have_count(0)
            dialog.get_by_role('button', name='关闭', exact=True).click()
            for page in pages:
                expect(badge(page)).to_have_count(0)
                expect(page.locator(f'.round-seat[data-seat="{target}"] .round-role')).to_have_text(public['role'])
                shown = inspect(page, target)
                expect(role_editor(shown)).to_have_count(0)
                shown.get_by_role('button', name='关闭', exact=True).click()
            assert not errors, errors
        finally:
            request(url, clients[0], 'close', code)
            browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    main(parser.parse_args().url.rstrip('/'))
    print('PASS: all five faction notes, self/revealed restrictions, private guesses, reconnect, unchanged room and spectator projections.')
