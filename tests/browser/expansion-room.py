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
                "fame2011":11,"fame2011Jie":7,"fame2012":12,"breakthrough":21,"sp":2}
        for pack, count in counts.items():
            select.select_option(pack)
            expect(page.locator(".catalogue .general-card")).to_have_count(count)
        select.select_option("fame2011Jie")
        dialog=page.get_by_role("dialog")
        for name, skill, official in [
            ("界于禁","节钺",363),("界曹植","成章",364),("界法正","眩惑",134),
            ("界凌统","旋风",365),("界吴国太","甘露",357),("界徐盛","破军",356),("界高顺","禁酒",358),
        ]:
            page.get_by_role("button",name="查看"+name+"的技能",exact=True).click()
            expect(dialog.get_by_role("heading",name=name,exact=True)).to_be_visible()
            expect(dialog.get_by_role("heading",name=skill,exact=True)).to_be_visible()
            expect(dialog).to_contain_text("身份 · 界一将成名2011")
            expect(dialog.get_by_role("link",name="移动版身份场武将图鉴")).to_have_attribute(
                "href","https://www.sanguosha.cn/index.php/pc/hero-detail-"+str(official)+".html")
            dialog.locator("[data-hero-seal='"+name+"']").evaluate("img => img.decode()")
            if name=="界徐盛":
                expect(dialog).to_contain_text("伤害加一")
            dialog.get_by_role("button",name="关闭",exact=True).click()
        select.select_option("fame2011")
        page.get_by_role("button",name="查看徐盛的技能",exact=True).click()
        expect(dialog.get_by_role("heading",name="破军",exact=True)).to_be_visible()
        expect(dialog).not_to_contain_text("伤害加一")
        dialog.get_by_role("button",name="关闭",exact=True).click()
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
        page.get_by_role("combobox",name="侧栏动画效果").select_option("reduce")
        expect(page.locator('.reduce-motion')).to_be_attached()
        expect(page.locator('.general-card [data-hero-seal="陆抗"]')).to_be_visible()
        page.get_by_role("button",name="规则手册",exact=True).click()
        expect(page.get_by_role("button",name="卡牌",exact=True)).to_have_attribute("aria-pressed","true")
        cards=page.get_by_label("搜索卡牌或转化技能")
        source=page.get_by_label("筛选卡牌来源")
        expect(page.get_by_role("button",name="查看知己知彼的牌面与效果")).to_be_attached()
        source.select_option(label="经典身份（含军争）")
        for name in ("白银狮子","杀","决斗"):
            expect(page.get_by_role("button",name="查看"+name+"的牌面与效果")).to_be_attached()
        for name in ("知己知彼","以逸待劳"):
            expect(page.get_by_role("button",name="查看"+name+"的牌面与效果")).to_have_count(0)
        source.select_option("军争篇")
        for name, count in [("藤甲",2),("雷杀",9),("火杀",5),("白银狮子",1)]:
            cards.fill("白鹰狮子" if name=="白银狮子" else name)
            if name=="白银狮子":
                expect(page.locator(".gallery-card")).to_have_count(1)
            page.get_by_role("button",name="查看"+name+"的牌面与效果").click()
            expect(dialog.get_by_text("实体牌来源",exact=True)).to_be_visible()
            expect(dialog).to_contain_text("军争篇 "+str(count)+" 张")
            if name in ("藤甲","白银狮子"):
                expect(dialog.get_by_text("技能转化与视为使用",exact=True)).to_have_count(0)
            dialog.get_by_role("button",name="关闭").click()
        cards.fill("度势")
        source.select_option("技能衍生")
        page.get_by_role("button",name="查看以逸待劳的牌面与效果").click()
        expect(dialog).to_contain_text("国战 · 陆逊 · 度势")
        dialog.get_by_role("button",name="关闭").click()
        cards.fill("")
        page.get_by_role("button",name="技能衍生牌",exact=True).click()
        expect(page.get_by_role("button",name="查看藤甲的牌面与效果")).to_have_count(0)
        for query,name,skill in [("急袭","顺手牵羊","急袭（凿险觉醒）"),("武神","杀","神关羽 · 武神"),
                                 ("双刃","杀","国战 · 纪灵 · 双刃"),("利驭","决斗","界吕布 · 利驭"),
                                 ("八阵","闪","身份 / 国战 · 卧龙诸葛亮 · 八阵")]:
            cards.fill(query)
            page.get_by_role("button",name="查看"+name+"的牌面与效果").click()
            expect(dialog).to_contain_text(skill)
            dialog.get_by_role("button",name="关闭").click()
        cards.fill("")
        for name, skill in [('火攻','卧龙诸葛亮 · 火计'),('铁索连环','庞统 · 连环'),('兵粮寸断','徐晃 · 断粮'),('酒','董卓 · 酒池')]:
            page.get_by_role('button',name='查看'+name+'的牌面与效果').click()
            expect(page.get_by_role('dialog').locator('h2')).to_have_text(name)
            expect(dialog).to_contain_text(skill)
            page.get_by_role('dialog').locator('img').evaluate('el=>el.decode()')
            page.get_by_role('dialog').get_by_role('button',name='关闭').click()
        page.get_by_role("button",name="对战大厅",exact=True).click()
        page.get_by_role("button",name="创建房间",exact=True).click()
        modal=page.get_by_role("dialog")
        modal.locator("input[name=ruleset][value=expansion]").check()
        expect(modal.get_by_label("扩展武将池").locator("option[value=expansion]")).to_be_attached()
        modal.get_by_label("扩展武将池").select_option("fame2011Jie")
        modal.get_by_label("模型记忆视角").select_option("omniscient")
        modal.locator('input[required]').first.fill("竹影")
        with page.expect_response(lambda r:r.url.endswith('/api/table') and r.request.post_data_json.get('op')=='create') as response:
            modal.locator('button[type=submit]').click()
        r=response.value.json()['room']
        try:
            assert r['ruleset']=='fame2011Jie' and r['agentVision']=='omniscient'
            expect(page.get_by_role('heading',name='房间准备')).to_be_visible()
            page.reload(wait_until='networkidle')
            expect(page.get_by_role('heading',name='房间准备')).to_be_visible()
            assert not errors,errors
        finally:
            page.request.post(url+'/api/table',data={'op':'close','code':r['code']})
        browser.close()
    print('PASS 138 identity and 60 kingdom heroes, seven mobile limit-break sources, base and limit Xu Sheng, card-pack counts, decoded seals, reduced motion and room reconnection.')

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument('url');main(parser.parse_args().url.rstrip('/'))
