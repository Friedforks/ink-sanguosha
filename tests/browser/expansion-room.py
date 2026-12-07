"""Check expansion drafts, paper skill cards, hero insignias and accessibility on a running table."""
import argparse
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

def browser_for(driver):
    exe=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
    edge=Path(os.environ.get("ProgramFiles(x86)", "")) /"Microsoft/Edge/Application/msedge.exe"
    return driver.chromium.launch(headless=True,executable_path=exe or (str(edge) if edge.is_file() else None))

def main(url):
    with sync_playwright() as driver:
        browser=browser_for(driver)
        page=browser.new_page(viewport={"width":1366,"height":940},reduced_motion="no-preference")
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.goto(url,wait_until='networkidle')
        page.get_by_role("button",name="武将图鉴",exact=True).click()
        select=page.get_by_label("筛选武将版本")
        counts={"wind":10,"fire":10,"forest":10,"mountain":10,"shadow":10,"thunder":10,
                "fame2011":11,"fame2012":12,"breakthrough":21,"sp":2}
        for pack, count in counts.items():
            select.select_option(pack)
            expect(page.locator(".catalogue .general-card")).to_have_count(count)
        select.select_option("standard")
        expect(page.locator(".general-card")).to_have_count(25)
        select.select_option("all")
        expect(page.locator(".general-card")).to_have_count(25+sum(counts.values()))
        select.select_option("kingdoms")
        expect(page.locator(".catalogue .general-card")).to_have_count(60)
        search=page.get_by_label("搜索武将或技能")
        page.get_by_role("button",name="东吴",exact=True).click()
        expect(page.locator(".catalogue .general-card")).to_have_count(15)
        search.fill("度势")
        expect(page.locator(".catalogue .general-card")).to_have_count(1)
        page.get_by_role("button",name="查看国战陆逊的技能").click()
        dialog=page.get_by_role("dialog")
        expect(dialog.get_by_text("度势",exact=True)).to_be_visible()
        expect(dialog).to_contain_text("1.5 阴阳鱼")
        expect(dialog.get_by_role("link",name="游卡国战武将图鉴")).to_have_attribute("href","https://guozhan.sanguosha.com/prince_brand/")
        dialog.get_by_role("button",name="关闭",exact=True).click()
        page.get_by_role("button",name="全势力",exact=True).click()
        search.fill("乐进")
        page.get_by_role("button",name="查看国战乐进的技能").click()
        expect(dialog.get_by_text("骁果",exact=True)).to_be_visible()
        dialog.locator('[data-hero-seal="乐进"]').evaluate('img => img.decode()')
        dialog.get_by_role("button",name="关闭",exact=True).click()
        select.select_option("standard")
        search.fill("陆逊")
        page.get_by_role("button",name="查看陆逊的技能",exact=True).click()
        expect(dialog.get_by_text("连营",exact=True)).to_be_visible()
        expect(dialog.get_by_text("度势",exact=True)).to_have_count(0)
        dialog.get_by_role("button",name="关闭",exact=True).click()
        search.fill("")
        select.select_option("thunder")
        page.get_by_role('button',name='查看陆抗的技能').click()
        dialog=page.get_by_role('dialog')
        expect(dialog.get_by_text('决堰',exact=True)).to_be_visible()
        mark=dialog.locator('[data-hero-seal="陆抗"]')
        mark.evaluate('img => img.decode()')
        assert mark.evaluate('img => img.currentSrc.startsWith("data:image/svg+xml,") && img.naturalWidth > 0')
        dialog.get_by_role("button",name="关闭",exact=True).click()
        page.get_by_role("button",name="减少动态效果").click()
        expect(page.locator('.reduce-motion')).to_be_attached()
        expect(page.locator('.general-card [data-hero-seal="陆抗"]')).to_be_visible()
        page.get_by_role("button",name="规则手册",exact=True).click()
        page.get_by_role("button",name="技能衍生牌",exact=True).click()
        for name in ('火攻','铁索连环','兵粮寸断','酒'):
            page.get_by_role('button',name='查看'+name+'的牌面与效果').click()
            expect(page.get_by_role('dialog').locator('h2')).to_have_text(name)
            page.get_by_role('dialog').locator('img').evaluate('el=>el.decode()')
            page.get_by_role('dialog').get_by_role('button',name='关闭').click()
        page.get_by_role("button",name="对战大厅",exact=True).click()
        page.get_by_role("button",name="创建房间",exact=True).click()
        modal=page.get_by_role("dialog")
        modal.locator("input[name=ruleset][value=expansion]").check()
        modal.get_by_label("扩展武将池").select_option("expansion")
        modal.get_by_label("模型记忆视角").select_option("omniscient")
        modal.locator('input[required]').first.fill("竹影")
        with page.expect_response(lambda r:r.url.endswith('/api/table') and r.request.post_data_json.get('op')=='create') as response:
            modal.locator('button[type=submit]').click()
        r=response.value.json()['room']
        try:
            assert r['ruleset']=='expansion' and r['agentVision']=='omniscient'
            expect(page.get_by_role('heading',name='房间准备')).to_be_visible()
            page.reload(wait_until='networkidle')
            expect(page.get_by_role('heading',name='房间准备')).to_be_visible()
            assert not errors,errors
        finally:
            page.request.post(url+'/api/table',data={'op':'close','code':r['code']})
        browser.close()
    print('131 identity heroes and 60 kingdom heroes, deck filters, distinct skills, sources, decoded seals, reduced motion and room reconnection passed.')

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument('url');main(parser.parse_args().url.rstrip('/'))
