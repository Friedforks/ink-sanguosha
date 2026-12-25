# 移动版逐将与逐技能验收

以[官网总表](https://www.sanguosha.cn/pc/hero-list.html)的 593 个 ID 为基准。身份、国战和单挑专属分开核对。单挑专属按[上篇](https://www.sanguosha.cn/pc/guide-info-37.html)、[下篇](https://www.sanguosha.cn/pc/guide-info-38.html)与[韩遂攻略](https://www.sanguosha.cn/pc/guide-info-50.html)区分，保留图鉴原始身份编号。另有 2 个 ID 缺少玩法证据。数据采集截至 2026-12-24T03:34:55.501Z。

| 模式 | 版本 | 可选 | 未接入 | 待核来源 | 可选但有差异 | 满 10 局 | 已登记技能 / 总条目 | 观察到技能事件 | 定向引擎通过 | 房间定向通过 | Flash 抽检通过 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 身份／军八 | 588 | 547 | 39 | 2 | 0 | 547 | 1073 / 1175 | 1012 | 1073 | 1 | 89 |
| 国战 | 116 | 69 | 29 | 18 | 0 | 69 | 114 / 176 | 109 | 114 | 0 | 4 |
| 单挑擂台专属 | 3 | 3 | 0 | 0 | 0 | 3 | 6 / 6 | 6 | 6 | 0 | 0 |

可选指本地手杀池。逐技能记录、经典版映射、来源及冲突原因见[完整 JSON](mobile-coverage.json)。

整局列统计实际登场的已结束牌局。技能后的数字统计能唯一归属的公开技能事件，0 表示未观察到，— 表示缺少可用统计。被动技能可能没有公开事件。定向栏只采纳能精确关联模式、官方 ID 和技能名的测试结果。未核指缺少这种证据。

运行 `node --import tsx scripts/mobile-coverage.ts --write` 重新生成。引擎指纹变化后需重跑整局统计。用 `node --import tsx scripts/simulate-mobile.ts --case <样局编号>` 可复现该武将登场的一局。

[单挑专属整局回归](mobile-duel-simulation.json)独立记录 110 局。样局编号为种子，运行 `node --import tsx scripts/simulate-mobile-duel.ts --seed <编号> --games 1` 复现。偶数种子优先在已知候选中选新将，对局决策使用墨阵 V16。

[整局回归](mobile-simulation.json)共完成 20000 局，其中手杀 10000 局、经典 10000 局。失败 0 局。下表只关联手杀对局。

[定向测试记录](mobile-checks.json)按技能分别列出引擎和房间结果。

[Flash 抽检](mobile-samples.json)计入可选池的样本中，通过 93 个技能，未通过 1 个技能。抽检只衡量模型的选项判断。

[蒋琬·改](https://www.sanguosha.cn/pc/hero-detail-429.html) 的相关形态仅按一项技能计算。镇庭的两个印刷栏对应同一技能。尽瘁未令武将失去体力时，移除镇庭的背水选项。

[星·法正](https://www.sanguosha.cn/pc/hero-detail-650.html) 的相关形态仅按一项技能计算。官网 #650 传记明确提及跃渊，特点与藏铗、堕洄相符。#651 同组技能存在冲突，另行待核。

## 整局日志中没有观察到公开事件的技能

部分锁定技直接改变合法选项，不产生单独的发动记录。以下清单便于补充场景测试。

### 身份／军八（61 项）

每个可选版本至少出场 54 局。

陆逊「谦逊」、贾诩「帷幕」、刘禅「享乐」、左慈「化身」、SP公孙瓒「义从」、SP马超「追击」、SP贾诩「缜略」、夏侯霸「豹变」、大乔小乔「落雁」、丁奉「短兵」、曹植「落英」、法正「恩怨」、王异「秘计」、刘表「宗室」、钟会「权计」、神诸葛亮「七星」、神曹操「飞影」、神司马懿「忍戒」、袁术「同疾」、界·赵云「涯角」、SP徐庶「诛害」、界·陆逊「谦逊」、界·陆逊「连营」、界·曹操「奸雄」、界·司马懿「反馈」、界·夏侯惇「刚烈」、界·夏侯惇「清俭」、界·张辽「突袭」、界·郭嘉「遗计」、李典「恂恂」、李典「忘隙」、公孙瓒「趫猛」、公孙瓒「义从」、关索「撷芳」、SP黄月英「玲珑」、贺齐「绮胄」、李严「腹鳞」、陆绩「怀橘」、许攸「寸目」、界·刘禅「享乐」、胡金定「怀子」、诸葛瞻「父荫」、陆抗「谦节」、界·曹植「落英」、界·钟会「权计」、界·公孙瓒「义从」、公孙康「据辽」、刘璋「怀璧」、谋·孙权「统业」、陈珪「诡谋」、木鹿大王「兽法」、张奋「大攻车·进击」、张奋「大攻车·守御」、友·庞统「共砺」、笮融「佛宗」、势·钟会「克昌」、势·邓艾「屯田」、势·邓艾「凿险」、神姜维「天涛」、骥·张辽「合御」、骥·乐进「合御」。

### 国战（5 项）

每个可选版本至少出场 463 局。

刘禅「享乐」、蔡文姬「断肠」、丁奉「短兵」、邹氏「祸水」、邹氏「倾城」。

### 单挑擂台专属（0 项）

每个可选版本至少出场 24 局。

## 国战版本依据

另有 4 个独立公告印次可玩，不计入官方图鉴 ID 的分母。合并后国战池共 73 个版本。

| 公告键 | 武将 | 可选 | 整局 | 定向技能 |
| --- | --- | --- | ---: | --- |
| [notice-2368-gongsunzan](https://www.sanguosha.cn/pc/news-detail-2368.html) | 公孙瓒 | 是 | 513 | 义从 通过、衡轭 通过 |
| [notice-2368-caohong](https://www.sanguosha.cn/pc/news-detail-2368.html) | 曹洪 | 是 | 527 | 鹤翼 通过 |
| [notice-2424-wuguotai](https://www.sanguosha.cn/pc/news-detail-2424.html) | 吴国太 | 是 | 496 | 补益 通过、甘露 通过 |
| [notice-2446-bianfuren](https://www.sanguosha.cn/pc/news-detail-2446.html) | 卞夫人 | 是 | 539 | 挽危 通过、约俭 通过 |

官网攻略另提供国战单将阴阳鱼数。[邓艾](https://www.sanguosha.cn/pc/guide-info-128.html) 2 鱼、[孙策](https://www.sanguosha.cn/pc/guide-info-96.html) 2 鱼、[何太后](https://www.sanguosha.cn/pc/guide-info-145.html) 1.5 鱼、[马谡](https://www.sanguosha.cn/pc/guide-info-11.html) 1.5 鱼、[荀攸](https://www.sanguosha.cn/pc/guide-info-133.html) 1.5 鱼、[界·周泰](https://www.sanguosha.cn/pc/guide-info-93.html) 2 鱼、[界·刘备](https://www.sanguosha.cn/pc/guide-info-21.html) 2 鱼、[界·周瑜](https://www.sanguosha.cn/pc/guide-info-93.html) 1.5 鱼、[界·司马懿](https://www.sanguosha.cn/pc/guide-info-129.html) 1.5 鱼、[李典](https://www.sanguosha.cn/pc/guide-info-84.html) 1.5 鱼、[界·魏延](https://www.sanguosha.cn/pc/guide-info-131.html) 2 鱼、[界·小乔](https://www.sanguosha.cn/pc/guide-info-91.html) 1.5 鱼、[蒋琬费祎](https://www.sanguosha.cn/pc/guide-info-90.html) 1.5 鱼、[陈武董袭](https://www.sanguosha.cn/pc/guide-info-92.html) 2 鱼、[吕范](https://www.sanguosha.cn/pc/guide-info-95.html) 1.5 鱼。

[标准场公布名单](https://www.sanguosha.cn/pc/news-detail-2152.html)记录 2025 年 9 月的 60 将。图鉴的国战标签用于分栏，不能据此认定标准场现役资格。
2026-12-23 复查后仍有 0 项公告差异待处理。另有 6 个公告条目无法绑定图鉴中的国战 ID，见[公告对照](mobile-kingdom-notices.json)。

官方国战公告明示的阴阳鱼数用于 6 名可选武将。夏侯惇 2.5 鱼、姜维 2 鱼、臧霸 2 鱼、糜夫人 1.5 鱼、张任 2 鱼、蒋钦 2 鱼。

缺少独立名单或公告支持的标签记录共 47 项，其中 0 项已有本地国战版本。完整记录的 kingdomEvidence 字段分列公告、标准场名单、仅图鉴及标签冲突。

官方接口的 life 只用于身份体力。[夏侯惇公告](https://www.sanguosha.cn/pc/news-detail-2152.html)明确除旧国战外为 2.5 鱼。当前可选池另有 48 将沿用本地国战体力，尚缺移动版体力依据。马岱（138）与戏志才（215）在官网国战栏分别只列马术与天妒，两人的国战体力均保留待核。

| ID | 武将 | 公告 | 改动 |
| ---: | --- | --- | --- |
| 2 | 关羽 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 图鉴旧版仅有红牌转杀。标准场按公告新版，保留红牌转普通杀，另使使用方块杀时不受距离限制。 |
| 7 | 黄月英 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 图鉴保留旧版的锦囊类别限制。标准场按公告新版，所有直接使用的实体锦囊均可触发集智，包括延时锦囊。转化牌和虚拟牌除外。 |
| 9 | 甘宁 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 新增首次明置时的同势力标记。标记使用参见官方规则 https://www.sanguosha.com/news/20181102_6118_0814 。 |
| 17 | 夏侯惇 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 公告明确将单将体力从 2 调整为 2.5。 |
| 19 | 许褚 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 图鉴仍沿用少摸一张的旧版。标准场按公告新版，在摸牌阶段结束时可弃一张牌，使本回合使用杀或决斗对目标造成的伤害增加一点。 |
| 26 | 黄忠 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 新增乘势伤害加成，沿用项目中双条件满足的判定。 |
| 28 | 夏侯渊 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 跳过出牌阶段时不再要求弃装备。 |
| 34 | 典韦 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 自身代价从失去体力改为对自己造成伤害。 |
| 43 | 曹丕 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 图鉴国战栏只列行殇。公告明确补充放逐，翻面在摸牌前结算。 |
| 52 | 姜维 | [2026-08-28](https://www.sanguosha.cn/pc/news-detail-2368.html) | 图鉴列挑衅，公告补充主将阵法技天覆。 |
| 82 | 乐进 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 对方弃装备时乐进摸牌，与现行图鉴一致。 |
| 87 | 丁奉 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 改至出牌阶段开始，无弃牌代价。 |
| 88 | 潘凤 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 增加获得牌的选择并调整可选区域。 |
| 308 | 界·魏延 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 攻略 131 明确国战魏延改为界魏延，公告 2152 的改前效果与该攻略一致。采用公告改后按一次伤害触发，不再按伤害点数重复。 |
| 314 | 甘夫人 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 调整目标阵营并增加一次失去多张牌的触发条件。 |
| 317 | 纪灵 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 未赢拼点时改为限制对其他人用牌。 |
| 318 | 田丰 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 友方死亡时增加弃掉全部手牌的选择。 |
| 321 | 臧霸 | [2026-12-03](https://www.sanguosha.cn/pc/news-detail-2446.html) | 改为属性伤害后解除连环时发动。 |
| 322 | 糜夫人 | [2026-12-03](https://www.sanguosha.cn/pc/news-detail-2446.html) | 调整摸牌顺序及勇决的发动条件。 |
| 324 | 张任 | [2026-08-28](https://www.sanguosha.cn/pc/news-detail-2368.html) | 重制伤害后和围攻时的两项技能。乘势沿用项目中双条件满足的判定。 |
| 325 | 蒋钦 | [2026-08-28](https://www.sanguosha.cn/pc/news-detail-2368.html) | 调整红色杀及围攻时的响应条件。参照 https://sanguosha.com/news/20161009_2668_2019 的队列及围攻判定，已移除阵法召唤。 |

## 身份／军八

| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 1 | [刘备](https://www.sanguosha.cn/pc/hero-detail-1.html) | 可选 | 140 | 149 | 仁德 1591、激将 485 | 2 / 未核 / 未核 |
| 2 | [关羽](https://www.sanguosha.cn/pc/hero-detail-2.html) | 可选 | 78 | 40 | 武圣 215 | 1 / 未核 / 未核 |
| 3 | [张飞](https://www.sanguosha.cn/pc/hero-detail-3.html) | 可选 | 77 | 168 | 咆哮 104 | 1 / 未核 / 未核 |
| 4 | [诸葛亮](https://www.sanguosha.cn/pc/hero-detail-4.html) | 可选 | 80 | 74 | 观星 362、空城 1 | 2 / 未核 / 未核 |
| 5 | [赵云](https://www.sanguosha.cn/pc/hero-detail-5.html) | 可选 | 86 | 153 | 龙胆 234 | 1 / 未核 / 未核 |
| 6 | [马超](https://www.sanguosha.cn/pc/hero-detail-6.html) | 可选 | 83 | 122 | 马术 128、铁骑 268 | 2 / 未核 / 未核 |
| 7 | [黄月英](https://www.sanguosha.cn/pc/hero-detail-7.html) | 可选 | 90 | 164 | 集智 368、奇才 33 | 2 / 未核 / 未核 |
| 8 | [孙权](https://www.sanguosha.cn/pc/hero-detail-8.html) | 可选 | 162 | 70 | 制衡 817、救援 4 | 2 / 未核 / 未核 |
| 9 | [甘宁](https://www.sanguosha.cn/pc/hero-detail-9.html) | 可选 | 83 | 218 | 奇袭 371 | 1 / 未核 / 未核 |
| 10 | [吕蒙](https://www.sanguosha.cn/pc/hero-detail-10.html) | 可选 | 87 | 279 | 克己 47 | 1 / 未核 / 未核 |
| 11 | [黄盖](https://www.sanguosha.cn/pc/hero-detail-11.html) | 可选 | 85 | 21 | 苦肉 491 | 1 / 未核 / 未核 |
| 12 | [周瑜](https://www.sanguosha.cn/pc/hero-detail-12.html) | 可选 | 69 | 179 | 英姿 232、反间 228 | 2 / 未核 / 未核 |
| 13 | [大乔](https://www.sanguosha.cn/pc/hero-detail-13.html) | 可选 | 80 | 23 | 国色 229、流离 147 | 2 / 未核 / 未核 |
| 14 | [陆逊](https://www.sanguosha.cn/pc/hero-detail-14.html) | 可选 | 68 | 0 | 谦逊 0、连营 164 | 2 / 未核 / 未核 |
| 15 | [曹操](https://www.sanguosha.cn/pc/hero-detail-15.html) | 可选 | 130 | 195 | 奸雄 409、护驾 154 | 2 / 未核 / 未核 |
| 16 | [司马懿](https://www.sanguosha.cn/pc/hero-detail-16.html) | 可选 | 87 | 6 | 反馈 262、鬼才 360 | 2 / 未核 / 未核 |
| 17 | [夏侯惇](https://www.sanguosha.cn/pc/hero-detail-17.html) | 可选 | 78 | 41 | 刚烈 229 | 1 / 未核 / 未核 |
| 18 | [张辽](https://www.sanguosha.cn/pc/hero-detail-18.html) | 可选 | 82 | 119 | 突袭 396 | 1 / 未核 / 未核 |
| 19 | [许褚](https://www.sanguosha.cn/pc/hero-detail-19.html) | 可选 | 83 | 90 | 裸衣 337 | 1 / 未核 / 未核 |
| 20 | [郭嘉](https://www.sanguosha.cn/pc/hero-detail-20.html) | 可选 | 68 | 8 | 天妒 95、遗计 230 | 2 / 未核 / 未核 |
| 21 | [甄姬](https://www.sanguosha.cn/pc/hero-detail-21.html) | 可选 | 73 | 51 | 洛神 620、倾国 94 | 2 / 未核 / 未核 |
| 22 | [华佗](https://www.sanguosha.cn/pc/hero-detail-22.html) | 可选 | 76 | 74 | 急救 88、青囊 339 | 2 / 未核 / 未核 |
| 23 | [吕布](https://www.sanguosha.cn/pc/hero-detail-23.html) | 可选 | 62 | 295 | 无双 235 | 1 / 未核 / 未核 |
| 24 | [貂蝉](https://www.sanguosha.cn/pc/hero-detail-24.html) | 可选 | 89 | 5 | 闭月 345、离间 274 | 2 / 未核 / 未核 |
| 25 | [孙尚香](https://www.sanguosha.cn/pc/hero-detail-25.html) | 可选 | 87 | 19 | 枭姬 146、结姻 371 | 2 / 未核 / 未核 |
| 26 | [黄忠](https://www.sanguosha.cn/pc/hero-detail-26.html) | 可选 | 80 | 72 | 烈弓 173 | 1 / 未核 / 未核 |
| 27 | [魏延](https://www.sanguosha.cn/pc/hero-detail-27.html) | 可选 | 105 | 20 | 狂骨 113 | 1 / 未核 / 未核 |
| 28 | [夏侯渊](https://www.sanguosha.cn/pc/hero-detail-28.html) | 可选 | 84 | 65 | 神速 373 | 1 / 未核 / 未核 |
| 29 | [曹仁](https://www.sanguosha.cn/pc/hero-detail-29.html) | 可选 | 81 | 17 | 据守 248 | 1 / 未核 / 未核 |
| 30 | [小乔](https://www.sanguosha.cn/pc/hero-detail-30.html) | 可选 | 80 | 70 | 天香 133、红颜 81 | 2 / 未核 / 未核 |
| 31 | [周泰](https://www.sanguosha.cn/pc/hero-detail-31.html) | 可选 | 88 | 165 | 不屈 183 | 1 / 未核 / 未核 |
| 32 | [张角](https://www.sanguosha.cn/pc/hero-detail-32.html) | 可选 | 130 | 20 | 雷击 199、鬼道 444、黄天 130 | 3 / 未核 / 未核 |
| 33 | [于吉](https://www.sanguosha.cn/pc/hero-detail-33.html) | 可选 | 88 | 451 | 蛊惑 1043 | 1 / 未核 / 未核 |
| 34 | [典韦](https://www.sanguosha.cn/pc/hero-detail-34.html) | 可选 | 75 | 449 | 强袭 203 | 1 / 未核 / 未核 |
| 35 | [荀彧](https://www.sanguosha.cn/pc/hero-detail-35.html) | 可选 | 99 | 4 | 驱虎 181、节命 343 | 2 / 未核 / 未核 |
| 36 | [庞统](https://www.sanguosha.cn/pc/hero-detail-36.html) | 可选 | 87 | 39 | 连环 389、涅槃 61 | 2 / 未核 / 未核 |
| 37 | [卧龙诸葛](https://www.sanguosha.cn/pc/hero-detail-37.html) | 可选 | 81 | 67 | 八阵 189、火计 243、看破 390 | 3 / 未核 / 未核 |
| 38 | [太史慈](https://www.sanguosha.cn/pc/hero-detail-38.html) | 可选 | 81 | 196 | 天义 332 | 1 / 未核 / 未核 |
| 39 | [庞德](https://www.sanguosha.cn/pc/hero-detail-39.html) | 可选 | 69 | 67 | 马术 94、猛进 81 | 2 / 未核 / 未核 |
| 40 | [颜良文丑](https://www.sanguosha.cn/pc/hero-detail-40.html) | 可选 | 86 | 68 | 双雄 374 | 1 / 未核 / 未核 |
| 41 | [袁绍](https://www.sanguosha.cn/pc/hero-detail-41.html) | 可选 | 161 | 2 | 乱击 459、血裔 15 | 2 / 未核 / 未核 |
| 42 | [徐晃](https://www.sanguosha.cn/pc/hero-detail-42.html) | 可选 | 102 | 374 | 断粮 390 | 1 / 未核 / 未核 |
| 43 | [曹丕](https://www.sanguosha.cn/pc/hero-detail-43.html) | 可选 | 146 | 52 | 行殇 272、放逐 513、颂威 1 | 3 / 未核 / 未核 |
| 44 | [孙坚](https://www.sanguosha.cn/pc/hero-detail-44.html) | 可选 | 84 | 51 | 英魂 263 | 1 / 未核 / 未核 |
| 45 | [董卓](https://www.sanguosha.cn/pc/hero-detail-45.html) | 可选 | 144 | 101 | 酒池 365、肉林 129、崩坏 761、暴虐 8 | 4 / 未核 / 未核 |
| 46 | [祝融](https://www.sanguosha.cn/pc/hero-detail-46.html) | 可选 | 72 | 10 | 巨象 253、烈刃 62 | 2 / 未核 / 未核 |
| 47 | [孟获](https://www.sanguosha.cn/pc/hero-detail-47.html) | 可选 | 80 | 38 | 祸首 184、再起 385 | 2 / 未核 / 未核 |
| 48 | [贾诩](https://www.sanguosha.cn/pc/hero-detail-48.html) | 可选 | 90 | 72 | 完杀 140、乱武 89、帷幕 0 | 3 / 未核 / 未核 |
| 49 | [鲁肃](https://www.sanguosha.cn/pc/hero-detail-49.html) | 可选 | 102 | 26 | 好施 272、缔盟 271 | 2 / 未核 / 未核 |
| 50 | [张郃](https://www.sanguosha.cn/pc/hero-detail-50.html) | 可选 | 87 | 132 | 巧变 880 | 1 / 未核 / 未核 |
| 51 | [邓艾](https://www.sanguosha.cn/pc/hero-detail-51.html) | 可选 | 84 | 197 | 屯田 456、凿险 49 | 2 / 未核 / 未核 |
| 52 | [姜维](https://www.sanguosha.cn/pc/hero-detail-52.html) | 可选 | 78 | 52 | 挑衅 249、志继 39 | 2 / 未核 / 未核 |
| 53 | [刘禅](https://www.sanguosha.cn/pc/hero-detail-53.html) | 可选 | 80 | 39 | 享乐 0、放权 209、若愚 7 | 3 / 未核 / 未核 |
| 54 | [孙策](https://www.sanguosha.cn/pc/hero-detail-54.html) | 可选 | 136 | 42 | 激昂 460、魂姿 57、制霸 91 | 3 / 未核 / 未核 |
| 55 | [张昭张纮](https://www.sanguosha.cn/pc/hero-detail-55.html) | 可选 | 75 | 210 | 直谏 176、固政 333 | 2 / 未核 / 未核 |
| 56 | [左慈](https://www.sanguosha.cn/pc/hero-detail-56.html) | 可选 | 96 | 35 | 化身 0、新生 264 | 2 / 未核 / 未核 |
| 57 | [蔡文姬](https://www.sanguosha.cn/pc/hero-detail-57.html) | 可选 | 93 | 42 | 悲歌 506、断肠 66 | 2 / 未核 / 未核 |
| 58 | [孙茹](https://www.sanguosha.cn/pc/hero-detail-58.html) | 可选 | 72 | 49 | 影箭 310、释衅 23 | 2 / 未核 / 未核 |
| 59 | [凌操](https://www.sanguosha.cn/pc/hero-detail-59.html) | 可选 | 73 | 137 | 独进 316 | 1 / 未核 / 1 |
| 60 | [伏完](https://www.sanguosha.cn/pc/hero-detail-60.html) | 可选 | 107 | 10 | 谋溃 338 | 1 / 未核 / 1 |
| 61 | [刘协](https://www.sanguosha.cn/pc/hero-detail-61.html) | 可选 | 84 | 289 | 天命 60、密诏 248 | 2 / 未核 / 未核 |
| 62 | [灵雎](https://www.sanguosha.cn/pc/hero-detail-62.html) | 可选 | 80 | 112 | 竭缘 171、焚心 18 | 2 / 未核 / 未核 |
| 63 | [界·袁术](https://www.sanguosha.cn/pc/hero-detail-63.html) | 可选 | 127 | 7 | 庸肆 1338、觊玺 57 | 2 / 未核 / 未核 |
| 64 | [SP公孙瓒](https://www.sanguosha.cn/pc/hero-detail-64.html) | 可选 | 95 | 70 | 义从 0 | 1 / 未核 / 有失败 |
| 65 | [SP孙尚香](https://www.sanguosha.cn/pc/hero-detail-65.html) | 可选 | 80 | 136 | 良助 190、返乡 50 | 2 / 未核 / 1 |
| 66 | [杨修](https://www.sanguosha.cn/pc/hero-detail-66.html) | 可选 | 79 | 2 | 啖酪 395、鸡肋 188 | 2 / 未核 / 2 |
| 67 | [SP庞德](https://www.sanguosha.cn/pc/hero-detail-67.html) | 可选 | 85 | 49 | 马术 35、决死 292 | 2 / 未核 / 未核 |
| 68 | [SP关羽](https://www.sanguosha.cn/pc/hero-detail-68.html) | 可选 | 81 | 150 | 武圣 271、单骑 37 | 2 / 未核 / 2 |
| 69 | [SP马超](https://www.sanguosha.cn/pc/hero-detail-69.html) | 可选 | 87 | 35 | 追击 0、誓仇 117 | 2 / 未核 / 未核 |
| 70 | [SP赵云](https://www.sanguosha.cn/pc/hero-detail-70.html) | 可选 | 75 | 50 | 龙胆 192、冲阵 145 | 2 / 未核 / 2 |
| 71 | [SP貂蝉](https://www.sanguosha.cn/pc/hero-detail-71.html) | 可选 | 92 | 290 | 离魂 173、闭月 179 | 2 / 未核 / 2 |
| 72 | [SP贾诩](https://www.sanguosha.cn/pc/hero-detail-72.html) | 可选 | 122 | 1 | 缜略 0、间书 118、拥嫡 122 | 3 / 未核 / 未核 |
| 73 | [SP曹仁](https://www.sanguosha.cn/pc/hero-detail-73.html) | 可选 | 76 | 49 | 伪溃 222、励战 418 | 2 / 未核 / 未核 |
| 74 | [SP蔡文姬](https://www.sanguosha.cn/pc/hero-detail-74.html) | 可选 | 62 | 378 | 陈情 159、默识 159 | 2 / 未核 / 未核 |
| 75 | [陈琳](https://www.sanguosha.cn/pc/hero-detail-75.html) | 可选 | 81 | 436 | 笔伐 200、颂词 509 | 2 / 未核 / 未核 |
| 76 | [曹洪](https://www.sanguosha.cn/pc/hero-detail-76.html) | 可选 | 76 | 84 | 援护 154 | 1 / 未核 / 1 |
| 77 | [关银屏](https://www.sanguosha.cn/pc/hero-detail-77.html) | 可选 | 91 | 167 | 雪恨 391、虎啸 242、武继 87 | 3 / 未核 / 未核 |
| 78 | [夏侯霸](https://www.sanguosha.cn/pc/hero-detail-78.html) | 可选 | 83 | 161 | 豹变 0 | 1 / 未核 / 1 |
| 79 | [大乔小乔](https://www.sanguosha.cn/pc/hero-detail-79.html) | 可选 | 78 | 176 | 星舞 206、落雁 0 | 2 / 未核 / 未核 |
| 80 | [诸葛恪](https://www.sanguosha.cn/pc/hero-detail-80.html) | 可选 | 92 | 4 | 傲才 504、黩武 273 | 2 / 未核 / 1 |
| 81 | [张宝](https://www.sanguosha.cn/pc/hero-detail-81.html) | 可选 | 85 | 20 | 咒缚 419、影兵 182 | 2 / 未核 / 1 |
| 82 | [乐进](https://www.sanguosha.cn/pc/hero-detail-82.html) | 可选 | 80 | 128 | 骁果 435 | 1 / 未核 / 1 |
| 83 | [曹昂](https://www.sanguosha.cn/pc/hero-detail-83.html) | 可选 | 73 | 177 | 慷忾 703 | 1 / 未核 / 未核 |
| 84 | [诸葛瑾](https://www.sanguosha.cn/pc/hero-detail-84.html) | 可选 | 75 | 138 | 缓释 273、弘援 232、明哲 237 | 3 / 未核 / 2 |
| 85 | [张星彩](https://www.sanguosha.cn/pc/hero-detail-85.html) | 可选 | 85 | 21 | 甚贤 1015、枪舞 397 | 2 / 未核 / 未核 |
| 86 | [祖茂](https://www.sanguosha.cn/pc/hero-detail-86.html) | 可选 | 90 | 117 | 引兵 196、绝地 111 | 2 / 未核 / 未核 |
| 87 | [丁奉](https://www.sanguosha.cn/pc/hero-detail-87.html) | 可选 | 97 | 21 | 短兵 0、奋迅 340 | 2 / 未核 / 未核 |
| 88 | [潘凤](https://www.sanguosha.cn/pc/hero-detail-88.html) | 可选 | 78 | 273 | 狂斧 33 | 1 / 未核 / 未核 |
| 89 | [马良](https://www.sanguosha.cn/pc/hero-detail-89.html) | 可选 | 71 | 5 | 自书 552、应援 501 | 2 / 未核 / 1 |
| 90 | [诸葛诞](https://www.sanguosha.cn/pc/hero-detail-90.html) | 可选 | 109 | 7 | 功獒 292、举义 64 | 2 / 未核 / 2 |
| 91 | [程昱](https://www.sanguosha.cn/pc/hero-detail-91.html) | 可选 | 81 | 134 | 设伏 407、贲育 195 | 2 / 未核 / 2 |
| 92 | [何太后](https://www.sanguosha.cn/pc/hero-detail-92.html) | 可选 | 89 | 35 | 鸩毒 497、戚乱 39 | 2 / 未核 / 1 |
| 93 | [留赞](https://www.sanguosha.cn/pc/hero-detail-93.html) | 可选 | 70 | 242 | 奋音 387 | 1 / 未核 / 1 |
| 94 | [李丰](https://www.sanguosha.cn/pc/hero-detail-94.html) | 可选 | 93 | 121 | 屯储 222、输粮 630 | 2 / 未核 / 2 |
| 95 | [朱灵](https://www.sanguosha.cn/pc/hero-detail-95.html) | 可选 | 84 | 163 | 战意 303 | 1 / 未核 / 未核 |
| 96 | [孙鲁育](https://www.sanguosha.cn/pc/hero-detail-96.html) | 可选 | 83 | 58 | 穆穆 242、魅步 423 | 2 / 未核 / 未核 |
| 97 | [文聘](https://www.sanguosha.cn/pc/hero-detail-97.html) | 可选 | 79 | 65 | 镇卫 340 | 1 / 未核 / 未核 |
| 98 | [孙皓](https://www.sanguosha.cn/pc/hero-detail-98.html) | 可选 | 149 | 3 | 残蚀 616、仇海 289、归命 358 | 3 / 未核 / 未核 |
| 99 | [SP姜维](https://www.sanguosha.cn/pc/hero-detail-99.html) | 可选 | 83 | 233 | 困奋 318、逢亮 73 | 2 / 未核 / 2 |
| 100 | [兀突骨](https://www.sanguosha.cn/pc/hero-detail-100.html) | 可选 | 88 | 21 | 燃殇 216、悍勇 10 | 2 / 未核 / 2 |
| 101 | [曹植](https://www.sanguosha.cn/pc/hero-detail-101.html) | 可选 | 85 | 194 | 落英 0、酒诗 390 | 2 / 未核 / 未核 |
| 102 | [高顺](https://www.sanguosha.cn/pc/hero-detail-102.html) | 可选 | 81 | 85 | 陷阵 267、禁酒 12 | 2 / 未核 / 未核 |
| 103 | [陈宫](https://www.sanguosha.cn/pc/hero-detail-103.html) | 可选 | 100 | 10 | 明策 282、智迟 81 | 2 / 未核 / 未核 |
| 104 | [法正](https://www.sanguosha.cn/pc/hero-detail-104.html) | 可选 | 76 | 26 | 恩怨 0、眩惑 140 | 2 / 未核 / 未核 |
| 105 | [凌统](https://www.sanguosha.cn/pc/hero-detail-105.html) | 可选 | 86 | 116 | 旋风 314 | 1 / 未核 / 未核 |
| 106 | [马谡](https://www.sanguosha.cn/pc/hero-detail-106.html) | 可选 | 66 | 100 | 散谣 259、制蛮 419 | 2 / 未核 / 未核 |
| 107 | [吴国太](https://www.sanguosha.cn/pc/hero-detail-107.html) | 可选 | 105 | 66 | 甘露 458、补益 416 | 2 / 未核 / 未核 |
| 108 | [徐盛](https://www.sanguosha.cn/pc/hero-detail-108.html) | 可选 | 69 | 35 | 破军 357 | 1 / 未核 / 未核 |
| 109 | [于禁](https://www.sanguosha.cn/pc/hero-detail-109.html) | 可选 | 81 | 360 | 节钺 370 | 1 / 未核 / 未核 |
| 110 | [张春华](https://www.sanguosha.cn/pc/hero-detail-110.html) | 可选 | 85 | 51 | 绝情 309、伤逝 375 | 2 / 未核 / 未核 |
| 111 | [曹彰](https://www.sanguosha.cn/pc/hero-detail-111.html) | 可选 | 70 | 64 | 将驰 336 | 1 / 未核 / 未核 |
| 112 | [王异](https://www.sanguosha.cn/pc/hero-detail-112.html) | 可选 | 79 | 82 | 贞烈 367、秘计 0 | 2 / 未核 / 未核 |
| 113 | [荀攸](https://www.sanguosha.cn/pc/hero-detail-113.html) | 可选 | 82 | 154 | 奇策 227、智愚 244 | 2 / 未核 / 未核 |
| 114 | [关兴张苞](https://www.sanguosha.cn/pc/hero-detail-114.html) | 可选 | 87 | 2 | 父魂 268 | 1 / 未核 / 未核 |
| 115 | [廖化](https://www.sanguosha.cn/pc/hero-detail-115.html) | 可选 | 77 | 10 | 当先 559、伏枥 41 | 2 / 未核 / 未核 |
| 116 | [界·马岱](https://www.sanguosha.cn/pc/hero-detail-116.html) | 可选 | 73 | 66 | 马术 129、潜袭 356 | 2 / 未核 / 未核 |
| 117 | [步练师](https://www.sanguosha.cn/pc/hero-detail-117.html) | 可选 | 91 | 307 | 安恤 299、追忆 47 | 2 / 未核 / 未核 |
| 118 | [程普](https://www.sanguosha.cn/pc/hero-detail-118.html) | 可选 | 74 | 24 | 疬火 85、醇醪 159 | 2 / 未核 / 未核 |
| 119 | [韩当](https://www.sanguosha.cn/pc/hero-detail-119.html) | 可选 | 83 | 133 | 弓骑 314、解烦 81 | 2 / 未核 / 未核 |
| 120 | [界·华雄](https://www.sanguosha.cn/pc/hero-detail-120.html) | 可选 | 85 | 56 | 耀武 227 | 1 / 未核 / 未核 |
| 121 | [刘表](https://www.sanguosha.cn/pc/hero-detail-121.html) | 可选 | 86 | 274 | 自守 572、宗室 0 | 2 / 未核 / 未核 |
| 122 | [钟会](https://www.sanguosha.cn/pc/hero-detail-122.html) | 可选 | 79 | 38 | 权计 0、自立 47 | 2 / 未核 / 未核 |
| 123 | [曹冲](https://www.sanguosha.cn/pc/hero-detail-123.html) | 可选 | 86 | 184 | 称象 302、仁心 164 | 2 / 未核 / 1 |
| 124 | [郭淮](https://www.sanguosha.cn/pc/hero-detail-124.html) | 可选 | 80 | 86 | 精策 197 | 1 / 未核 / 1 |
| 125 | [满宠](https://www.sanguosha.cn/pc/hero-detail-125.html) | 可选 | 99 | 130 | 峻刑 346、御策 157 | 2 / 未核 / 2 |
| 126 | [关平](https://www.sanguosha.cn/pc/hero-detail-126.html) | 可选 | 87 | 84 | 龙吟 753 | 1 / 未核 / 1 |
| 127 | [简雍](https://www.sanguosha.cn/pc/hero-detail-127.html) | 可选 | 77 | 129 | 巧说 314、纵适 300 | 2 / 未核 / 未核 |
| 128 | [刘封](https://www.sanguosha.cn/pc/hero-detail-128.html) | 可选 | 92 | 72 | 陷嗣 345 | 1 / 未核 / 未核 |
| 129 | [潘璋马忠](https://www.sanguosha.cn/pc/hero-detail-129.html) | 可选 | 100 | 228 | 夺刀 57、暗箭 41 | 2 / 未核 / 2 |
| 130 | [虞翻](https://www.sanguosha.cn/pc/hero-detail-130.html) | 可选 | 87 | 8 | 纵玄 231、直言 370 | 2 / 未核 / 未核 |
| 131 | [朱然](https://www.sanguosha.cn/pc/hero-detail-131.html) | 可选 | 87 | 22 | 胆守 425 | 1 / 未核 / 未核 |
| 132 | [伏皇后](https://www.sanguosha.cn/pc/hero-detail-132.html) | 可选 | 81 | 18 | 惴恐 314、求援 215 | 2 / 未核 / 未核 |
| 133 | [李儒](https://www.sanguosha.cn/pc/hero-detail-133.html) | 可选 | 75 | 121 | 绝策 134、灭计 101、焚城 70 | 3 / 未核 / 1 |
| 134 | [界·法正](https://www.sanguosha.cn/pc/hero-detail-134.html) | 可选 | 75 | 19 | 恩怨 261、眩惑 211 | 2 / 未核 / 未核 |
| 135 | [徐庶](https://www.sanguosha.cn/pc/hero-detail-135.html) | 可选 | 93 | 37 | 无言 435、举荐 341 | 2 / 未核 / 未核 |
| 136 | [界·王异](https://www.sanguosha.cn/pc/hero-detail-136.html) | 可选 | 73 | 422 | 贞烈 330、秘计 94 | 2 / 未核 / 未核 |
| 137 | [界·关兴张苞](https://www.sanguosha.cn/pc/hero-detail-137.html) | 可选 | 62 | 346 | 父魂 249 | 1 / 未核 / 1 |
| 138 | [马岱](https://www.sanguosha.cn/pc/hero-detail-138.html) | 可选 | 66 | 20 | 潜袭 81、马术 92 | 2 / 未核 / 未核 |
| 139 | [神关羽](https://www.sanguosha.cn/pc/hero-detail-139.html) | 可选 | 77 | 614 | 武神 228、武魂 323 | 2 / 未核 / 未核 |
| 140 | [神吕蒙](https://www.sanguosha.cn/pc/hero-detail-140.html) | 可选 | 86 | 122 | 涉猎 340、攻心 335 | 2 / 未核 / 未核 |
| 141 | [神周瑜](https://www.sanguosha.cn/pc/hero-detail-141.html) | 可选 | 77 | 231 | 琴音 36、业炎 74 | 2 / 未核 / 未核 |
| 142 | [神诸葛亮](https://www.sanguosha.cn/pc/hero-detail-142.html) | 可选 | 85 | 24 | 七星 0、狂风 200、大雾 173 | 3 / 未核 / 未核 |
| 143 | [神曹操](https://www.sanguosha.cn/pc/hero-detail-143.html) | 可选 | 84 | 97 | 归心 156、飞影 0 | 2 / 未核 / 未核 |
| 144 | [神吕布](https://www.sanguosha.cn/pc/hero-detail-144.html) | 可选 | 78 | 64 | 狂暴 554、无谋 260、无前 236、神愤 8 | 4 / 未核 / 未核 |
| 145 | [神赵云](https://www.sanguosha.cn/pc/hero-detail-145.html) | 可选 | 80 | 49 | 绝境 258、龙魂 690 | 2 / 未核 / 未核 |
| 146 | [神司马懿](https://www.sanguosha.cn/pc/hero-detail-146.html) | 可选 | 72 | 211 | 忍戒 0、拜印 36、连破 22 | 3 / 未核 / 未核 |
| 147 | [界·周泰](https://www.sanguosha.cn/pc/hero-detail-147.html) | 可选 | 78 | 67 | 不屈 414、奋激 370 | 2 / 未核 / 未核 |
| 148 | [界·于吉](https://www.sanguosha.cn/pc/hero-detail-148.html) | 可选 | 83 | 98 | 蛊惑 673 | 1 / 未核 / 未核 |
| 149 | [界·张角](https://www.sanguosha.cn/pc/hero-detail-149.html) | 可选 | 136 | 58 | 雷击 228、鬼道 435、黄天 182 | 3 / 未核 / 未核 |
| 150 | [华雄](https://www.sanguosha.cn/pc/hero-detail-150.html) | 可选 | 85 | 68 | 耀武 74 | 1 / 未核 / 未核 |
| 151 | [袁术](https://www.sanguosha.cn/pc/hero-detail-151.html) | 可选 | 69 | 0 | 妄尊 242、同疾 0 | 2 / 未核 / 未核 |
| 152 | [界·刘备](https://www.sanguosha.cn/pc/hero-detail-152.html) | 可选 | 139 | 0 | 仁德 1237、激将 300 | 2 / 未核 / 未核 |
| 153 | [界·关羽](https://www.sanguosha.cn/pc/hero-detail-153.html) | 可选 | 79 | 85 | 武圣 256、义绝 307 | 2 / 未核 / 未核 |
| 154 | [界·张飞](https://www.sanguosha.cn/pc/hero-detail-154.html) | 可选 | 84 | 19 | 咆哮 130、替身 292 | 2 / 未核 / 未核 |
| 155 | [界·赵云](https://www.sanguosha.cn/pc/hero-detail-155.html) | 可选 | 78 | 51 | 龙胆 207、涯角 0 | 2 / 未核 / 未核 |
| 156 | [界·马超](https://www.sanguosha.cn/pc/hero-detail-156.html) | 可选 | 76 | 22 | 马术 93、铁骑 216 | 2 / 未核 / 未核 |
| 157 | [SP徐庶](https://www.sanguosha.cn/pc/hero-detail-157.html) | 可选 | 92 | 89 | 诛害 0、潜心 65 | 2 / 未核 / 未核 |
| 158 | [界·甘宁](https://www.sanguosha.cn/pc/hero-detail-158.html) | 可选 | 95 | 183 | 奇袭 476、奋威 94 | 2 / 未核 / 未核 |
| 159 | [界·吕蒙](https://www.sanguosha.cn/pc/hero-detail-159.html) | 可选 | 87 | 84 | 克己 36、勤学 25 | 2 / 未核 / 未核 |
| 160 | [界·黄盖](https://www.sanguosha.cn/pc/hero-detail-160.html) | 可选 | 82 | 181 | 苦肉 224、诈降 198 | 2 / 未核 / 未核 |
| 161 | [界·周瑜](https://www.sanguosha.cn/pc/hero-detail-161.html) | 可选 | 78 | 90 | 英姿 296、反间 254 | 2 / 未核 / 未核 |
| 162 | [界·大乔](https://www.sanguosha.cn/pc/hero-detail-162.html) | 可选 | 79 | 192 | 国色 182、流离 142 | 2 / 未核 / 未核 |
| 163 | [界·陆逊](https://www.sanguosha.cn/pc/hero-detail-163.html) | 可选 | 85 | 56 | 谦逊 0、连营 0 | 2 / 未核 / 未核 |
| 164 | [界·曹操](https://www.sanguosha.cn/pc/hero-detail-164.html) | 可选 | 127 | 57 | 奸雄 0、护驾 163 | 2 / 未核 / 未核 |
| 165 | [界·司马懿](https://www.sanguosha.cn/pc/hero-detail-165.html) | 可选 | 76 | 84 | 反馈 0、鬼才 328 | 2 / 未核 / 未核 |
| 166 | [界·夏侯惇](https://www.sanguosha.cn/pc/hero-detail-166.html) | 可选 | 79 | 369 | 刚烈 0、清俭 0 | 2 / 未核 / 未核 |
| 167 | [界·张辽](https://www.sanguosha.cn/pc/hero-detail-167.html) | 可选 | 90 | 106 | 突袭 0 | 1 / 未核 / 未核 |
| 168 | [界·许褚](https://www.sanguosha.cn/pc/hero-detail-168.html) | 可选 | 58 | 38 | 裸衣 217 | 1 / 未核 / 未核 |
| 169 | [界·郭嘉](https://www.sanguosha.cn/pc/hero-detail-169.html) | 可选 | 78 | 116 | 天妒 82、遗计 0 | 2 / 未核 / 未核 |
| 170 | [李典](https://www.sanguosha.cn/pc/hero-detail-170.html) | 可选 | 76 | 55 | 恂恂 0、忘隙 0 | 2 / 未核 / 未核 |
| 171 | [界·华佗](https://www.sanguosha.cn/pc/hero-detail-171.html) | 可选 | 81 | 34 | 急救 92、青囊 519 | 2 / 未核 / 未核 |
| 172 | [界·吕布](https://www.sanguosha.cn/pc/hero-detail-172.html) | 可选 | 77 | 339 | 无双 449、利驭 74 | 2 / 未核 / 未核 |
| 173 | [公孙瓒](https://www.sanguosha.cn/pc/hero-detail-173.html) | 可选 | 87 | 19 | 趫猛 0、义从 0 | 2 / 未核 / 未核 |
| 174 | [曹真](https://www.sanguosha.cn/pc/hero-detail-174.html) | 可选 | 83 | 9 | 司敌 400 | 1 / 未核 / 未核 |
| 175 | [韩浩史涣](https://www.sanguosha.cn/pc/hero-detail-175.html) | 可选 | 77 | 133 | 慎断 39、勇略 159 | 2 / 未核 / 未核 |
| 176 | [陈群](https://www.sanguosha.cn/pc/hero-detail-176.html) | 可选 | 78 | 17 | 定品 293、法恩 366 | 2 / 未核 / 1 |
| 177 | [吴懿](https://www.sanguosha.cn/pc/hero-detail-177.html) | 可选 | 71 | 69 | 奔袭 728 | 1 / 未核 / 1 |
| 178 | [周仓](https://www.sanguosha.cn/pc/hero-detail-178.html) | 可选 | 75 | 104 | 忠勇 73 | 1 / 未核 / 1 |
| 179 | [张松](https://www.sanguosha.cn/pc/hero-detail-179.html) | 可选 | 92 | 102 | 强识 180、献图 480 | 2 / 未核 / 未核 |
| 180 | [孙鲁班](https://www.sanguosha.cn/pc/hero-detail-180.html) | 可选 | 74 | 229 | 谮毁 174、骄矜 99 | 2 / 未核 / 未核 |
| 181 | [朱桓](https://www.sanguosha.cn/pc/hero-detail-181.html) | 可选 | 70 | 16 | 奋励 217、平寇 163 | 2 / 未核 / 未核 |
| 182 | [顾雍](https://www.sanguosha.cn/pc/hero-detail-182.html) | 可选 | 80 | 132 | 慎行 450、秉壹 127 | 2 / 未核 / 1 |
| 183 | [沮授](https://www.sanguosha.cn/pc/hero-detail-183.html) | 可选 | 71 | 97 | 渐营 201、矢北 385 | 2 / 未核 / 2 |
| 184 | [蔡夫人](https://www.sanguosha.cn/pc/hero-detail-184.html) | 可选 | 77 | 103 | 窃听 396、献州 65 | 2 / 未核 / 未核 |
| 185 | [曹叡](https://www.sanguosha.cn/pc/hero-detail-185.html) | 可选 | 142 | 55 | 恢拓 601、明鉴 467、兴衰 49 | 3 / 1 / 1 |
| 186 | [曹休](https://www.sanguosha.cn/pc/hero-detail-186.html) | 可选 | 83 | 64 | 千驹 104、倾袭 66 | 2 / 未核 / 未核 |
| 187 | [钟繇](https://www.sanguosha.cn/pc/hero-detail-187.html) | 可选 | 81 | 325 | 活墨 399、佐定 970 | 2 / 未核 / 未核 |
| 188 | [刘谌](https://www.sanguosha.cn/pc/hero-detail-188.html) | 可选 | 148 | 8 | 战绝 601、勤王 228 | 2 / 未核 / 未核 |
| 189 | [夏侯氏](https://www.sanguosha.cn/pc/hero-detail-189.html) | 可选 | 85 | 131 | 樵拾 344、燕语 605 | 2 / 未核 / 1 |
| 190 | [张嶷](https://www.sanguosha.cn/pc/hero-detail-190.html) | 可选 | 93 | 147 | 怃戎 325、矢志 17 | 2 / 未核 / 未核 |
| 191 | [孙休](https://www.sanguosha.cn/pc/hero-detail-191.html) | 可选 | 140 | 7 | 宴诛 352、兴学 1462、诏缚 56 | 3 / 未核 / 未核 |
| 192 | [朱治](https://www.sanguosha.cn/pc/hero-detail-192.html) | 可选 | 93 | 341 | 安国 319 | 1 / 未核 / 未核 |
| 193 | [全琮](https://www.sanguosha.cn/pc/hero-detail-193.html) | 可选 | 96 | 118 | 邀名 514 | 1 / 未核 / 未核 |
| 194 | [公孙渊](https://www.sanguosha.cn/pc/hero-detail-194.html) | 可选 | 78 | 467 | 怀异 582 | 1 / 未核 / 未核 |
| 195 | [郭图逢纪](https://www.sanguosha.cn/pc/hero-detail-195.html) | 可选 | 80 | 116 | 急攻 304、饰非 242 | 2 / 未核 / 未核 |
| 196 | [张鲁](https://www.sanguosha.cn/pc/hero-detail-196.html) | 可选 | 78 | 216 | 义舍 322、布施 239、米道 351 | 3 / 未核 / 未核 |
| 197 | [士燮](https://www.sanguosha.cn/pc/hero-detail-197.html) | 可选 | 72 | 87 | 避乱 290、礼下 783 | 2 / 未核 / 未核 |
| 198 | [蹋顿](https://www.sanguosha.cn/pc/hero-detail-198.html) | 可选 | 91 | 185 | 乱战 500 | 1 / 未核 / 未核 |
| 199 | [严白虎](https://www.sanguosha.cn/pc/hero-detail-199.html) | 可选 | 85 | 99 | 雉盗 175、寄篱 366 | 2 / 未核 / 未核 |
| 200 | [关索](https://www.sanguosha.cn/pc/hero-detail-200.html) | 可选 | 87 | 150 | 征南 227、撷芳 0 | 2 / 未核 / 未核 |
| 201 | [王朗](https://www.sanguosha.cn/pc/hero-detail-201.html) | 可选 | 72 | 134 | 鼓舌 235、激词 35 | 2 / 未核 / 未核 |
| 202 | [司马朗](https://www.sanguosha.cn/pc/hero-detail-202.html) | 可选 | 88 | 98 | 郡兵 898、去疾 181 | 2 / 未核 / 未核 |
| 203 | [SP黄月英](https://www.sanguosha.cn/pc/hero-detail-203.html) | 可选 | 88 | 74 | 机巧 191、玲珑 0 | 2 / 未核 / 未核 |
| 204 | [王基](https://www.sanguosha.cn/pc/hero-detail-204.html) | 可选 | 90 | 70 | 奇制 555、进趋 294 | 2 / 未核 / 未核 |
| 205 | [步骘](https://www.sanguosha.cn/pc/hero-detail-205.html) | 可选 | 80 | 120 | 弘德 280、定叛 447 | 2 / 未核 / 未核 |
| 206 | [李通](https://www.sanguosha.cn/pc/hero-detail-206.html) | 可选 | 72 | 51 | 推锋 371 | 1 / 未核 / 1 |
| 207 | [糜竺](https://www.sanguosha.cn/pc/hero-detail-207.html) | 可选 | 96 | 245 | 资援 187、巨贾 96 | 2 / 未核 / 1 |
| 208 | [董白](https://www.sanguosha.cn/pc/hero-detail-208.html) | 可选 | 91 | 147 | 连诛 295、黠慧 189 | 2 / 未核 / 未核 |
| 209 | [赵襄](https://www.sanguosha.cn/pc/hero-detail-209.html) | 可选 | 74 | 308 | 芳魂 94、扶汉 90 | 2 / 未核 / 未核 |
| 210 | [贺齐](https://www.sanguosha.cn/pc/hero-detail-210.html) | 可选 | 70 | 81 | 绮胄 0、闪袭 199 | 2 / 未核 / 未核 |
| 211 | [马忠](https://www.sanguosha.cn/pc/hero-detail-211.html) | 可选 | 86 | 131 | 抚蛮 519 | 1 / 未核 / 1 |
| 212 | [阚泽](https://www.sanguosha.cn/pc/hero-detail-212.html) | 可选 | 73 | 169 | 下书 224、宽释 259 | 2 / 未核 / 未核 |
| 213 | [王允](https://www.sanguosha.cn/pc/hero-detail-213.html) | 可选 | 72 | 122 | 连计 146、谋逞 46 | 2 / 未核 / 未核 |
| 214 | [麹义](https://www.sanguosha.cn/pc/hero-detail-214.html) | 可选 | 75 | 116 | 伏骑 672、骄恣 71 | 2 / 未核 / 2 |
| 215 | [戏志才](https://www.sanguosha.cn/pc/hero-detail-215.html) | 可选 | 67 | 112 | 天妒 371、先辅 307、筹策 666 | 3 / 未核 / 2 |
| 216 | [孙乾](https://www.sanguosha.cn/pc/hero-detail-216.html) | 可选 | 85 | 240 | 谦雅 313、说盟 218 | 2 / 未核 / 未核 |
| 217 | [郭皇后](https://www.sanguosha.cn/pc/hero-detail-217.html) | 可选 | 96 | 481 | 矫诏 527、殚心 292 | 2 / 未核 / 未核 |
| 218 | [李严](https://www.sanguosha.cn/pc/hero-detail-218.html) | 可选 | 83 | 25 | 督粮 345、腹鳞 0 | 2 / 未核 / 未核 |
| 219 | [孙登](https://www.sanguosha.cn/pc/hero-detail-219.html) | 可选 | 94 | 196 | 匡弼 748 | 1 / 未核 / 1 |
| 220 | [刘虞](https://www.sanguosha.cn/pc/hero-detail-220.html) | 可选 | 93 | 42 | 止戈 174、宗祚 197 | 2 / 未核 / 未核 |
| 221 | [岑昏](https://www.sanguosha.cn/pc/hero-detail-221.html) | 可选 | 104 | 215 | 极奢 525、链祸 2 | 2 / 未核 / 未核 |
| 222 | [孙资刘放](https://www.sanguosha.cn/pc/hero-detail-222.html) | 可选 | 92 | 34 | 瑰藻 34、讥谀 700 | 2 / 未核 / 未核 |
| 223 | [黄皓](https://www.sanguosha.cn/pc/hero-detail-223.html) | 可选 | 86 | 88 | 寝情 370、贿生 223 | 2 / 未核 / 未核 |
| 224 | [张让](https://www.sanguosha.cn/pc/hero-detail-224.html) | 可选 | 87 | 65 | 滔乱 469 | 1 / 未核 / 未核 |
| 225 | [辛宪英](https://www.sanguosha.cn/pc/hero-detail-225.html) | 可选 | 106 | 54 | 忠鉴 329、才识 737 | 2 / 未核 / 未核 |
| 226 | [吴苋](https://www.sanguosha.cn/pc/hero-detail-226.html) | 可选 | 86 | 166 | 福绵 425、怠宴 357 | 2 / 未核 / 未核 |
| 227 | [徐氏](https://www.sanguosha.cn/pc/hero-detail-227.html) | 可选 | 81 | 266 | 问卦 310、伏诛 373 | 2 / 未核 / 未核 |
| 228 | [曹节](https://www.sanguosha.cn/pc/hero-detail-228.html) | 可选 | 72 | 41 | 守玺 383、惠民 424 | 2 / 未核 / 未核 |
| 229 | [嵇康](https://www.sanguosha.cn/pc/hero-detail-229.html) | 可选 | 87 | 37 | 清弦 242、绝响 64 | 2 / 未核 / 未核 |
| 230 | [秦宓](https://www.sanguosha.cn/pc/hero-detail-230.html) | 可选 | 88 | 39 | 谏征 191、专对 270、天辩 101 | 3 / 未核 / 2 |
| 231 | [薛综](https://www.sanguosha.cn/pc/hero-detail-231.html) | 可选 | 79 | 33 | 复难 141、诫训 320 | 2 / 未核 / 未核 |
| 232 | [蔡邕](https://www.sanguosha.cn/pc/hero-detail-232.html) | 可选 | 85 | 151 | 辟撰 342、通博 343 | 2 / 未核 / 2 |
| 233 | [界·黄月英](https://www.sanguosha.cn/pc/hero-detail-233.html) | 可选 | 68 | 164 | 集智 317、奇才 32 | 2 / 未核 / 未核 |
| 234 | [界·诸葛亮](https://www.sanguosha.cn/pc/hero-detail-234.html) | 可选 | 95 | 53 | 观星 409、空城 1 | 2 / 未核 / 1 |
| 235 | [界·孙权](https://www.sanguosha.cn/pc/hero-detail-235.html) | 可选 | 132 | 54 | 制衡 714、救援 8 | 2 / 未核 / 未核 |
| 236 | [界·孙尚香](https://www.sanguosha.cn/pc/hero-detail-236.html) | 可选 | 85 | 227 | 结姻 330、枭姬 146 | 2 / 未核 / 未核 |
| 237 | [界·甄姬](https://www.sanguosha.cn/pc/hero-detail-237.html) | 可选 | 77 | 3 | 洛神 641、倾国 91 | 2 / 未核 / 未核 |
| 238 | [界·貂蝉](https://www.sanguosha.cn/pc/hero-detail-238.html) | 可选 | 98 | 18 | 离间 286、闭月 294 | 2 / 未核 / 未核 |
| 239 | [刘焉](https://www.sanguosha.cn/pc/hero-detail-239.html) | 可选 | 86 | 138 | 图射 257、立牧 182 | 2 / 未核 / 1 |
| 240 | [潘濬](https://www.sanguosha.cn/pc/hero-detail-240.html) | 可选 | 82 | 21 | 观微 86、公清 37 | 2 / 未核 / 未核 |
| 241 | [赵统赵广](https://www.sanguosha.cn/pc/hero-detail-241.html) | 可选 | 81 | 384 | 翊赞 545、龙渊 62 | 2 / 未核 / 未核 |
| 242 | [董允](https://www.sanguosha.cn/pc/hero-detail-242.html) | 可选 | 94 | 424 | 秉正 312、舍宴 618 | 2 / 未核 / 未核 |
| 243 | [吕虔](https://www.sanguosha.cn/pc/hero-detail-243.html) | 可选 | 79 | 37 | 威虏 185、赠刀 66 | 2 / 未核 / 未核 |
| 244 | [sp庞统](https://www.sanguosha.cn/pc/hero-detail-244.html) | 可选 | 98 | 240 | 过论 351、送丧 67 | 2 / 未核 / 未核 |
| 245 | [sp太史慈](https://www.sanguosha.cn/pc/hero-detail-245.html) | 可选 | 80 | 354 | 击虚 336 | 1 / 未核 / 未核 |
| 246 | [鲁芝](https://www.sanguosha.cn/pc/hero-detail-246.html) | 可选 | 87 | 83 | 清忠 299、卫境 296 | 2 / 未核 / 未核 |
| 247 | [马云騄](https://www.sanguosha.cn/pc/hero-detail-247.html) | 可选 | 82 | 138 | 凤魄 225、马术 115 | 2 / 未核 / 2 |
| 248 | [张梁](https://www.sanguosha.cn/pc/hero-detail-248.html) | 可选 | 90 | 38 | 集军 234、方统 158 | 2 / 未核 / 未核 |
| 249 | [严颜](https://www.sanguosha.cn/pc/hero-detail-249.html) | 可选 | 88 | 273 | 拒战 638 | 1 / 未核 / 未核 |
| 250 | [王平](https://www.sanguosha.cn/pc/hero-detail-250.html) | 可选 | 80 | 133 | 飞军 324、兵略 191 | 2 / 未核 / 未核 |
| 251 | [陆绩](https://www.sanguosha.cn/pc/hero-detail-251.html) | 可选 | 84 | 16 | 怀橘 0、遗礼 349、整论 175 | 3 / 未核 / 未核 |
| 252 | [孙亮](https://www.sanguosha.cn/pc/hero-detail-252.html) | 可选 | 136 | 1 | 溃诛 158、掣政 272、立军 217 | 3 / 未核 / 未核 |
| 253 | [蒯越蒯良](https://www.sanguosha.cn/pc/hero-detail-253.html) | 可选 | 72 | 56 | 荐降 739、审时 353 | 2 / 未核 / 未核 |
| 254 | [许攸](https://www.sanguosha.cn/pc/hero-detail-254.html) | 可选 | 89 | 3 | 成略 345、恃才 780、寸目 0 | 3 / 未核 / 未核 |
| 255 | [卢植](https://www.sanguosha.cn/pc/hero-detail-255.html) | 可选 | 78 | 80 | 明任 300、贞良 195 | 2 / 未核 / 未核 |
| 256 | [刘琦](https://www.sanguosha.cn/pc/hero-detail-256.html) | 可选 | 68 | 138 | 问计 450、屯江 34 | 2 / 未核 / 未核 |
| 257 | [界·伊籍](https://www.sanguosha.cn/pc/hero-detail-257.html) | 可选 | 76 | 18 | 机捷 322、急援 693 | 2 / 未核 / 未核 |
| 258 | [马钧](https://www.sanguosha.cn/pc/hero-detail-258.html) | 可选 | 97 | 70 | 精械 68、巧思 604 | 2 / 未核 / 1 |
| 259 | [李傕](https://www.sanguosha.cn/pc/hero-detail-259.html) | 可选 | 74 | 21 | 狼袭 323、亦算 180 | 2 / 未核 / 2 |
| 260 | [郭汜](https://www.sanguosha.cn/pc/hero-detail-260.html) | 可选 | 88 | 1 | 贪狈 417、伺盗 43 | 2 / 未核 / 未核 |
| 261 | [徐荣](https://www.sanguosha.cn/pc/hero-detail-261.html) | 可选 | 75 | 129 | 凶镬 518、杀绝 50 | 2 / 未核 / 未核 |
| 262 | [界·卧龙诸葛](https://www.sanguosha.cn/pc/hero-detail-262.html) | 可选 | 82 | 103 | 八阵 289、火计 330、看破 473 | 3 / 未核 / 未核 |
| 263 | [界·典韦](https://www.sanguosha.cn/pc/hero-detail-263.html) | 可选 | 72 | 261 | 强袭 261 | 1 / 未核 / 1 |
| 264 | [界·荀彧](https://www.sanguosha.cn/pc/hero-detail-264.html) | 可选 | 88 | 117 | 驱虎 168、节命 299 | 2 / 未核 / 未核 |
| 265 | [SP司马昭](https://www.sanguosha.cn/pc/hero-detail-265.html) | 可选 | 74 | 378 | 怠攻 234、昭心 707 | 2 / 未核 / 未核 |
| 266 | [王元姬](https://www.sanguosha.cn/pc/hero-detail-266.html) | 可选 | 96 | 54 | 谦冲 243、尚俭 571 | 2 / 未核 / 未核 |
| 267 | [界·庞德](https://www.sanguosha.cn/pc/hero-detail-267.html) | 可选 | 95 | 100 | 马术 112、鞬出 250 | 2 / 未核 / 未核 |
| 268 | [界·庞统](https://www.sanguosha.cn/pc/hero-detail-268.html) | 可选 | 75 | 178 | 连环 183、涅槃 75 | 2 / 未核 / 未核 |
| 269 | [界·颜良文丑](https://www.sanguosha.cn/pc/hero-detail-269.html) | 可选 | 87 | 6 | 双雄 472 | 1 / 未核 / 未核 |
| 270 | [界·袁绍](https://www.sanguosha.cn/pc/hero-detail-270.html) | 可选 | 124 | 103 | 乱击 464、血裔 13 | 2 / 未核 / 未核 |
| 271 | [神刘备](https://www.sanguosha.cn/pc/hero-detail-271.html) | 可选 | 78 | 104 | 龙怒 526、结营 228 | 2 / 未核 / 未核 |
| 272 | [神陆逊](https://www.sanguosha.cn/pc/hero-detail-272.html) | 可选 | 74 | 150 | 军略 743、摧克 209、绽火 51 | 3 / 未核 / 未核 |
| 273 | [张济](https://www.sanguosha.cn/pc/hero-detail-273.html) | 可选 | 93 | 307 | 掠命 248、屯军 80 | 2 / 未核 / 未核 |
| 274 | [樊稠](https://www.sanguosha.cn/pc/hero-detail-274.html) | 可选 | 86 | 227 | 兴乱 413 | 1 / 未核 / 1 |
| 275 | [界·徐晃](https://www.sanguosha.cn/pc/hero-detail-275.html) | 可选 | 101 | 288 | 断粮 467、截辎 337 | 2 / 未核 / 未核 |
| 276 | [界·孟获](https://www.sanguosha.cn/pc/hero-detail-276.html) | 可选 | 89 | 153 | 祸首 198、再起 482 | 2 / 未核 / 未核 |
| 277 | [界·祝融](https://www.sanguosha.cn/pc/hero-detail-277.html) | 可选 | 73 | 154 | 巨象 256、烈刃 157 | 2 / 未核 / 未核 |
| 278 | [严畯](https://www.sanguosha.cn/pc/hero-detail-278.html) | 可选 | 81 | 5 | 观潮 493、逊贤 189 | 2 / 未核 / 未核 |
| 279 | [杜畿](https://www.sanguosha.cn/pc/hero-detail-279.html) | 可选 | 63 | 70 | 安东 308、应势 133 | 2 / 未核 / 未核 |
| 280 | [鲍三娘](https://www.sanguosha.cn/pc/hero-detail-280.html) | 可选 | 95 | 290 | 姝勇 98、许身 106、镇南 145 | 3 / 未核 / 未核 |
| 281 | [卑弥呼](https://www.sanguosha.cn/pc/hero-detail-281.html) | 可选 | 86 | 51 | 纵傀 797、骨疽 628、拜假 48 | 3 / 未核 / 未核 |
| 282 | [界·曹丕](https://www.sanguosha.cn/pc/hero-detail-282.html) | 可选 | 148 | 3 | 行殇 325、放逐 559、颂威 4 | 3 / 未核 / 未核 |
| 283 | [界·孙坚](https://www.sanguosha.cn/pc/hero-detail-283.html) | 可选 | 74 | 102 | 英魂 252、破虏 43 | 2 / 未核 / 未核 |
| 284 | [界·董卓](https://www.sanguosha.cn/pc/hero-detail-284.html) | 可选 | 147 | 193 | 酒池 374、肉林 181、崩坏 699、暴虐 5 | 4 / 未核 / 1 |
| 285 | [吕岱](https://www.sanguosha.cn/pc/hero-detail-285.html) | 可选 | 87 | 82 | 勤国 262 | 1 / 未核 / 未核 |
| 286 | [周鲂](https://www.sanguosha.cn/pc/hero-detail-286.html) | 可选 | 66 | 5 | 断发 391、诱敌 226 | 2 / 未核 / 2 |
| 287 | [刘繇](https://www.sanguosha.cn/pc/hero-detail-287.html) | 可选 | 74 | 33 | 戡难 329 | 1 / 未核 / 1 |
| 288 | [曹婴](https://www.sanguosha.cn/pc/hero-detail-288.html) | 可选 | 68 | 4 | 凌人 182、伏间 113 | 2 / 未核 / 2 |
| 289 | [审配](https://www.sanguosha.cn/pc/hero-detail-289.html) | 可选 | 94 | 202 | 守邺 477、烈直 286 | 2 / 未核 / 未核 |
| 290 | [界·邓艾](https://www.sanguosha.cn/pc/hero-detail-290.html) | 可选 | 73 | 9 | 屯田 375、凿险 41 | 2 / 未核 / 未核 |
| 291 | [界·姜维](https://www.sanguosha.cn/pc/hero-detail-291.html) | 可选 | 102 | 38 | 挑衅 423、志继 53 | 2 / 未核 / 未核 |
| 292 | [界·蔡文姬](https://www.sanguosha.cn/pc/hero-detail-292.html) | 可选 | 78 | 262 | 悲歌 428、断肠 58 | 2 / 未核 / 未核 |
| 293 | [沙摩柯](https://www.sanguosha.cn/pc/hero-detail-293.html) | 可选 | 70 | 35 | 蒺藜 476 | 1 / 未核 / 1 |
| 294 | [界·左慈](https://www.sanguosha.cn/pc/hero-detail-294.html) | 可选 | 87 | 131 | 化身 300、新生 301 | 2 / 未核 / 未核 |
| 295 | [界·孙策](https://www.sanguosha.cn/pc/hero-detail-295.html) | 可选 | 148 | 391 | 激昂 584、魂姿 109、制霸 111 | 3 / 未核 / 未核 |
| 296 | [界·张昭张纮](https://www.sanguosha.cn/pc/hero-detail-296.html) | 可选 | 84 | 2 | 直谏 286、固政 417 | 2 / 未核 / 未核 |
| 297 | [界·刘禅](https://www.sanguosha.cn/pc/hero-detail-297.html) | 可选 | 124 | 144 | 享乐 0、放权 526、若愚 45 | 3 / 未核 / 未核 |
| 298 | [胡金定](https://www.sanguosha.cn/pc/hero-detail-298.html) | 可选 | 75 | 65 | 仁释 163、武缘 431、怀子 0 | 3 / 未核 / 未核 |
| 302 | [诸葛果](https://www.sanguosha.cn/pc/hero-detail-302.html) | 可选 | 79 | 144 | 祈禳 264、羽化 88 | 2 / 未核 / 未核 |
| 303 | [曹纯](https://www.sanguosha.cn/pc/hero-detail-303.html) | 可选 | 104 | 8 | 缮甲 424 | 1 / 未核 / 未核 |
| 304 | [祢衡](https://www.sanguosha.cn/pc/hero-detail-304.html) | 可选 | 89 | 68 | 狂才 297、舌剑 79 | 2 / 未核 / 未核 |
| 305 | [陶谦](https://www.sanguosha.cn/pc/hero-detail-305.html) | 可选 | 80 | 102 | 招祸 220、义襄 336、揖让 233 | 3 / 未核 / 未核 |
| 306 | [刘晔](https://www.sanguosha.cn/pc/hero-detail-306.html) | 可选 | 87 | 89 | 破橹 322、筹略 320 | 2 / 未核 / 未核 |
| 307 | [界·黄忠](https://www.sanguosha.cn/pc/hero-detail-307.html) | 可选 | 94 | 211 | 烈弓 245 | 1 / 未核 / 未核 |
| 308 | [界·魏延](https://www.sanguosha.cn/pc/hero-detail-308.html) | 可选 | 68 | 51 | 狂骨 155、奇谋 68 | 2 / 未核 / 未核 |
| 309 | [界·夏侯渊](https://www.sanguosha.cn/pc/hero-detail-309.html) | 可选 | 92 | 68 | 神速 453 | 1 / 未核 / 未核 |
| 310 | [界·曹仁](https://www.sanguosha.cn/pc/hero-detail-310.html) | 可选 | 76 | 53 | 据守 191、解围 338 | 2 / 未核 / 未核 |
| 311 | [界·小乔](https://www.sanguosha.cn/pc/hero-detail-311.html) | 可选 | 90 | 40 | 天香 134、红颜 225 | 2 / 未核 / 未核 |
| 312 | [庞德公](https://www.sanguosha.cn/pc/hero-detail-312.html) | 可选 | 72 | 162 | 评才 224、隐世 255 | 2 / 未核 / 未核 |
| 313 | [司马徽](https://www.sanguosha.cn/pc/hero-detail-313.html) | 可选 | 82 | 389 | 荐杰 450、称好 51、隐士 207 | 3 / 未核 / 未核 |
| 314 | [甘夫人](https://www.sanguosha.cn/pc/hero-detail-314.html) | 可选 | 77 | 9 | 淑慎 192、神智 176 | 2 / 未核 / 未核 |
| 316 | [孔融](https://www.sanguosha.cn/pc/hero-detail-316.html) | 未接入 | — | — | 名士、礼让 | — |
| 317 | [纪灵](https://www.sanguosha.cn/pc/hero-detail-317.html) | 可选 | 75 | 100 | 双刃 262 | 1 / 未核 / 1 |
| 318 | [田丰](https://www.sanguosha.cn/pc/hero-detail-318.html) | 可选 | 103 | 23 | 死谏 146、随势 196 | 2 / 未核 / 未核 |
| 319 | [邹氏](https://www.sanguosha.cn/pc/hero-detail-319.html) | 未接入 | — | — | 祸水、倾城 | — |
| 320 | [蒋琬费祎](https://www.sanguosha.cn/pc/hero-detail-320.html) | 可选 | 85 | 96 | 生息 194、守成 192 | 2 / 未核 / 未核 |
| 321 | [臧霸](https://www.sanguosha.cn/pc/hero-detail-321.html) | 可选 | 84 | 2 | 横江 331 | 1 / 未核 / 1 |
| 322 | [糜夫人](https://www.sanguosha.cn/pc/hero-detail-322.html) | 未接入 | — | — | 闺秀、存嗣 | — |
| 323 | [陈武董袭](https://www.sanguosha.cn/pc/hero-detail-323.html) | 可选 | 77 | 57 | 断绁 226、奋命 239 | 2 / 未核 / 未核 |
| 324 | [张任](https://www.sanguosha.cn/pc/hero-detail-324.html) | 未接入 | — | — | 穿心、锋矢 | — |
| 325 | [蒋钦](https://www.sanguosha.cn/pc/hero-detail-325.html) | 未接入 | — | — | 尚义、鸟翔 | — |
| 326 | [李傕郭汜](https://www.sanguosha.cn/pc/hero-detail-326.html) | 未接入 | — | — | 凶算 | — |
| 327 | [吕范](https://www.sanguosha.cn/pc/hero-detail-327.html) | 未接入 | — | — | 调度、典财 | — |
| 332 | [神太史慈](https://www.sanguosha.cn/pc/hero-detail-332.html) | 可选 | 82 | 54 | 笃烈 96、破围 365 | 2 / 未核 / 未核 |
| 333 | [王凌](https://www.sanguosha.cn/pc/hero-detail-333.html) | 未接入 | — | — | 星启、自缚、秘备 | — |
| 334 | [卞夫人](https://www.sanguosha.cn/pc/hero-detail-334.html) | 可选 | 75 | 368 | 挽危 233、约俭 212 | 2 / 未核 / 未核 |
| 335 | [孔融](https://www.sanguosha.cn/pc/hero-detail-335.html) | 可选 | 65 | 25 | 名仕 275、礼让 754 | 2 / 未核 / 未核 |
| 336 | [神郭嘉](https://www.sanguosha.cn/pc/hero-detail-336.html) | 可选 | 85 | 233 | 慧识 361、天翊 52、辉逝 81 | 3 / 未核 / 2 |
| 337 | [神荀彧](https://www.sanguosha.cn/pc/hero-detail-337.html) | 未接入 | — | — | 天佐、灵策、定汉 | — |
| 338 | [神孙策](https://www.sanguosha.cn/pc/hero-detail-338.html) | 未接入 | — | — | 英霸、覆海、冯河 | — |
| 339 | [毌丘俭](https://www.sanguosha.cn/pc/hero-detail-339.html) | 可选 | 79 | 162 | 征荣 61、鸿举 4 | 2 / 未核 / 未核 |
| 340 | [陈到](https://www.sanguosha.cn/pc/hero-detail-340.html) | 可选 | 89 | 119 | 往烈 388 | 1 / 未核 / 未核 |
| 341 | [诸葛瞻](https://www.sanguosha.cn/pc/hero-detail-341.html) | 可选 | 92 | 305 | 罪论 758、父荫 0 | 2 / 未核 / 未核 |
| 342 | [周妃](https://www.sanguosha.cn/pc/hero-detail-342.html) | 可选 | 83 | 99 | 良姻 381、箜声 262 | 2 / 未核 / 未核 |
| 343 | [陆抗](https://www.sanguosha.cn/pc/hero-detail-343.html) | 可选 | 90 | 170 | 谦节 0、决堰 255、破势 49 | 3 / 未核 / 未核 |
| 344 | [张绣](https://www.sanguosha.cn/pc/hero-detail-344.html) | 可选 | 90 | 70 | 雄乱 88、从谏 364 | 2 / 未核 / 未核 |
| 345 | [郝昭](https://www.sanguosha.cn/pc/hero-detail-345.html) | 可选 | 71 | 456 | 镇骨 302 | 1 / 未核 / 未核 |
| 346 | [仲帝袁术](https://www.sanguosha.cn/pc/hero-detail-346.html) | 可选 | 138 | 9 | 庸肆 1058、伪帝 144 | 2 / 未核 / 2 |
| 347 | [神张辽](https://www.sanguosha.cn/pc/hero-detail-347.html) | 可选 | 80 | 217 | 夺锐 33、止啼 2 | 2 / 未核 / 未核 |
| 348 | [神甘宁](https://www.sanguosha.cn/pc/hero-detail-348.html) | 可选 | 90 | 297 | 魄袭 342、劫营 625 | 2 / 未核 / 未核 |
| 349 | [张琪瑛](https://www.sanguosha.cn/pc/hero-detail-349.html) | 可选 | 85 | 120 | 法箓 120、真仪 368、点化 719 | 3 / 未核 / 未核 |
| 350 | [许贡](https://www.sanguosha.cn/pc/hero-detail-350.html) | 可选 | 86 | 88 | 表召 351、业仇 49 | 2 / 未核 / 未核 |
| 351 | [张恭](https://www.sanguosha.cn/pc/hero-detail-351.html) | 可选 | 77 | 54 | 遣信 496、镇行 541 | 2 / 未核 / 未核 |
| 352 | [吕凯](https://www.sanguosha.cn/pc/hero-detail-352.html) | 可选 | 69 | 105 | 图南 209、闭境 163 | 2 / 未核 / 未核 |
| 353 | [卫温诸葛直](https://www.sanguosha.cn/pc/hero-detail-353.html) | 可选 | 72 | 5 | 浮海 291 | 1 / 未核 / 未核 |
| 354 | [张翼](https://www.sanguosha.cn/pc/hero-detail-354.html) | 可选 | 83 | 185 | 执义 606 | 1 / 未核 / 1 |
| 355 | [贾逵](https://www.sanguosha.cn/pc/hero-detail-355.html) | 可选 | 79 | 8 | 通渠 224、挽澜 53 | 2 / 未核 / 未核 |
| 356 | [界·徐盛](https://www.sanguosha.cn/pc/hero-detail-356.html) | 可选 | 85 | 105 | 破军 329 | 1 / 未核 / 未核 |
| 357 | [界·吴国太](https://www.sanguosha.cn/pc/hero-detail-357.html) | 可选 | 92 | 20 | 甘露 334、补益 300 | 2 / 未核 / 未核 |
| 358 | [界·高顺](https://www.sanguosha.cn/pc/hero-detail-358.html) | 可选 | 58 | 131 | 陷阵 201、禁酒 20 | 2 / 未核 / 未核 |
| 359 | [杨彪](https://www.sanguosha.cn/pc/hero-detail-359.html) | 可选 | 74 | 96 | 昭汉 356、让节 306、义争 307 | 3 / 未核 / 未核 |
| 360 | [陈登](https://www.sanguosha.cn/pc/hero-detail-360.html) | 可选 | 85 | 184 | 周旋 305、丰积 174 | 2 / 未核 / 未核 |
| 361 | [董承](https://www.sanguosha.cn/pc/hero-detail-361.html) | 可选 | 87 | 50 | 承诏 268 | 1 / 未核 / 未核 |
| 362 | [杨仪](https://www.sanguosha.cn/pc/hero-detail-362.html) | 可选 | 81 | 586 | 度断 156、共损 218 | 2 / 未核 / 未核 |
| 363 | [界·于禁](https://www.sanguosha.cn/pc/hero-detail-363.html) | 可选 | 80 | 73 | 节钺 304 | 1 / 未核 / 未核 |
| 364 | [界·曹植](https://www.sanguosha.cn/pc/hero-detail-364.html) | 可选 | 86 | 261 | 落英 0、酒诗 485、成章 38 | 3 / 未核 / 未核 |
| 365 | [界·凌统](https://www.sanguosha.cn/pc/hero-detail-365.html) | 可选 | 61 | 5 | 旋风 175 | 1 / 未核 / 未核 |
| 366 | [界·韩当](https://www.sanguosha.cn/pc/hero-detail-366.html) | 可选 | 88 | 2 | 弓骑 317、解烦 87 | 2 / 未核 / 未核 |
| 367 | [界·程普](https://www.sanguosha.cn/pc/hero-detail-367.html) | 可选 | 105 | 33 | 疬火 122、醇醪 206 | 2 / 未核 / 未核 |
| 368 | [界·钟会](https://www.sanguosha.cn/pc/hero-detail-368.html) | 可选 | 80 | 70 | 权计 0、自立 54 | 2 / 未核 / 未核 |
| 369 | [界·曹彰](https://www.sanguosha.cn/pc/hero-detail-369.html) | 可选 | 80 | 214 | 将驰 371 | 1 / 未核 / 未核 |
| 370 | [界·廖化](https://www.sanguosha.cn/pc/hero-detail-370.html) | 可选 | 96 | 51 | 当先 556、伏枥 43 | 2 / 未核 / 1 |
| 371 | [界·步练师](https://www.sanguosha.cn/pc/hero-detail-371.html) | 可选 | 84 | 0 | 安恤 314、追忆 47 | 2 / 未核 / 未核 |
| 372 | [界·刘表](https://www.sanguosha.cn/pc/hero-detail-372.html) | 可选 | 80 | 72 | 自守 382、宗室 338 | 2 / 未核 / 1 |
| 373 | [邓芝](https://www.sanguosha.cn/pc/hero-detail-373.html) | 可选 | 79 | 33 | 急盟 215、率言 80 | 2 / 未核 / 未核 |
| 374 | [郑玄](https://www.sanguosha.cn/pc/hero-detail-374.html) | 可选 | 93 | 52 | 整经 786 | 1 / 未核 / 未核 |
| 375 | [星·张辽](https://www.sanguosha.cn/pc/hero-detail-375.html) | 可选 | 88 | 71 | 威风 343 | 1 / 未核 / 未核 |
| 376 | [星·甘宁](https://www.sanguosha.cn/pc/hero-detail-376.html) | 可选 | 78 | 195 | 锦帆 524、射却 132 | 2 / 未核 / 未核 |
| 377 | [星·徐晃](https://www.sanguosha.cn/pc/hero-detail-377.html) | 可选 | 81 | 53 | 治严 553 | 1 / 未核 / 未核 |
| 378 | [星·张郃](https://www.sanguosha.cn/pc/hero-detail-378.html) | 可选 | 86 | 36 | 知略 237 | 1 / 未核 / 未核 |
| 379 | [苏飞](https://www.sanguosha.cn/pc/hero-detail-379.html) | 可选 | 90 | 7 | 诤荐 444、告援 115 | 2 / 未核 / 未核 |
| 380 | [傅肜](https://www.sanguosha.cn/pc/hero-detail-380.html) | 可选 | 75 | 89 | 血卫 107、烈斥 95 | 2 / 未核 / 未核 |
| 381 | [界·公孙瓒](https://www.sanguosha.cn/pc/hero-detail-381.html) | 可选 | 83 | 112 | 义从 0、趫猛 44 | 2 / 未核 / 未核 |
| 382 | [丁原](https://www.sanguosha.cn/pc/hero-detail-382.html) | 可选 | 79 | 0 | 备诛 263 | 1 / 未核 / 未核 |
| 383 | [界·李儒](https://www.sanguosha.cn/pc/hero-detail-383.html) | 可选 | 85 | 112 | 绝策 153、灭计 110、焚城 80 | 3 / 未核 / 未核 |
| 384 | [界·满宠](https://www.sanguosha.cn/pc/hero-detail-384.html) | 可选 | 87 | 19 | 峻刑 270、御策 158 | 2 / 未核 / 未核 |
| 385 | [界·简雍](https://www.sanguosha.cn/pc/hero-detail-385.html) | 可选 | 86 | 3 | 巧说 323、纵适 323 | 2 / 未核 / 未核 |
| 386 | [界·虞翻](https://www.sanguosha.cn/pc/hero-detail-386.html) | 可选 | 79 | 22 | 纵玄 517、直言 315 | 2 / 未核 / 未核 |
| 387 | [司马师](https://www.sanguosha.cn/pc/hero-detail-387.html) | 可选 | 145 | 198 | 败移 276、景略 1583、擅立 212 | 3 / 未核 / 未核 |
| 388 | [羊徽瑜](https://www.sanguosha.cn/pc/hero-detail-388.html) | 可选 | 147 | 6 | 弘仪 826、劝封 142 | 2 / 未核 / 未核 |
| 389 | [界·朱然](https://www.sanguosha.cn/pc/hero-detail-389.html) | 可选 | 86 | 25 | 胆守 1490 | 1 / 未核 / 未核 |
| 390 | [胡车儿](https://www.sanguosha.cn/pc/hero-detail-390.html) | 可选 | 77 | 136 | 盗戟 279 | 1 / 未核 / 未核 |
| 391 | [公孙康](https://www.sanguosha.cn/pc/hero-detail-391.html) | 可选 | 100 | 48 | 据辽 0、讨灭 515 | 2 / 未核 / 未核 |
| 392 | [界·郭淮](https://www.sanguosha.cn/pc/hero-detail-392.html) | 可选 | 96 | 83 | 精策 189 | 1 / 未核 / 未核 |
| 393 | [界·潘璋马忠](https://www.sanguosha.cn/pc/hero-detail-393.html) | 可选 | 83 | 22 | 夺刀 72、暗箭 69 | 2 / 未核 / 未核 |
| 394 | [界·伏皇后](https://www.sanguosha.cn/pc/hero-detail-394.html) | 可选 | 70 | 4 | 惴恐 207、求援 272 | 2 / 未核 / 未核 |
| 395 | [王粲](https://www.sanguosha.cn/pc/hero-detail-395.html) | 可选 | 97 | 198 | 七哀 291、善檄 475 | 2 / 未核 / 未核 |
| 396 | [陈震](https://www.sanguosha.cn/pc/hero-detail-396.html) | 可选 | 78 | 276 | 歃盟 214 | 1 / 未核 / 1 |
| 397 | [孙邵](https://www.sanguosha.cn/pc/hero-detail-397.html) | 未接入 | — | — | 定仪、罪辞、辅弼 | — |
| 398 | [荀谌](https://www.sanguosha.cn/pc/hero-detail-398.html) | 未接入 | — | — | 危迫、陈势、谋识 | — |
| 399 | [南华老仙](https://www.sanguosha.cn/pc/hero-detail-399.html) | 未接入 | — | — | 御风、天书 | — |
| 400 | [费祎](https://www.sanguosha.cn/pc/hero-detail-400.html) | 未接入 | — | — | 谏喻、生息 | — |
| 401 | [骆统](https://www.sanguosha.cn/pc/hero-detail-401.html) | 可选 | 87 | 18 | 勤政 1239 | 1 / 未核 / 1 |
| 402 | [杜预](https://www.sanguosha.cn/pc/hero-detail-402.html) | 未接入 | — | — | 武库、三陈 | — |
| 403 | [辛毗](https://www.sanguosha.cn/pc/hero-detail-403.html) | 可选 | 89 | 168 | 引裾 399、持节 552 | 2 / 未核 / 未核 |
| 404 | [吴景](https://www.sanguosha.cn/pc/hero-detail-404.html) | 可选 | 88 | 73 | 合击 142 | 1 / 未核 / 未核 |
| 405 | [糜夫人](https://www.sanguosha.cn/pc/hero-detail-405.html) | 未接入 | — | — | 闺秀、清玉 | — |
| 406 | [界·陈群](https://www.sanguosha.cn/pc/hero-detail-406.html) | 可选 | 90 | 69 | 定品 396、法恩 333 | 2 / 未核 / 未核 |
| 407 | [王甫赵累](https://www.sanguosha.cn/pc/hero-detail-407.html) | 可选 | 90 | 38 | 殉义 1337 | 1 / 未核 / 未核 |
| 408 | [周处](https://www.sanguosha.cn/pc/hero-detail-408.html) | 可选 | 87 | 274 | 乡害 203、除害 289 | 2 / 未核 / 未核 |
| 409 | [周群](https://www.sanguosha.cn/pc/hero-detail-409.html) | 可选 | 89 | 19 | 天算 373 | 1 / 未核 / 未核 |
| 410 | [界·周仓](https://www.sanguosha.cn/pc/hero-detail-410.html) | 可选 | 86 | 16 | 忠勇 330 | 1 / 未核 / 未核 |
| 411 | [羊祜](https://www.sanguosha.cn/pc/hero-detail-411.html) | 可选 | 101 | 466 | 明伐 447、戎备 96 | 2 / 未核 / 未核 |
| 412 | [华歆](https://www.sanguosha.cn/pc/hero-detail-412.html) | 可选 | 77 | 21 | 渊清 310、疏陈 85 | 2 / 未核 / 未核 |
| 413 | [许靖](https://www.sanguosha.cn/pc/hero-detail-413.html) | 可选 | 69 | 68 | 博名 350、恶荐 125 | 2 / 未核 / 未核 |
| 414 | [蔡贞姬](https://www.sanguosha.cn/pc/hero-detail-414.html) | 可选 | 88 | 370 | 舍裔 126、天音 311 | 2 / 未核 / 未核 |
| 415 | [向宠](https://www.sanguosha.cn/pc/hero-detail-415.html) | 可选 | 75 | 3 | 固营 247、睦阵 491 | 2 / 未核 / 未核 |
| 416 | [刘璋](https://www.sanguosha.cn/pc/hero-detail-416.html) | 可选 | 127 | 17 | 据土 744、邀虎 1589、怀璧 0 | 3 / 未核 / 未核 |
| 417 | [张仲景](https://www.sanguosha.cn/pc/hero-detail-417.html) | 可选 | 77 | 166 | 济世 1550、疗疫 889、病论 320 | 3 / 未核 / 未核 |
| 418 | [张温](https://www.sanguosha.cn/pc/hero-detail-418.html) | 可选 | 92 | 4 | 戈帛 1041、颂蜀 450 | 2 / 未核 / 未核 |
| 419 | [谯周](https://www.sanguosha.cn/pc/hero-detail-419.html) | 可选 | 79 | 257 | 知命 665、星卜 301 | 2 / 未核 / 未核 |
| 420 | [文鸯](https://www.sanguosha.cn/pc/hero-detail-420.html) | 可选 | 81 | 10 | 却敌 207、椎锋 132、冲坚 129、仇决 42 | 4 / 未核 / 未核 |
| 421 | [袁涣](https://www.sanguosha.cn/pc/hero-detail-421.html) | 可选 | 85 | 35 | 请决 261、奉节 382 | 2 / 未核 / 未核 |
| 422 | [宗预](https://www.sanguosha.cn/pc/hero-detail-422.html) | 可选 | 78 | 165 | 直辩 191、御严 94 | 2 / 未核 / 未核 |
| 423 | [陈武董袭](https://www.sanguosha.cn/pc/hero-detail-423.html) | 可选 | 94 | 65 | 毅烈 289、奋命 277 | 2 / 未核 / 未核 |
| 424 | [花鬘](https://www.sanguosha.cn/pc/hero-detail-424.html) | 可选 | 80 | 22 | 象阵 116、芳踪 215、嬉战 1797 | 3 / 未核 / 未核 |
| 425 | [孙翊](https://www.sanguosha.cn/pc/hero-detail-425.html) | 可选 | 82 | 130 | 躁厉 251 | 1 / 未核 / 未核 |
| 426 | [高览](https://www.sanguosha.cn/pc/hero-detail-426.html) | 可选 | 84 | 17 | 峻攻 277、等力 142 | 2 / 未核 / 未核 |
| 427 | [马元义](https://www.sanguosha.cn/pc/hero-detail-427.html) | 未接入 | — | — | 集兵、往京、谋篡 | — |
| 428 | [崔琰](https://www.sanguosha.cn/pc/hero-detail-428.html) | 可选 | 84 | 37 | 雅俊 291、尊嫡 300 | 2 / 未核 / 未核 |
| 429 | [蒋琬·改](https://www.sanguosha.cn/pc/hero-detail-429.html) | 可选 | 89 | 33 | 镇庭 521、尽瘁 85 | 2 / 未核 / 未核 |
| 430 | [蒋钦](https://www.sanguosha.cn/pc/hero-detail-430.html) | 可选 | 91 | 7 | 俭衣 169、尚义 472 | 2 / 未核 / 未核 |
| 431 | [阎圃](https://www.sanguosha.cn/pc/hero-detail-431.html) | 可选 | 83 | 258 | 缓图 317、避祸 76 | 2 / 未核 / 未核 |
| 432 | [界·顾雍](https://www.sanguosha.cn/pc/hero-detail-432.html) | 可选 | 74 | 130 | 慎行 399、秉壹 170 | 2 / 未核 / 未核 |
| 433 | [界·蔡夫人](https://www.sanguosha.cn/pc/hero-detail-433.html) | 可选 | 79 | 22 | 窃听 939、献州 76 | 2 / 未核 / 未核 |
| 434 | [界·孙鲁班](https://www.sanguosha.cn/pc/hero-detail-434.html) | 可选 | 82 | 18 | 谮毁 186、骄矜 108 | 2 / 未核 / 未核 |
| 435 | [界·曹真](https://www.sanguosha.cn/pc/hero-detail-435.html) | 可选 | 91 | 194 | 司敌 154 | 1 / 未核 / 未核 |
| 436 | [星·黄忠](https://www.sanguosha.cn/pc/hero-detail-436.html) | 可选 | 95 | 106 | 势敌 1365、义释 188、骑射 395 | 3 / 未核 / 未核 |
| 437 | [毛玠](https://www.sanguosha.cn/pc/hero-detail-437.html) | 可选 | 81 | 373 | 秉清 277 | 1 / 未核 / 未核 |
| 438 | [王双](https://www.sanguosha.cn/pc/hero-detail-438.html) | 可选 | 74 | 26 | 异勇 110、擅械 365 | 2 / 未核 / 未核 |
| 439 | [孙寒华](https://www.sanguosha.cn/pc/hero-detail-439.html) | 未接入 | — | — | 冲虚、妙剑、莲华 | — |
| 440 | [谋·刘赪](https://www.sanguosha.cn/pc/hero-detail-440.html) | 可选 | 84 | 1 | 掠影 597、莺舞 386 | 2 / 未核 / 未核 |
| 441 | [谋·徐晃](https://www.sanguosha.cn/pc/hero-detail-441.html) | 可选 | 70 | 26 | 断粮 388、势迫 216 | 2 / 未核 / 未核 |
| 442 | [谋·吕蒙](https://www.sanguosha.cn/pc/hero-detail-442.html) | 可选 | 80 | 89 | 克己 457、渡江 53 | 2 / 未核 / 未核 |
| 443 | [谋·于禁](https://www.sanguosha.cn/pc/hero-detail-443.html) | 可选 | 87 | 37 | 狭援 192、节钺 636 | 2 / 未核 / 未核 |
| 444 | [谋·黄忠](https://www.sanguosha.cn/pc/hero-detail-444.html) | 可选 | 80 | 40 | 烈弓 226 | 1 / 未核 / 未核 |
| 445 | [界·孙休](https://www.sanguosha.cn/pc/hero-detail-445.html) | 可选 | 144 | 4 | 宴诛 420、兴学 701、诏缚 85 | 3 / 未核 / 未核 |
| 446 | [谋·华雄](https://www.sanguosha.cn/pc/hero-detail-446.html) | 可选 | 94 | 53 | 耀武 166、扬威 272 | 2 / 未核 / 未核 |
| 447 | [桥公](https://www.sanguosha.cn/pc/hero-detail-447.html) | 未接入 | — | — | 遗珠、鸾俦、共患 | — |
| 448 | [张昌蒲](https://www.sanguosha.cn/pc/hero-detail-448.html) | 可选 | 88 | 18 | 抵诽 377、严教 373 | 2 / 未核 / 未核 |
| 449 | [皇甫嵩](https://www.sanguosha.cn/pc/hero-detail-449.html) | 未接入 | — | — | 讨乱、势击、整军 | — |
| 450 | [吕范](https://www.sanguosha.cn/pc/hero-detail-450.html) | 未接入 | — | — | 调度、典财、严纪 | — |
| 451 | [朱儁](https://www.sanguosha.cn/pc/hero-detail-451.html) | 未接入 | — | — | 佯解、拒降、厚俸 | — |
| 452 | [谋·杨婉](https://www.sanguosha.cn/pc/hero-detail-452.html) | 可选 | 82 | 214 | 暝眩 690、陷仇 268 | 2 / 未核 / 未核 |
| 453 | [谋·马超](https://www.sanguosha.cn/pc/hero-detail-453.html) | 未接入 | — | — | 铁骑、马术 | — |
| 454 | [谋·张飞](https://www.sanguosha.cn/pc/hero-detail-454.html) | 未接入 | — | — | 咆哮、协击 | — |
| 455 | [谋·赵云](https://www.sanguosha.cn/pc/hero-detail-455.html) | 未接入 | — | — | 龙胆、积著 | — |
| 472 | [傅佥](https://www.sanguosha.cn/pc/hero-detail-472.html) | 可选 | 74 | 105 | 破降 266、绝勇 870 | 2 / 未核 / 未核 |
| 473 | [阮慧](https://www.sanguosha.cn/pc/hero-detail-473.html) | 可选 | 90 | 68 | 明察 343、敬重 25 | 2 / 未核 / 未核 |
| 492 | [界·沮授](https://www.sanguosha.cn/pc/hero-detail-492.html) | 可选 | 82 | 163 | 渐营 910、矢北 477 | 2 / 未核 / 未核 |
| 493 | [谋·孙尚香](https://www.sanguosha.cn/pc/hero-detail-493.html) | 可选 | 81 | 442 | 结姻 239、良助 163、枭姬 196 | 3 / 未核 / 未核 |
| 494 | [马日磾](https://www.sanguosha.cn/pc/hero-detail-494.html) | 未接入 | — | — | 承业、补续 | — |
| 495 | [王濬](https://www.sanguosha.cn/pc/hero-detail-495.html) | 可选 | 85 | 25 | 筑舰 296、断索 72 | 2 / 未核 / 未核 |
| 496 | [界·全琮](https://www.sanguosha.cn/pc/hero-detail-496.html) | 可选 | 75 | 66 | 邀名 572 | 1 / 未核 / 未核 |
| 497 | [谋·夏侯氏](https://www.sanguosha.cn/pc/hero-detail-497.html) | 可选 | 80 | 81 | 燕语 400、樵拾 394 | 2 / 未核 / 未核 |
| 498 | [谋·曹操](https://www.sanguosha.cn/pc/hero-detail-498.html) | 未接入 | — | — | 奸雄、清正、护驾 | — |
| 499 | [谋·曹仁](https://www.sanguosha.cn/pc/hero-detail-499.html) | 未接入 | — | — | 据守、解围 | — |
| 500 | [谋·周瑜](https://www.sanguosha.cn/pc/hero-detail-500.html) | 可选 | 54 | 10 | 英姿 193、反间 232 | 2 / 未核 / 未核 |
| 501 | [谋·甄姬](https://www.sanguosha.cn/pc/hero-detail-501.html) | 可选 | 93 | 9 | 洛神 513、倾国 130 | 2 / 未核 / 未核 |
| 502 | [曹嵩](https://www.sanguosha.cn/pc/hero-detail-502.html) | 未接入 | — | — | 亿金、惯纵 | — |
| 503 | [界·吴懿](https://www.sanguosha.cn/pc/hero-detail-503.html) | 可选 | 85 | 266 | 奔袭 312 | 1 / 未核 / 未核 |
| 504 | [裴秀](https://www.sanguosha.cn/pc/hero-detail-504.html) | 可选 | 86 | 34 | 行图 126、爵制 344 | 2 / 未核 / 未核 |
| 505 | [界·朱治](https://www.sanguosha.cn/pc/hero-detail-505.html) | 可选 | 82 | 292 | 安国 394 | 1 / 未核 / 未核 |
| 506 | [谋·貂蝉](https://www.sanguosha.cn/pc/hero-detail-506.html) | 可选 | 80 | 40 | 离间 237、闭月 278 | 2 / 未核 / 未核 |
| 507 | [谋·袁绍](https://www.sanguosha.cn/pc/hero-detail-507.html) | 可选 | 162 | 6 | 乱击 1328、血裔 391 | 2 / 未核 / 未核 |
| 508 | [谋·庞统](https://www.sanguosha.cn/pc/hero-detail-508.html) | 可选 | 88 | 149 | 连环 453、涅槃 65 | 2 / 未核 / 未核 |
| 509 | [谋·刘备](https://www.sanguosha.cn/pc/hero-detail-509.html) | 可选 | 128 | 49 | 仁德 422、章武 127、激将 92 | 3 / 未核 / 未核 |
| 510 | [谋·姜维](https://www.sanguosha.cn/pc/hero-detail-510.html) | 可选 | 66 | 289 | 挑衅 304、志继 43 | 2 / 未核 / 未核 |
| 511 | [谋·法正](https://www.sanguosha.cn/pc/hero-detail-511.html) | 可选 | 92 | 354 | 眩惑 773、恩怨 282 | 2 / 未核 / 未核 |
| 512 | [谋·陈宫](https://www.sanguosha.cn/pc/hero-detail-512.html) | 可选 | 85 | 20 | 明策 412、智迟 325 | 2 / 未核 / 未核 |
| 513 | [谋·甘宁](https://www.sanguosha.cn/pc/hero-detail-513.html) | 可选 | 98 | 74 | 奇袭 432、奋威 94 | 2 / 未核 / 未核 |
| 514 | [谋·黄盖](https://www.sanguosha.cn/pc/hero-detail-514.html) | 可选 | 72 | 48 | 苦肉 548、诈降 535 | 2 / 未核 / 未核 |
| 552 | [谋·孙权](https://www.sanguosha.cn/pc/hero-detail-552.html) | 可选 | 150 | 170 | 制衡 826、统业 0、救援 100 | 3 / 未核 / 未核 |
| 553 | [界·张嶷](https://www.sanguosha.cn/pc/hero-detail-553.html) | 可选 | 79 | 105 | 怃戎 320、矢志 30 | 2 / 未核 / 未核 |
| 554 | [十常侍](https://www.sanguosha.cn/pc/hero-detail-554.html) | 未接入 | — | — | 党锢、殁亡 | — |
| 555 | [杨阜](https://www.sanguosha.cn/pc/hero-detail-555.html) | 可选 | 83 | 362 | 借兵 246、扞难 209 | 2 / 未核 / 未核 |
| 556 | [谋·大乔](https://www.sanguosha.cn/pc/hero-detail-556.html) | 可选 | 86 | 114 | 国色 1020、流离 208 | 2 / 未核 / 未核 |
| 557 | [谋·孟获](https://www.sanguosha.cn/pc/hero-detail-557.html) | 可选 | 82 | 57 | 祸首 403、再起 255 | 2 / 未核 / 未核 |
| 558 | [牵招](https://www.sanguosha.cn/pc/hero-detail-558.html) | 可选 | 77 | 69 | 势吓 340、镇抚 195 | 2 / 未核 / 未核 |
| 559 | [濮阳兴](https://www.sanguosha.cn/pc/hero-detail-559.html) | 可选 | 71 | 32 | 征建 894、众斥 74 | 2 / 未核 / 未核 |
| 560 | [界·曹休](https://www.sanguosha.cn/pc/hero-detail-560.html) | 可选 | 75 | 22 | 千驹 62、倾袭 138 | 2 / 未核 / 2 |
| 561 | [谋·孙策](https://www.sanguosha.cn/pc/hero-detail-561.html) | 可选 | 151 | 9 | 激昂 1368、魂姿 97、制霸 41 | 3 / 未核 / 未核 |
| 562 | [郭女王](https://www.sanguosha.cn/pc/hero-detail-562.html) | 可选 | 91 | 72 | 易宠 655、诬诽 395 | 2 / 未核 / 未核 |
| 563 | [星·魏延](https://www.sanguosha.cn/pc/hero-detail-563.html) | 可选 | 85 | 228 | 孤厉 207、骜肆 164 | 2 / 未核 / 未核 |
| 564 | [界·朱桓](https://www.sanguosha.cn/pc/hero-detail-564.html) | 可选 | 86 | 180 | 奋励 394、平寇 230 | 2 / 未核 / 未核 |
| 565 | [谋·祝融](https://www.sanguosha.cn/pc/hero-detail-565.html) | 可选 | 62 | 330 | 烈刃 94、巨象 405 | 2 / 未核 / 未核 |
| 566 | [阎象](https://www.sanguosha.cn/pc/hero-detail-566.html) | 可选 | 87 | 52 | 苦谏 677、睿敛 477 | 2 / 未核 / 未核 |
| 567 | [星·周不疑](https://www.sanguosha.cn/pc/hero-detail-567.html) | 可选 | 87 | 33 | 慧夭 368、雀颂 313 | 2 / 未核 / 未核 |
| 568 | [神华佗](https://www.sanguosha.cn/pc/hero-detail-568.html) | 可选 | 75 | 106 | 五灵 520、游医 248 | 2 / 未核 / 未核 |
| 569 | [谋·卢植](https://www.sanguosha.cn/pc/hero-detail-569.html) | 可选 | 80 | 179 | 明任 324、贞良 447 | 2 / 未核 / 未核 |
| 570 | [鲍信](https://www.sanguosha.cn/pc/hero-detail-570.html) | 可选 | 78 | 154 | 募讨 307、毅谋 867 | 2 / 未核 / 未核 |
| 571 | [谋·诸葛亮](https://www.sanguosha.cn/pc/hero-detail-571.html) | 可选 | 80 | 119 | 火计 192、看破 200、观星 46、空城 20 | 4 / 未核 / 未核 |
| 572 | [谋·关羽](https://www.sanguosha.cn/pc/hero-detail-572.html) | 可选 | 81 | 214 | 武圣 1678、义绝 164 | 2 / 未核 / 未核 |
| 573 | [胡班](https://www.sanguosha.cn/pc/hero-detail-573.html) | 可选 | 76 | 196 | 义烈 662 | 1 / 未核 / 未核 |
| 574 | [陈珪](https://www.sanguosha.cn/pc/hero-detail-574.html) | 可选 | 86 | 134 | 诡谋 0、州贤 501 | 2 / 未核 / 未核 |
| 576 | [谋·曹丕](https://www.sanguosha.cn/pc/hero-detail-576.html) | 可选 | 156 | 52 | 行殇 946、放逐 648、颂威 389 | 3 / 未核 / 未核 |
| 577 | [谋·黄月英](https://www.sanguosha.cn/pc/hero-detail-577.html) | 可选 | 92 | 129 | 集智 1027、奇才 932 | 2 / 未核 / 未核 |
| 578 | [谋·小乔](https://www.sanguosha.cn/pc/hero-detail-578.html) | 可选 | 78 | 162 | 天香 997、红颜 174 | 2 / 未核 / 未核 |
| 579 | [木鹿大王](https://www.sanguosha.cn/pc/hero-detail-579.html) | 可选 | 93 | 64 | 兽法 0、咒鳞 89、御象 11 | 3 / 未核 / 未核 |
| 580 | [霍峻](https://www.sanguosha.cn/pc/hero-detail-580.html) | 可选 | 73 | 2 | 伺怠 71、竭御 438 | 2 / 未核 / 未核 |
| 581 | [神鲁肃](https://www.sanguosha.cn/pc/hero-detail-581.html) | 可选 | 84 | 87 | 榻谟 60、定州 356、智盟 420 | 3 / 未核 / 未核 |
| 583 | [谋·夏侯惇](https://www.sanguosha.cn/pc/hero-detail-583.html) | 可选 | 82 | 294 | 刚烈 157、清俭 1546 | 2 / 未核 / 未核 |
| 584 | [曹髦](https://www.sanguosha.cn/pc/hero-detail-584.html) | 未接入 | — | — | 潜龙、卫统 | — |
| 587 | [谋·公孙瓒](https://www.sanguosha.cn/pc/hero-detail-587.html) | 可选 | 72 | 97 | 义从 429、趫猛 174 | 2 / 未核 / 未核 |
| 588 | [司马孚](https://www.sanguosha.cn/pc/hero-detail-588.html) | 可选 | 68 | 202 | 蹒襄 1736、臣节 123 | 2 / 未核 / 未核 |
| 589 | [谋·韩当](https://www.sanguosha.cn/pc/hero-detail-589.html) | 可选 | 90 | 40 | 弓骑 344、解烦 196 | 2 / 未核 / 未核 |
| 590 | [谋·陆逊](https://www.sanguosha.cn/pc/hero-detail-590.html) | 可选 | 80 | 9 | 谦逊 178、连营 447 | 2 / 未核 / 未核 |
| 591 | [来敏](https://www.sanguosha.cn/pc/hero-detail-591.html) | 可选 | 88 | 41 | 来寿 316、乱群 433 | 2 / 未核 / 未核 |
| 593 | [张奋](https://www.sanguosha.cn/pc/hero-detail-593.html) | 可选 | 84 | 5 | 渠冲 1294、逊节 54、大攻车·进击 0、大攻车·守御 0 | 4 / 未核 / 未核 |
| 594 | [文钦](https://www.sanguosha.cn/pc/hero-detail-594.html) | 可选 | 84 | 6 | 孛明 134、仇铓 387 | 2 / 未核 / 未核 |
| 595 | [SP甄姬](https://www.sanguosha.cn/pc/hero-detail-595.html) | 可选 | 87 | 163 | 博鉴 379、济危 2140 | 2 / 未核 / 未核 |
| 596 | [贾充](https://www.sanguosha.cn/pc/hero-detail-596.html) | 可选 | 84 | 69 | 悖逆 245、定法 146 | 2 / 未核 / 未核 |
| 597 | [谋·贾诩](https://www.sanguosha.cn/pc/hero-detail-597.html) | 可选 | 77 | 18 | 完杀 289、乱武 75、帷幕 168 | 3 / 未核 / 未核 |
| 598 | [谋·诸葛瑾](https://www.sanguosha.cn/pc/hero-detail-598.html) | 可选 | 81 | 169 | 缓释 855、弘援 166、明哲 346 | 3 / 未核 / 未核 |
| 599 | [司马昭](https://www.sanguosha.cn/pc/hero-detail-599.html) | 未接入 | — | — | 挟征、谦吞、威肆、昭凶 | — |
| 600 | [势·太史慈](https://www.sanguosha.cn/pc/hero-detail-600.html) | 可选 | 89 | 113 | 酣战 256、战烈 1531、振锋 87 | 3 / 未核 / 未核 |
| 601 | [星·董卓](https://www.sanguosha.cn/pc/hero-detail-601.html) | 可选 | 76 | 84 | 雄进 419、镇边 332、暴袭 188 | 3 / 未核 / 未核 |
| 602 | [势·董昭](https://www.sanguosha.cn/pc/hero-detail-602.html) | 未接入 | — | — | 妙略、迎驾 | — |
| 603 | [王经](https://www.sanguosha.cn/pc/hero-detail-603.html) | 可选 | 99 | 4 | 阻进 422、节谏 409 | 2 / 未核 / 未核 |
| 604 | [友·诸葛亮](https://www.sanguosha.cn/pc/hero-detail-604.html) | 未接入 | — | — | 演策、方遒、共砺 | — |
| 605 | [友·庞统](https://www.sanguosha.cn/pc/hero-detail-605.html) | 可选 | 81 | 328 | 漫卷 374、养名 242、共砺 0 | 3 / 未核 / 未核 |
| 606 | [友·徐庶](https://www.sanguosha.cn/pc/hero-detail-606.html) | 未接入 | — | — | 侠行、启诲、共砺 | — |
| 607 | [谋·郭淮](https://www.sanguosha.cn/pc/hero-detail-607.html) | 可选 | 84 | 24 | 精策 966 | 1 / 未核 / 未核 |
| 608 | [清河公主](https://www.sanguosha.cn/pc/hero-detail-608.html) | 可选 | 75 | 8 | 谮构 778、诽离 254 | 2 / 未核 / 未核 |
| 609 | [娄圭](https://www.sanguosha.cn/pc/hero-detail-609.html) | 可选 | 90 | 20 | 灌沙 87、急御 595 | 2 / 未核 / 未核 |
| 610 | [势·于吉](https://www.sanguosha.cn/pc/hero-detail-610.html) | 可选 | 77 | 42 | 符济 415、道转 419 | 2 / 未核 / 未核 |
| 611 | [杨弘](https://www.sanguosha.cn/pc/hero-detail-611.html) | 可选 | 85 | 241 | 间计 291、远谟 535 | 2 / 未核 / 未核 |
| 612 | [张布](https://www.sanguosha.cn/pc/hero-detail-612.html) | 可选 | 95 | 83 | 惩凶 211、妄专 117 | 2 / 未核 / 未核 |
| 613 | [谋·吕布](https://www.sanguosha.cn/pc/hero-detail-613.html) | 可选 | 69 | 42 | 无双 387、利驭 109 | 2 / 未核 / 未核 |
| 614 | [吴珂](https://www.sanguosha.cn/pc/hero-detail-614.html) | 可选 | 69 | 179 | 谙达 228、助国 294 | 2 / 未核 / 未核 |
| 615 | [势·魏延](https://www.sanguosha.cn/pc/hero-detail-615.html) | 可选 | 81 | 241 | 壮誓 137、饮战 102、忠傲 80、狂骨 128、困奋 109 | 5 / 未核 / 未核 |
| 616 | [孙韶](https://www.sanguosha.cn/pc/hero-detail-616.html) | 可选 | 69 | 209 | 敢决 191、筑墼 217 | 2 / 未核 / 未核 |
| 617 | [势·陈到](https://www.sanguosha.cn/pc/hero-detail-617.html) | 可选 | 89 | 310 | 往烈 518、弘毅 1852 | 2 / 未核 / 未核 |
| 618 | [庞羲](https://www.sanguosha.cn/pc/hero-detail-618.html) | 可选 | 80 | 377 | 蓄业 584、匡襄 244 | 2 / 未核 / 未核 |
| 619 | [势·陆郁生](https://www.sanguosha.cn/pc/hero-detail-619.html) | 可选 | 85 | 36 | 润微 402、霜怀 417 | 2 / 未核 / 未核 |
| 620 | [势·黄祖](https://www.sanguosha.cn/pc/hero-detail-620.html) | 可选 | 84 | 39 | 鸱张 199、断鞅 226 | 2 / 未核 / 未核 |
| 621 | [笮融](https://www.sanguosha.cn/pc/hero-detail-621.html) | 可选 | 75 | 118 | 浮图 239、净土 48、劫辨 500、佛宗 0 | 4 / 未核 / 未核 |
| 622 | [势·张燕](https://www.sanguosha.cn/pc/hero-detail-622.html) | 可选 | 67 | 245 | 飞径 281、骁戈 254 | 2 / 未核 / 未核 |
| 623 | [势·田丰](https://www.sanguosha.cn/pc/hero-detail-623.html) | 可选 | 72 | 52 | 刚鲠 185、死谏 311 | 2 / 未核 / 未核 |
| 630 | [乐就](https://www.sanguosha.cn/pc/hero-detail-630.html) | 可选 | 87 | 6 | 催进 417 | 1 / 未核 / 未核 |
| 631 | [势·国渊](https://www.sanguosha.cn/pc/hero-detail-631.html) | 可选 | 82 | 23 | 清蹈 395、修耕 278、陈赦 293 | 3 / 未核 / 未核 |
| 632 | [SP曹操](https://www.sanguosha.cn/pc/hero-detail-632.html) | 可选 | 91 | 73 | 令法 242、治暗 913 | 2 / 未核 / 未核 |
| 633 | [势·辛宪英](https://www.sanguosha.cn/pc/hero-detail-633.html) | 可选 | 84 | 41 | 诫节 1237、清识 676 | 2 / 未核 / 未核 |
| 634 | [孟达](https://www.sanguosha.cn/pc/hero-detail-634.html) | 可选 | 88 | 81 | 积戾 1844、恃术 170 | 2 / 未核 / 未核 |
| 635 | [蒋济](https://www.sanguosha.cn/pc/hero-detail-635.html) | 可选 | 83 | 133 | 急筹 492、机论 267 | 2 / 未核 / 未核 |
| 636 | [玄·毌丘俭](https://www.sanguosha.cn/pc/hero-detail-636.html) | 可选 | 76 | 23 | 摧阵 462、溃离 101 | 2 / 未核 / 未核 |
| 637 | [崔芙](https://www.sanguosha.cn/pc/hero-detail-637.html) | 待核来源 | — | — | 裁裘、袭裳、褽装、褽装、褽装 | — |
| 638 | [势·鲁肃](https://www.sanguosha.cn/pc/hero-detail-638.html) | 可选 | 73 | 296 | 好施 458、缔盟 233 | 2 / 未核 / 未核 |
| 639 | [势·陈祗](https://www.sanguosha.cn/pc/hero-detail-639.html) | 可选 | 99 | 198 | 权宠 220、任行 486 | 2 / 未核 / 未核 |
| 640 | [势·钟会](https://www.sanguosha.cn/pc/hero-detail-640.html) | 可选 | 148 | 3 | 肆恣 517、挟志 951、迂难 36、克昌 0 | 4 / 未核 / 未核 |
| 641 | [势·王昶](https://www.sanguosha.cn/pc/hero-detail-641.html) | 可选 | 69 | 37 | 开济 285、慑叛 279 | 2 / 未核 / 未核 |
| 642 | [SP于禁](https://www.sanguosha.cn/pc/hero-detail-642.html) | 可选 | 70 | 25 | 镇军 231 | 1 / 未核 / 未核 |
| 643 | [势·邓艾](https://www.sanguosha.cn/pc/hero-detail-643.html) | 可选 | 86 | 58 | 屯田 0、凿险 0、急袭 350 | 3 / 未核 / 未核 |
| 644 | [势·桓阶](https://www.sanguosha.cn/pc/hero-detail-644.html) | 可选 | 78 | 67 | 共谋 277、正朔 76 | 2 / 未核 / 未核 |
| 645 | [神姜维](https://www.sanguosha.cn/pc/hero-detail-645.html) | 可选 | 78 | 17 | 星魂 589、天涛 0、神霈 44、回天 35 | 4 / 未核 / 未核 |
| 646 | [张既](https://www.sanguosha.cn/pc/hero-detail-646.html) | 可选 | 67 | 192 | 定镇 609、攸业 1810 | 2 / 未核 / 未核 |
| 647 | [骥·张辽](https://www.sanguosha.cn/pc/hero-detail-647.html) | 可选 | 86 | 90 | 冲垒 228、荡势 374、合御 0 | 3 / 未核 / 未核 |
| 648 | [骥·李典](https://www.sanguosha.cn/pc/hero-detail-648.html) | 未接入 | — | — | 断津、慨公、合御 | — |
| 649 | [骥·乐进](https://www.sanguosha.cn/pc/hero-detail-649.html) | 可选 | 78 | 153 | 陷坚 273、折锐 141、合御 0 | 3 / 未核 / 未核 |
| 650 | [星·法正](https://www.sanguosha.cn/pc/hero-detail-650.html) | 可选 | 90 | 272 | 藏铗 111、堕洄 1475、跃渊 337 | 3 / 未核 / 未核 |
| 651 | [阳球](https://www.sanguosha.cn/pc/hero-detail-651.html) | 待核来源 | — | — | 藏铗、堕洄、跃渊 | — |
| 652 | [谋·朱然](https://www.sanguosha.cn/pc/hero-detail-652.html) | 未接入 | — | — | 镇围、合援 | — |
| 654 | [谋·张郃](https://www.sanguosha.cn/pc/hero-detail-654.html) | 可选 | 87 | 50 | 巧变 431、料势 130 | 2 / 未核 / 未核 |
| 655 | [国战于禁](https://www.sanguosha.cn/pc/hero-detail-655.html) | 可选 | 88 | 163 | 节钺 282 | 1 / 未核 / 未核 |
| 656 | [谋·田豫](https://www.sanguosha.cn/pc/hero-detail-656.html) | 可选 | 95 | 16 | 震袭 332、扬师 358 | 2 / 未核 / 未核 |
| 657 | [神马超](https://www.sanguosha.cn/pc/hero-detail-657.html) | 可选 | 83 | 72 | 驭雳 429、霆威 255、寂灭 33 | 3 / 未核 / 未核 |
| 658 | [彻里吉](https://www.sanguosha.cn/pc/hero-detail-658.html) | 可选 | 92 | 57 | 驱乘 238、羌勇 301 | 2 / 未核 / 未核 |
| 660 | [势·孙綝](https://www.sanguosha.cn/pc/hero-detail-660.html) | 可选 | 66 | 234 | 逆固 177、戮连 311 | 2 / 未核 / 未核 |
| 661 | [势·孙峻](https://www.sanguosha.cn/pc/hero-detail-661.html) | 可选 | 78 | 42 | 凶图 290、先率 403 | 2 / 未核 / 未核 |
| 662 | [势·周瑜](https://www.sanguosha.cn/pc/hero-detail-662.html) | 可选 | 101 | 1 | 炽沄 587、焰洄 531、焚涛 36、雄姿 100 | 4 / 未核 / 未核 |
| 663 | [界周妃](https://www.sanguosha.cn/pc/hero-detail-663.html) | 可选 | 64 | 310 | 良姻 728、箜声 610 | 2 / 未核 / 未核 |
| 664 | [星王朗](https://www.sanguosha.cn/pc/hero-detail-664.html) | 可选 | 98 | 102 | 负隅 606、瞻势 504 | 2 / 未核 / 未核 |
| 665 | [势·曹真](https://www.sanguosha.cn/pc/hero-detail-665.html) | 可选 | 104 | 80 | 伺锋 2871 | 1 / 未核 / 未核 |
| 666 | [势·小乔](https://www.sanguosha.cn/pc/hero-detail-666.html) | 可选 | 77 | 90 | 合韵 135、音洄 206 | 2 / 未核 / 未核 |
| 667 | [界严颜](https://www.sanguosha.cn/pc/hero-detail-667.html) | 可选 | 85 | 3 | 拒战 604 | 1 / 未核 / 未核 |
| 668 | [崔琰毛玠](https://www.sanguosha.cn/pc/hero-detail-668.html) | 可选 | 87 | 83 | 奉迎 114、征辟 319 | 2 / 未核 / 未核 |
| 669 | [司马伷](https://www.sanguosha.cn/pc/hero-detail-669.html) | 可选 | 75 | 181 | 避锋 317、宿望 360 | 2 / 未核 / 未核 |
| 670 | [势·贺齐](https://www.sanguosha.cn/pc/hero-detail-670.html) | 可选 | 80 | 328 | 闪袭 423、绮胄 552 | 2 / 未核 / 未核 |
| 671 | [界王基](https://www.sanguosha.cn/pc/hero-detail-671.html) | 可选 | 69 | 101 | 奇制 106、进趋 536 | 2 / 未核 / 未核 |
| 672 | [势·赵云](https://www.sanguosha.cn/pc/hero-detail-672.html) | 可选 | 79 | 16 | 武翊 167、摧锋 362 | 2 / 未核 / 未核 |
| 673 | [势·陈群](https://www.sanguosha.cn/pc/hero-detail-673.html) | 可选 | 92 | 20 | 定品 412、法恩 878 | 2 / 未核 / 未核 |
| 674 | [谋郭攸之](https://www.sanguosha.cn/pc/hero-detail-674.html) | 可选 | 76 | 40 | 裨阙 221、忠纯 684 | 2 / 未核 / 未核 |
| 675 | [邴原](https://www.sanguosha.cn/pc/hero-detail-675.html) | 可选 | 80 | 212 | 秉德 326、清滔 302 | 2 / 未核 / 未核 |
| 691 | [苏越](https://www.sanguosha.cn/pc/hero-detail-691.html) | 可选 | 101 | 154 | 筑殿 432、罗材 443 | 2 / 未核 / 未核 |
| 692 | [星马岱](https://www.sanguosha.cn/pc/hero-detail-692.html) | 可选 | 86 | 6 | 隐锋 758、陇骁 476、决仇 82、马术 134 | 4 / 未核 / 未核 |
| 693 | [界郭皇后](https://www.sanguosha.cn/pc/hero-detail-693.html) | 未接入 | — | — | 矫诏、殚心 | — |
| 698 | [魔曹植](https://www.sanguosha.cn/pc/hero-detail-698.html) | 可选 | 79 | 56 | 维清 1131、式微 127、黍离 214 | 3 / 未核 / 未核 |
| 699 | [丁姝](https://www.sanguosha.cn/pc/hero-detail-699.html) | 未接入 | — | — | 照抚、泣留 | — |

## 国战

| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 1 | [刘备](https://www.sanguosha.cn/pc/hero-detail-1.html) | 可选 | 463 | 14 | 仁德 5181 | 1 / 未核 / 1 |
| 2 | [关羽](https://www.sanguosha.cn/pc/hero-detail-2.html) | 可选 | 510 | 15 | 武圣 1841 | 1 / 未核 / 1 |
| 3 | [张飞](https://www.sanguosha.cn/pc/hero-detail-3.html) | 可选 | 480 | 29 | 咆哮 725 | 1 / 未核 / 未核 |
| 4 | [诸葛亮](https://www.sanguosha.cn/pc/hero-detail-4.html) | 可选 | 547 | 14 | 观星 2637 | 1 / 未核 / 未核 |
| 6 | [马超](https://www.sanguosha.cn/pc/hero-detail-6.html) | 可选 | 528 | 27 | 马术 538 | 1 / 未核 / 未核 |
| 7 | [黄月英](https://www.sanguosha.cn/pc/hero-detail-7.html) | 可选 | 512 | 15 | 集智 2701、奇才 112 | 2 / 未核 / 1 |
| 8 | [孙权](https://www.sanguosha.cn/pc/hero-detail-8.html) | 可选 | 499 | 12 | 制衡 2687 | 1 / 未核 / 未核 |
| 9 | [甘宁](https://www.sanguosha.cn/pc/hero-detail-9.html) | 可选 | 466 | 62 | 奇袭 2572、奋威 458 | 2 / 未核 / 未核 |
| 13 | [大乔](https://www.sanguosha.cn/pc/hero-detail-13.html) | 可选 | 475 | 12 | 国色 2045、流离 849 | 2 / 未核 / 未核 |
| 15 | [曹操](https://www.sanguosha.cn/pc/hero-detail-15.html) | 可选 | 485 | 11 | 奸雄 1116 | 1 / 未核 / 未核 |
| 16 | [司马懿](https://www.sanguosha.cn/pc/hero-detail-16.html) | 可选 | 500 | 29 | 反馈 1298、鬼才 2806 | 2 / 未核 / 未核 |
| 17 | [夏侯惇](https://www.sanguosha.cn/pc/hero-detail-17.html) | 可选 | 518 | 30 | 刚烈 1799 | 1 / 未核 / 未核 |
| 18 | [张辽](https://www.sanguosha.cn/pc/hero-detail-18.html) | 可选 | 520 | 30 | 突袭 2439 | 1 / 未核 / 未核 |
| 19 | [许褚](https://www.sanguosha.cn/pc/hero-detail-19.html) | 可选 | 487 | 13 | 裸衣 2370 | 1 / 未核 / 1 |
| 20 | [郭嘉](https://www.sanguosha.cn/pc/hero-detail-20.html) | 可选 | 530 | 14 | 天妒 1069、遗计 1724 | 2 / 未核 / 未核 |
| 21 | [甄姬](https://www.sanguosha.cn/pc/hero-detail-21.html) | 可选 | 489 | 11 | 洛神 5713、倾国 718 | 2 / 未核 / 未核 |
| 22 | [华佗](https://www.sanguosha.cn/pc/hero-detail-22.html) | 可选 | 539 | 15 | 急救 942 | 1 / 未核 / 未核 |
| 23 | [吕布](https://www.sanguosha.cn/pc/hero-detail-23.html) | 可选 | 542 | 11 | 无双 2484 | 1 / 未核 / 未核 |
| 24 | [貂蝉](https://www.sanguosha.cn/pc/hero-detail-24.html) | 可选 | 510 | 31 | 闭月 2233、离间 1309 | 2 / 未核 / 未核 |
| 25 | [孙尚香](https://www.sanguosha.cn/pc/hero-detail-25.html) | 可选 | 530 | 27 | 枭姬 2334、结姻 3472 | 2 / 未核 / 未核 |
| 26 | [黄忠](https://www.sanguosha.cn/pc/hero-detail-26.html) | 可选 | 517 | 60 | 烈弓 1469 | 1 / 未核 / 未核 |
| 28 | [夏侯渊](https://www.sanguosha.cn/pc/hero-detail-28.html) | 可选 | 530 | 28 | 神速 4208 | 1 / 未核 / 未核 |
| 30 | [小乔](https://www.sanguosha.cn/pc/hero-detail-30.html) | 可选 | 503 | 14 | 红颜 127 | 1 / 未核 / 未核 |
| 32 | [张角](https://www.sanguosha.cn/pc/hero-detail-32.html) | 可选 | 480 | 27 | 雷击 566、鬼道 1801 | 2 / 未核 / 未核 |
| 34 | [典韦](https://www.sanguosha.cn/pc/hero-detail-34.html) | 可选 | 513 | 62 | 强袭 1141 | 1 / 未核 / 未核 |
| 35 | [荀彧](https://www.sanguosha.cn/pc/hero-detail-35.html) | 可选 | 487 | 12 | 驱虎 774、节命 1535 | 2 / 未核 / 未核 |
| 36 | [庞统](https://www.sanguosha.cn/pc/hero-detail-36.html) | 可选 | 498 | 13 | 连环 2301、涅槃 368 | 2 / 未核 / 未核 |
| 37 | [卧龙诸葛](https://www.sanguosha.cn/pc/hero-detail-37.html) | 可选 | 519 | 12 | 八阵 1610、火计 2133、看破 3494 | 3 / 未核 / 未核 |
| 38 | [太史慈](https://www.sanguosha.cn/pc/hero-detail-38.html) | 可选 | 548 | 31 | 天义 2397 | 1 / 未核 / 未核 |
| 39 | [庞德](https://www.sanguosha.cn/pc/hero-detail-39.html) | 可选 | 510 | 13 | 马术 514 | 1 / 未核 / 未核 |
| 40 | [颜良文丑](https://www.sanguosha.cn/pc/hero-detail-40.html) | 可选 | 528 | 13 | 双雄 3245 | 1 / 未核 / 未核 |
| 43 | [曹丕](https://www.sanguosha.cn/pc/hero-detail-43.html) | 可选 | 526 | 14 | 行殇 765、放逐 1597 | 2 / 未核 / 未核 |
| 44 | [孙坚](https://www.sanguosha.cn/pc/hero-detail-44.html) | 可选 | 537 | 11 | 英魂 1957 | 1 / 未核 / 未核 |
| 46 | [祝融](https://www.sanguosha.cn/pc/hero-detail-46.html) | 可选 | 520 | 28 | 巨象 1280、烈刃 496 | 2 / 未核 / 未核 |
| 47 | [孟获](https://www.sanguosha.cn/pc/hero-detail-47.html) | 可选 | 541 | 31 | 祸首 758、再起 2506 | 2 / 未核 / 未核 |
| 48 | [贾诩](https://www.sanguosha.cn/pc/hero-detail-48.html) | 可选 | 515 | 15 | 完杀 957、乱武 490 | 2 / 未核 / 未核 |
| 49 | [鲁肃](https://www.sanguosha.cn/pc/hero-detail-49.html) | 可选 | 540 | 12 | 好施 2265、缔盟 1900 | 2 / 未核 / 未核 |
| 50 | [张郃](https://www.sanguosha.cn/pc/hero-detail-50.html) | 可选 | 560 | 15 | 巧变 8382 | 1 / 未核 / 未核 |
| 51 | [邓艾](https://www.sanguosha.cn/pc/hero-detail-51.html) | 可选 | 540 | 11 | 屯田 3216、急袭 927、资粮 735 | 3 / 未核 / 未核 |
| 52 | [姜维](https://www.sanguosha.cn/pc/hero-detail-52.html) | 可选 | 512 | 31 | 挑衅 2048、天覆 487 | 2 / 未核 / 未核 |
| 53 | [刘禅](https://www.sanguosha.cn/pc/hero-detail-53.html) | 可选 | 509 | 30 | 享乐 0、放权 2352 | 2 / 未核 / 未核 |
| 54 | [孙策](https://www.sanguosha.cn/pc/hero-detail-54.html) | 可选 | 508 | 13 | 激昂 1420、鹰扬 381、魂殇 452 | 3 / 未核 / 未核 |
| 55 | [张昭张纮](https://www.sanguosha.cn/pc/hero-detail-55.html) | 可选 | 534 | 12 | 直谏 1784、固政 2161 | 2 / 未核 / 未核 |
| 57 | [蔡文姬](https://www.sanguosha.cn/pc/hero-detail-57.html) | 可选 | 510 | 31 | 悲歌 2658、断肠 0 | 2 / 未核 / 未核 |
| 67 | [SP庞德](https://www.sanguosha.cn/pc/hero-detail-67.html) | 未接入 | — | — | 马术 | — |
| 68 | [SP关羽](https://www.sanguosha.cn/pc/hero-detail-68.html) | 未接入 | — | — | 武圣 | — |
| 71 | [SP貂蝉](https://www.sanguosha.cn/pc/hero-detail-71.html) | 未接入 | — | — | 闭月 | — |
| 82 | [乐进](https://www.sanguosha.cn/pc/hero-detail-82.html) | 可选 | 530 | 46 | 骁果 2414 | 1 / 未核 / 未核 |
| 87 | [丁奉](https://www.sanguosha.cn/pc/hero-detail-87.html) | 可选 | 494 | 13 | 短兵 0、奋迅 2939 | 2 / 未核 / 未核 |
| 88 | [潘凤](https://www.sanguosha.cn/pc/hero-detail-88.html) | 可选 | 472 | 59 | 狂斧 734 | 1 / 未核 / 未核 |
| 92 | [何太后](https://www.sanguosha.cn/pc/hero-detail-92.html) | 可选 | 507 | 27 | 鸩毒 2853、戚乱 330 | 2 / 未核 / 未核 |
| 106 | [马谡](https://www.sanguosha.cn/pc/hero-detail-106.html) | 可选 | 517 | 13 | 制蛮 3518、散谣 2452 | 2 / 未核 / 未核 |
| 113 | [荀攸](https://www.sanguosha.cn/pc/hero-detail-113.html) | 可选 | 517 | 14 | 奇策 921、智愚 1005 | 2 / 未核 / 未核 |
| 138 | [马岱](https://www.sanguosha.cn/pc/hero-detail-138.html) | 未接入 | — | — | 马术 | — |
| 147 | [界·周泰](https://www.sanguosha.cn/pc/hero-detail-147.html) | 可选 | 514 | 31 | 不屈 2724、奋激 3220 | 2 / 未核 / 未核 |
| 149 | [界·张角](https://www.sanguosha.cn/pc/hero-detail-149.html) | 未接入 | — | — | 鬼道 | — |
| 152 | [界·刘备](https://www.sanguosha.cn/pc/hero-detail-152.html) | 可选 | 495 | 61 | 仁德 4713 | 1 / 未核 / 未核 |
| 156 | [界·马超](https://www.sanguosha.cn/pc/hero-detail-156.html) | 未接入 | — | — | 马术 | — |
| 158 | [界·甘宁](https://www.sanguosha.cn/pc/hero-detail-158.html) | 未接入 | — | — | 奇袭 | — |
| 161 | [界·周瑜](https://www.sanguosha.cn/pc/hero-detail-161.html) | 可选 | 490 | 61 | 英姿 2393、反间 2110 | 2 / 未核 / 未核 |
| 162 | [界·大乔](https://www.sanguosha.cn/pc/hero-detail-162.html) | 未接入 | — | — | 流离 | — |
| 165 | [界·司马懿](https://www.sanguosha.cn/pc/hero-detail-165.html) | 可选 | 551 | 15 | 鬼才 3350、反馈 1504 | 2 / 未核 / 未核 |
| 166 | [界·夏侯惇](https://www.sanguosha.cn/pc/hero-detail-166.html) | 未接入 | — | — | 刚烈 | — |
| 169 | [界·郭嘉](https://www.sanguosha.cn/pc/hero-detail-169.html) | 未接入 | — | — | 天妒 | — |
| 170 | [李典](https://www.sanguosha.cn/pc/hero-detail-170.html) | 可选 | 540 | 14 | 恂恂 2504、忘隙 3728 | 2 / 未核 / 未核 |
| 171 | [界·华佗](https://www.sanguosha.cn/pc/hero-detail-171.html) | 未接入 | — | — | 急救 | — |
| 172 | [界·吕布](https://www.sanguosha.cn/pc/hero-detail-172.html) | 未接入 | — | — | 无双 | — |
| 215 | [戏志才](https://www.sanguosha.cn/pc/hero-detail-215.html) | 未接入 | — | — | 天妒 | — |
| 236 | [界·孙尚香](https://www.sanguosha.cn/pc/hero-detail-236.html) | 未接入 | — | — | 枭姬 | — |
| 237 | [界·甄姬](https://www.sanguosha.cn/pc/hero-detail-237.html) | 未接入 | — | — | 洛神、倾国 | — |
| 238 | [界·貂蝉](https://www.sanguosha.cn/pc/hero-detail-238.html) | 未接入 | — | — | 离间 | — |
| 247 | [马云騄](https://www.sanguosha.cn/pc/hero-detail-247.html) | 未接入 | — | — | 马术 | — |
| 257 | [界·伊籍](https://www.sanguosha.cn/pc/hero-detail-257.html) | 待核来源 | — | — | 机捷、急援 | — |
| 262 | [界·卧龙诸葛](https://www.sanguosha.cn/pc/hero-detail-262.html) | 未接入 | — | — | 八阵 | — |
| 264 | [界·荀彧](https://www.sanguosha.cn/pc/hero-detail-264.html) | 未接入 | — | — | 驱虎 | — |
| 267 | [界·庞德](https://www.sanguosha.cn/pc/hero-detail-267.html) | 未接入 | — | — | 马术、鞬出 | — |
| 276 | [界·孟获](https://www.sanguosha.cn/pc/hero-detail-276.html) | 未接入 | — | — | 祸首 | — |
| 277 | [界·祝融](https://www.sanguosha.cn/pc/hero-detail-277.html) | 未接入 | — | — | 巨象 | — |
| 283 | [界·孙坚](https://www.sanguosha.cn/pc/hero-detail-283.html) | 未接入 | — | — | 英魂 | — |
| 292 | [界·蔡文姬](https://www.sanguosha.cn/pc/hero-detail-292.html) | 未接入 | — | — | 断肠 | — |
| 293 | [沙摩柯](https://www.sanguosha.cn/pc/hero-detail-293.html) | 未接入 | — | — | 蒺藜 | — |
| 295 | [界·孙策](https://www.sanguosha.cn/pc/hero-detail-295.html) | 未接入 | — | — | 激昂 | — |
| 296 | [界·张昭张纮](https://www.sanguosha.cn/pc/hero-detail-296.html) | 未接入 | — | — | 固政 | — |
| 297 | [界·刘禅](https://www.sanguosha.cn/pc/hero-detail-297.html) | 未接入 | — | — | 享乐 | — |
| 308 | [界·魏延](https://www.sanguosha.cn/pc/hero-detail-308.html) | 可选 | 485 | 47 | 狂骨 1291 | 1 / 未核 / 未核 |
| 311 | [界·小乔](https://www.sanguosha.cn/pc/hero-detail-311.html) | 可选 | 496 | 15 | 天香 945、红颜 1471 | 2 / 未核 / 未核 |
| 314 | [甘夫人](https://www.sanguosha.cn/pc/hero-detail-314.html) | 可选 | 544 | 15 | 淑慎 1180、神智 1890 | 2 / 未核 / 未核 |
| 316 | [孔融](https://www.sanguosha.cn/pc/hero-detail-316.html) | 可选 | 526 | 11 | 名士 262、礼让 3169 | 2 / 未核 / 未核 |
| 317 | [纪灵](https://www.sanguosha.cn/pc/hero-detail-317.html) | 可选 | 527 | 59 | 双刃 2321 | 1 / 未核 / 未核 |
| 318 | [田丰](https://www.sanguosha.cn/pc/hero-detail-318.html) | 可选 | 498 | 30 | 死谏 1430、随势 907 | 2 / 未核 / 未核 |
| 319 | [邹氏](https://www.sanguosha.cn/pc/hero-detail-319.html) | 可选 | 532 | 14 | 祸水 0、倾城 0 | 2 / 未核 / 未核 |
| 320 | [蒋琬费祎](https://www.sanguosha.cn/pc/hero-detail-320.html) | 可选 | 505 | 12 | 生息 1504、守成 1177 | 2 / 未核 / 未核 |
| 321 | [臧霸](https://www.sanguosha.cn/pc/hero-detail-321.html) | 可选 | 523 | 45 | 横江 54 | 1 / 未核 / 未核 |
| 322 | [糜夫人](https://www.sanguosha.cn/pc/hero-detail-322.html) | 可选 | 478 | 14 | 闺秀 601、存嗣 449 | 2 / 未核 / 未核 |
| 323 | [陈武董袭](https://www.sanguosha.cn/pc/hero-detail-323.html) | 可选 | 514 | 15 | 断绁 1628、奋命 1723 | 2 / 未核 / 未核 |
| 324 | [张任](https://www.sanguosha.cn/pc/hero-detail-324.html) | 可选 | 531 | 15 | 穿心 1260、锋矢 2384 | 2 / 未核 / 未核 |
| 325 | [蒋钦](https://www.sanguosha.cn/pc/hero-detail-325.html) | 可选 | 512 | 11 | 尚义 2481、鸟翔 686 | 2 / 未核 / 未核 |
| 326 | [李傕郭汜](https://www.sanguosha.cn/pc/hero-detail-326.html) | 未接入 | — | — | 凶算 | — |
| 327 | [吕范](https://www.sanguosha.cn/pc/hero-detail-327.html) | 可选 | 512 | 43 | 调度 3626、典财 382 | 2 / 未核 / 未核 |
| 472 | [傅佥](https://www.sanguosha.cn/pc/hero-detail-472.html) | 待核来源 | — | — | 破降 | — |
| 473 | [阮慧](https://www.sanguosha.cn/pc/hero-detail-473.html) | 待核来源 | — | — | 明察 | — |
| 494 | [马日磾](https://www.sanguosha.cn/pc/hero-detail-494.html) | 待核来源 | — | — | 承业 | — |
| 495 | [王濬](https://www.sanguosha.cn/pc/hero-detail-495.html) | 待核来源 | — | — | 筑舰 | — |
| 498 | [谋·曹操](https://www.sanguosha.cn/pc/hero-detail-498.html) | 待核来源 | — | — | 奸雄、清正、护驾 | — |
| 499 | [谋·曹仁](https://www.sanguosha.cn/pc/hero-detail-499.html) | 待核来源 | — | — | 据守、解围 | — |
| 500 | [谋·周瑜](https://www.sanguosha.cn/pc/hero-detail-500.html) | 待核来源 | — | — | 英姿、反间 | — |
| 501 | [谋·甄姬](https://www.sanguosha.cn/pc/hero-detail-501.html) | 待核来源 | — | — | 洛神、倾国 | — |
| 502 | [曹嵩](https://www.sanguosha.cn/pc/hero-detail-502.html) | 待核来源 | — | — | 亿金、惯纵 | — |
| 503 | [界·吴懿](https://www.sanguosha.cn/pc/hero-detail-503.html) | 待核来源 | — | — | 奔袭 | — |
| 504 | [裴秀](https://www.sanguosha.cn/pc/hero-detail-504.html) | 待核来源 | — | — | 行图、爵制 | — |
| 505 | [界·朱治](https://www.sanguosha.cn/pc/hero-detail-505.html) | 待核来源 | — | — | 安国 | — |
| 555 | [杨阜](https://www.sanguosha.cn/pc/hero-detail-555.html) | 待核来源 | — | — | 借兵、扞难 | — |
| 556 | [谋·大乔](https://www.sanguosha.cn/pc/hero-detail-556.html) | 待核来源 | — | — | 国色、流离 | — |
| 562 | [郭女王](https://www.sanguosha.cn/pc/hero-detail-562.html) | 待核来源 | — | — | 易宠、诬诽 | — |
| 563 | [星·魏延](https://www.sanguosha.cn/pc/hero-detail-563.html) | 待核来源 | — | — | 孤厉、骜肆 | — |
| 564 | [界·朱桓](https://www.sanguosha.cn/pc/hero-detail-564.html) | 待核来源 | — | — | 奋励、平寇 | — |

## 单挑擂台专属

| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 299 | [何进](https://www.sanguosha.cn/pc/hero-detail-299.html) | 可选 | 30 | 811102 | 谋诛 218、延祸 37 | 2 / 未核 / 未核 |
| 300 | [牛金](https://www.sanguosha.cn/pc/hero-detail-300.html) | 可选 | 51 | 811101 | 挫锐 101、裂围 28 | 2 / 未核 / 未核 |
| 301 | [韩遂](https://www.sanguosha.cn/pc/hero-detail-301.html) | 可选 | 24 | 811105 | 逆乱 188、骁袭 24 | 2 / 未核 / 未核 |

## 待核玩法

| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 653 | [朱绩](https://www.sanguosha.cn/pc/hero-detail-653.html) | 待核来源 | — | — | — | — |
| 659 | [马腾](https://www.sanguosha.cn/pc/hero-detail-659.html) | 待核来源 | — | — | — | — |
