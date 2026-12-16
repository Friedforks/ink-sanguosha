

<!-- generated: mobile-official-catalogue -->

# 三国杀移动版官方武将图鉴全量盘点

## 2026 年 12 月 12 日官方复查

按多伦多当地日期复查，官网总表 ID 集合与下方快照相同。新版逐模式数据见[官方事实表](mobile-official-facts.json)和[逐将验收](mobile-coverage.md)。下方原始快照保留首次采集时间与技能导航顺序，`skill_names` 只取详情页第一组技能，国战须使用事实表中的 `skills.kingdoms`。

- 593 个官方 ID 中，591 个取得官方接口的势力、生命值、性别和身份技能名。身份技能共 1,182 项。性别字段 1 为男、2 为女。`life` 仅用于身份版，国战阴阳鱼需独立依据。[官方总表](https://www.sanguosha.cn/pc/hero-list.html) · [官方接口示例](https://www.sanguosha.cn/api/generals/185)
- 国战共 116 个版本、167 个技能条目，48 个版本的技能列表与身份不同。对照独立的国战导航后发现 18 个国战版本仅 PC 页面列出，移动接口只有身份技能。这 18 个页面均再次在线读取，记录 `kingdomsSource=pc` 和 `kingdoms_label_conflict`，待核范围只涉及国战。[界·伊籍详情](https://www.sanguosha.cn/pc/hero-detail-257.html) · [对应移动接口](https://www.sanguosha.cn/api/generals/257)
- 朱绩（653）、马腾（659）的 PC 详情和移动接口均再次返回 HTTP 500。两则上线公告可确认人物，但无法补齐对应 ID 的完整规则，仍保留缺口。[朱绩公告](https://www.sanguosha.cn/pc/news-detail-2285.html) · [马腾公告](https://www.sanguosha.cn/pc/news-detail-2308.html)
- 魔曹植（698）的详情标示身份模式与魔势力。移动接口给出 3 体力、男。玩法适配另行验收。[官方详情](https://www.sanguosha.cn/index.php/pc/hero-detail-698.html)

运行 `node scripts/update-mobile-facts.mjs --refresh --cache <独立临时目录>` 获取公开事实，再运行 `node scripts/update-mobile-facts.mjs --cache <同一目录> --write` 更新事实表。若保留了原始官网详情缓存，可加 `--pages <含数字编号.html的目录>` 逐页复核导航。每轮刷新使用新临时目录，失败时复用该轮目录续传。录入范围仅含结构化字段和来源，不存储技能原文或图片。

### 国战版本与体力依据

[2025 年 9 月的标准场公告](https://www.sanguosha.cn/pc/news-detail-2152.html)公布了 60 名武将。按姓名、势力和模式逐一查找，图鉴国战栏能对应其中 49 名。曹仁、徐晃、赵云、魏延、吕蒙、黄盖、周瑜、陆逊、周泰及袁绍缺少独立国战标签，马腾的详情读取失败。这 11 名的身份记录不作国战依据。后续[临时加入的八将](https://www.sanguosha.cn/pc/news-detail-2187.html)、[君主玩法](https://www.sanguosha.cn/pc/news-detail-2354.html)及[君武将替换](https://www.sanguosha.cn/pc/news-detail-2387.html)另有时间和规则限制。

国战单将体力仅按明确写出阴阳鱼或体力值的对应版本记录。夏侯惇的身份接口为 4，标准国战公告明确改到 2.5。图鉴[马岱](https://www.sanguosha.cn/pc/hero-detail-138.html)和[戏志才](https://www.sanguosha.cn/pc/hero-detail-215.html)的第二栏分别列出马术和天妒，无法据此确定体力或标准场资格。[公告对照表](mobile-kingdom-notices.json)逐条区分国战图鉴冲突、明确体力以及只有姓名未绑定国战 ID 的公告。更新公告的技能名仅反映该次调整内容。

官网攻略中心还有 2020 年的历史体力记录，包括[刘备、张飞和黄月英](https://www.sanguosha.cn/pc/guide-info-131.html)、[甄姬和郭嘉](https://www.sanguosha.cn/pc/guide-info-132.html)、[孙尚香](https://www.sanguosha.cn/pc/guide-info-91.html)及[甘夫人和糜夫人](https://www.sanguosha.cn/pc/guide-info-90.html)。当时的攻略早于 2025 年标准场，并且个别技能描述有差异，因此仅作历史索引，不用于确认现行体力或放行版本。

### 2026 年 12 月 14 日国战标准场复核

对照[官方标准场调整公告](https://www.sanguosha.cn/pc/news-detail-2152.html)和图鉴国战栏，关羽（2）、黄月英（7）、许褚（19）采用公告新版。[规则索引](README.md#移动版国战标准场的版本选择)保留差异说明。这三将的现行单将体力仍只有项目依据。其余 15 项公告差异、18 项国战标签冲突继续单列，详见[公告对照表](mobile-kingdom-notices.json)和[逐将验收表](mobile-coverage.md)。身份版本的臧霸（321）已独立核对，国战版仍待核。

## 原始 PC 快照

数据文件：[mobile-official-catalogue.json](mobile-official-catalogue.json)

- 来源：官方总表 <https://www.sanguosha.cn/pc/hero-list.html>，详情页固定路径 `https://www.sanguosha.cn/pc/hero-detail-{id}.html`
- 采集日期：2026-12-11T08:03:55+08:00
- 范围：总表列出的 593 个唯一详情 ID；每个 ID 独立成条，不按名称合并，不推断上线。

## 计数

| 项目 | 数量 |
| --- | ---: |
| 唯一详情 ID | 593 |
| 成功读取详情页 | 591 |
| 名称/势力/模式/技能名齐全 | 591 |
| 官方多模式标签记录 | 116 |
| 技能名条目 | 1182（去重 887） |
| 同精确名称分组 | 5 组 |

势力计数：蜀 125、吴 126、魏 157、群 162、神 20、魔 1

## 抽样检查

- **官方双标签**：116 条记录同时带多个模式标签。例：刘备（身份+国战，ID 1）；关羽（身份+国战，ID 2）；张飞（身份+国战，ID 3）；诸葛亮（身份+国战，ID 4）；马超（身份+国战，ID 6）。
- **同名不同记录**：按精确名称分组 5 组，均未合并；其中模式标签不同 5 组、技能名不同 5 组。例：吕范 → ID 327[身份+国战]、ID 450[身份]；孔融 → ID 316[身份+国战]、ID 335[身份]；糜夫人 → ID 322[身份+国战]、ID 405[身份]；蒋钦 → ID 325[身份+国战]、ID 430[身份]；陈武董袭 → ID 323[身份+国战]、ID 423[身份]。
  技能名差异按页面原文保留，例如 孔融：ID 316 名士/礼让；ID 335 名仕/礼让。
- **技能名/页面结构**：技能名逐页取自技能导航；缺技能导航 0 页、缺武将介绍 0 页、缺玩法块 0 页。总表名与详情页名不一致 0 条。

## 缺口与不能确认字段

- 未取得详情页：ID 653（朱绩，HTTP_500）；ID 659（马腾，HTTP_500）。又通过官网移动版图鉴实际使用的 `/api/generals/653`、`/api/generals/659` 匿名复核，两个接口也均返回 HTTP 500。未使用第三方数据补齐。其余 591 页的名称、势力、模式标签与技能名均解析成功。
- 总表未给 ID 698（魔曹植）分配五势力分页；其势力“魔”仅来自详情页直接标注，未由名称推断。
- 官网技能导航存在页内重复技能名，按原样保留未去重：ID 429 蒋琬·改（镇庭）；ID 637 崔芙（褽装）。
- 不同名称页面出现完全相同的技能名集合：ID 650 星·法正、ID 651 阳球 均为 藏铗/堕洄/跃渊。是否为官网录入问题无法确认，按页面原样保留。
- 未采集上线时间、获取方式、完整技能牌文或武将传记；模式仅保留官方显式标签，缺失不补。

## 采集方式

仅访问 `www.sanguosha.cn` 的固定总表与详情路径；并发不超过 3，单请求超时 25 秒，遇 429/5xx 退避重试，连续失败即停止请求并保留缺口。原始页面仅作为系统临时缓存，未写入仓库，未运行或改动产品服务。

