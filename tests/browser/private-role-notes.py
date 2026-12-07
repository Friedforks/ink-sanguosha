"""Exercise private identity notes and a same-room rematch with five authenticated Chromium sessions."""
import argparse
import runpy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


helpers = runpy.run_path(str(Path(__file__).with_name('live-table.py')))
request = helpers['table_request']
names = ('春江', '松风', '青竹', '桂雨', '白露')


def choose_generals(url, code, clients, started):
    match = started['matchNumber']
    lord = started['pendingSeat']
    generals = ('黄盖', '赵云', '马超', '张飞', '关羽')
    room = started
    for _ in clients:
        seat = room['pendingSeat']
        decision = request(url, clients[seat], 'state', code)['decision']
        option = 'hero:' + generals[(seat-lord) % len(clients)]
        assert option in [o['id'] for o in decision['options']]
        room = request(url, clients[seat], 'act', code, matchNumber=match,
                       decisionId=decision['id'], optionId=option)
    assert room['game']['round'] == 1
    assert room['game']['players'][lord]['hero'] == '黄盖'
    return lord


def portrait(page, seat):
    return page.locator(f'.round-seat[data-seat="{seat}"]')


def inspect(page, seat):
    portrait(page, seat).click()
    dialog = page.get_by_role('dialog')
    expect(dialog.locator('[data-inspect-seat]')).to_have_attribute('data-inspect-seat', str(seat))
    return dialog


def close(dialog):
    dialog.get_by_role('button', name='关闭', exact=True).click()


def set_note(page, seat, label):
    dialog = inspect(page, seat)
    editor = dialog.get_by_role('region', name='私人身份标记', exact=True)
    button = editor.get_by_role('button', name=label, exact=True)
    button.click()
    if label == '清除标记':
        expect(button).to_be_disabled()
    else:
        expect(button).to_have_attribute('aria-pressed', 'true')
    close(dialog)
    badge = portrait(page, seat).locator('.private-role-badge')
    if label == '清除标记':
        expect(badge).to_have_count(0)
    else:
        expect(badge).to_contain_text(label)


def finish_with_kurou(url, code, clients, lord):
    # Drive the real life-loss and dying windows. No fixture, timer or room mutation.
    uses = 0
    for _ in range(75):
        state = request(url, clients[0], 'state', code)
        if state['phase'] == 'ended':
            assert uses and state['game']['winner'] and not state['game']['players'][lord]['alive']
            return
        seat, _, d = helpers['current_decision'](url, code, clients, clients[0])
        ids = [o['id'] for o in d['options']]
        if seat == lord and 'skill:苦肉' in ids:
            choice = 'skill:苦肉'
            uses += 1
        else:
            # If a slow browser run let the opening turn expire, pass other turns
            # until Huang Gai can act again. Every offered rescue is declined.
            choice = next((o for o in ('pass', 'end', 'done') if o in ids), ids[0])
        request(url, clients[seat], 'act', code, matchNumber=1, decisionId=d['id'], optionId=choice)
    raise AssertionError('Huang Gai did not reach a natural end through 苦肉 and declined rescues')


def is_operation(op):
    return lambda response: (response.url.endswith('/api/table') and response.request.method == 'POST'
                             and (response.request.post_data_json or {}).get('op') == op)


def check(url, clients):
    lobby = request(url, clients[0], 'create', name=names[0], size=5, mode='identity',
                    ruleset='all', draftMode='free')
    code = lobby['code']
    pages = []
    errors = []
    try:
        for seat, client in enumerate(clients):
            if seat:
                request(url, client, 'join', code, name=names[seat])
            request(url, client, 'seat', code, kind='human', index=seat)
            page = client.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(url + '/?room=' + code, wait_until='domcontentloaded')
            pages.append(page)
        start = request(url, clients[0], 'start', code, matchNumber=1)
        lord = choose_generals(url, code, clients, start)
        author = pages[0]
        guest = next(seat for seat in range(1, 5) if seat != lord)
        other = pages[guest]
        targets = [s for s in range(1, 5) if s not in (guest, lord)]
        target, extra = targets[:2]
        for page in (author, other):
            expect(page.locator('.round-seat')).to_have_count(5, timeout=18000)
            expect(portrait(page, lord)).to_contain_text('黄盖', timeout=18000)
            dialog = inspect(page, lord)
            expect(dialog.get_by_role('region', name='私人身份标记')).to_have_count(0)
            close(dialog)
        set_note(author, target, '反贼')
        expect(portrait(other, target).locator('.private-role-badge')).to_have_count(0)
        set_note(other, target, '内奸')
        expect(portrait(author, target).locator('.private-role-badge')).to_contain_text('反贼')
        author.reload(wait_until='domcontentloaded')
        expect(portrait(author, target).locator('.private-role-badge')).to_contain_text('反贼', timeout=18000)
        set_note(author, target, '内奸')
        set_note(author, target, '清除标记')
        expect(portrait(other, target).locator('.private-role-badge')).to_contain_text('内奸')
        set_note(author, target, '反贼')
        set_note(author, extra, '忠臣')
        public = request(url, clients[guest], 'state', code)['game']['players'][target]
        assert 'role' not in public

        finish_with_kurou(url, code, clients, lord)
        button = author.get_by_role('button', name='再来一局', exact=True)
        expect(button).to_be_visible(timeout=18000)
        expect(other.get_by_text('等待房主决定是否再来一局')).to_be_visible(timeout=18000)
        expect(other.get_by_role('button', name='再来一局', exact=True)).to_have_count(0)
        button.click()
        with author.expect_response(is_operation('rematch')) as response:
            author.get_by_role('dialog').get_by_role('button', name='返回准备房间', exact=True).click()
        ready = response.value.json()['room']
        assert (ready['code'], ready['matchNumber'], ready['phase']) == (code, 2, 'lobby')
        assert [(s['name'], s['kind']) for s in ready['seats']] == [(n, 'human') for n in names]
        for page in (author, other):
            expect(page.get_by_role('heading', name='房间准备')).to_be_visible(timeout=18000)
        with author.expect_response(is_operation('start')) as response:
            author.get_by_role('button', name='开始对局', exact=True).click()
        second = response.value.json()['room']
        assert (second['code'], second['matchNumber'], second['game']['phase']) == (code, 2, '选将')
        new_lord = choose_generals(url, code, clients, second)
        unknown = next(s for s in (target, extra) if s != new_lord)
        for page in (author, other):
            expect(portrait(page, new_lord)).to_contain_text('黄盖', timeout=18000)
            expect(page.locator('.private-role-badge')).to_have_count(0)
            dialog = inspect(page, unknown)
            editor = dialog.get_by_role('region', name='私人身份标记')
            expect(editor.get_by_role('button', name='清除标记')).to_be_disabled()
            expect(editor.locator('[aria-pressed="true"]')).to_have_count(0)
            close(dialog)
        assert not errors, errors
    finally:
        current = request(url, clients[0], 'state', code)
        request(url, clients[0], 'close', code, matchNumber=current.get('matchNumber', 1))
        for page in pages:
            page.close()


def main(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=helpers['browser_path']())
        clients = [browser.new_context(viewport={'width': 1320, 'height': 890},
                                       reduced_motion='reduce') for _ in names]
        try:
            check(url, clients)
        finally:
            browser.close()
    print('PASS Five human sessions: private notes, independent edits, reload, natural victory, '
          'same-room rematch and a fresh second game.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    main(parser.parse_args().url.rstrip('/'))
