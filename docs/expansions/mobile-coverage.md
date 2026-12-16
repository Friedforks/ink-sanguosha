# 移动版逐将与逐技能验收

以[官网总表](https://www.sanguosha.cn/pc/hero-list.html)的 593 个 ID 为基准。身份和国战分别核对，另有 2 个 ID 缺少玩法证据。数据采集截至 2026-12-13T04:07:41.126Z。

| 模式 | 版本 | 可选 | 未接入 | 待核来源 | 可选但有差异 | 满 10 局 | 已登记技能 / 总条目 | 观察到技能事件 | 定向引擎通过 | 房间定向通过 | Flash 抽检通过 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 身份／军八 | 591 | 226 | 361 | 4 | 0 | 226 | 422 / 1182 | 382 | 422 | 1 | 89 |
| 国战 | 116 | 39 | 44 | 33 | 0 | 39 | 60 / 167 | 56 | 60 | 0 | 4 |

可选指本地手杀池。逐技能记录、经典版映射、来源及冲突原因见[完整 JSON](mobile-coverage.json)。

整局列统计实际登场的已结束牌局。技能后的数字统计能唯一归属的公开技能事件，0 表示未观察到，— 表示缺少可用统计。被动技能可能没有公开事件。定向栏只采纳能精确关联模式、官方 ID 和技能名的测试结果。未核指缺少这种证据。

运行 `node --import tsx scripts/mobile-coverage.ts --write` 重新生成。引擎指纹变化后需重跑整局统计。用 `node --import tsx scripts/simulate-mobile.ts --case <样局编号>` 可复现该武将登场的一局。

[整局回归](mobile-simulation.json)共完成 20000 局，其中手杀 10000 局、经典 10000 局。失败 0 局。下表只关联手杀对局。

[定向测试记录](mobile-checks.json)按技能分别列出引擎和房间结果。

[Flash 抽检](mobile-samples.json)计入可选池的样本中，通过 93 个技能，未通过 1 个技能。抽检只衡量模型的选项判断。

## 整局日志中没有观察到公开事件的技能

部分锁定技直接改变合法选项，不产生单独的发动记录。以下清单便于补充场景测试。

### 身份／军八（40 项）

每个可选版本至少出场 152 局。

诸葛亮「空城」、陆逊「谦逊」、曹丕「颂威」、董卓「暴虐」、贾诩「帷幕」、刘禅「享乐」、左慈「化身」、SP公孙瓒「义从」、夏侯霸「豹变」、丁奉「短兵」、曹植「落英」、法正「恩怨」、王异「秘计」、刘表「宗室」、钟会「权计」、神诸葛亮「七星」、神曹操「飞影」、神司马懿「忍戒」、界·赵云「涯角」、SP徐庶「诛害」、界·陆逊「谦逊」、界·陆逊「连营」、界·曹操「奸雄」、界·司马懿「反馈」、界·夏侯惇「刚烈」、界·夏侯惇「清俭」、界·张辽「突袭」、界·郭嘉「遗计」、李典「恂恂」、李典「忘隙」、公孙瓒「趫猛」、公孙瓒「义从」、陆绩「怀橘」、许攸「寸目」、诸葛瞻「父荫」、陆抗「谦节」、界·曹植「落英」、势·邓艾「屯田」、势·邓艾「凿险」、神姜维「天涛」。

### 国战（4 项）

每个可选版本至少出场 906 局。

刘禅「享乐」、蔡文姬「断肠」、邹氏「祸水」、邹氏「倾城」。

## 国战版本依据

[标准场公布名单](https://www.sanguosha.cn/pc/news-detail-2152.html)记录 2025 年 9 月的 60 将。图鉴的国战标签用于分栏，不能据此认定标准场现役资格。
2026-12-12 复查公告发现 15 项与图鉴规则有差异，暂缓开放。另有 7 个公告条目无法绑定图鉴中的国战 ID，见[公告对照](mobile-kingdom-notices.json)。

官方接口的 life 只用于身份体力。[夏侯惇公告](https://www.sanguosha.cn/pc/news-detail-2152.html)明确除旧国战外为 2.5 鱼。当前可选池另有 38 将沿用本地国战体力，尚缺移动版体力依据。马岱（138）与戏志才（215）在官网国战栏分别只列马术与天妒，两人的国战体力均保留待核。

| ID | 武将 | 公告 | 改动 |
| ---: | --- | --- | --- |
| 2 | 关羽 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 图鉴旧版仅有红牌转杀。标准场按公告新版，保留红牌转普通杀，另使使用方块杀时不受距离限制。 |
| 7 | 黄月英 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 图鉴保留旧版的锦囊类别限制。标准场按公告新版，所有直接使用的实体锦囊均可触发集智，包括延时锦囊。转化牌和虚拟牌除外。 |
| 9 | 甘宁 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 新增首次明置时的同势力标记。 |
| 17 | 夏侯惇 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 公告明确将单将体力从 2 调整为 2.5。 |
| 19 | 许褚 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 图鉴仍沿用少摸一张的旧版。标准场按公告新版，在摸牌阶段结束时可弃一张牌，使本回合使用杀或决斗对目标造成的伤害增加一点。 |
| 26 | 黄忠 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 新增乘势伤害加成。 |
| 28 | 夏侯渊 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 跳过出牌阶段时不再要求弃装备。 |
| 34 | 典韦 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 自身代价从失去体力改为对自己造成伤害。 |
| 43 | 曹丕 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 公告调整放逐，图鉴国战栏只列行殇。 |
| 52 | 姜维 | [2026-08-28](https://www.sanguosha.cn/pc/news-detail-2368.html) | 公告列出主将阵法技，图鉴国战栏仅列挑衅。 |
| 82 | 乐进 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 对方弃装备时乐进摸牌，与现行图鉴一致。 |
| 87 | 丁奉 | [2026-07-03](https://www.sanguosha.cn/pc/news-detail-2342.html) | 改至出牌阶段开始，无弃牌代价。 |
| 88 | 潘凤 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 增加获得牌的选择并调整可选区域。 |
| 314 | 甘夫人 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 调整目标阵营并增加一次失去多张牌的触发条件。 |
| 317 | 纪灵 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 未赢拼点时改为限制对其他人用牌。 |
| 318 | 田丰 | [2025-09-19](https://www.sanguosha.cn/pc/news-detail-2152.html) | 友方死亡时增加弃掉全部手牌的选择。 |
| 321 | 臧霸 | [2026-12-03](https://www.sanguosha.cn/pc/news-detail-2446.html) | 改为属性伤害后解除连环时发动。 |
| 322 | 糜夫人 | [2026-12-03](https://www.sanguosha.cn/pc/news-detail-2446.html) | 调整摸牌顺序及勇决的发动条件。 |
| 324 | 张任 | [2026-08-28](https://www.sanguosha.cn/pc/news-detail-2368.html) | 重制伤害后和围攻时的两项技能。 |
| 325 | 蒋钦 | [2026-08-28](https://www.sanguosha.cn/pc/news-detail-2368.html) | 调整红色杀及围攻时的响应条件。 |

## 身份／军八

| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 1 | [刘备](https://www.sanguosha.cn/pc/hero-detail-1.html) | 可选 | 318 | 2 | 仁德 3591、激将 1101 | 2 / 未核 / 未核 |
| 2 | [关羽](https://www.sanguosha.cn/pc/hero-detail-2.html) | 可选 | 180 | 19 | 武圣 565 | 1 / 未核 / 未核 |
| 3 | [张飞](https://www.sanguosha.cn/pc/hero-detail-3.html) | 可选 | 177 | 53 | 咆哮 252 | 1 / 未核 / 未核 |
| 4 | [诸葛亮](https://www.sanguosha.cn/pc/hero-detail-4.html) | 可选 | 185 | 51 | 观星 894、空城 0 | 2 / 未核 / 未核 |
| 5 | [赵云](https://www.sanguosha.cn/pc/hero-detail-5.html) | 可选 | 196 | 6 | 龙胆 595 | 1 / 未核 / 未核 |
| 6 | [马超](https://www.sanguosha.cn/pc/hero-detail-6.html) | 可选 | 168 | 3 | 马术 233、铁骑 538 | 2 / 未核 / 未核 |
| 7 | [黄月英](https://www.sanguosha.cn/pc/hero-detail-7.html) | 可选 | 202 | 39 | 集智 966、奇才 66 | 2 / 未核 / 未核 |
| 8 | [孙权](https://www.sanguosha.cn/pc/hero-detail-8.html) | 可选 | 328 | 5 | 制衡 1854、救援 14 | 2 / 未核 / 未核 |
| 9 | [甘宁](https://www.sanguosha.cn/pc/hero-detail-9.html) | 可选 | 213 | 9 | 奇袭 1085 | 1 / 未核 / 未核 |
| 10 | [吕蒙](https://www.sanguosha.cn/pc/hero-detail-10.html) | 可选 | 207 | 20 | 克己 112 | 1 / 未核 / 未核 |
| 11 | [黄盖](https://www.sanguosha.cn/pc/hero-detail-11.html) | 可选 | 202 | 85 | 苦肉 1268 | 1 / 未核 / 未核 |
| 12 | [周瑜](https://www.sanguosha.cn/pc/hero-detail-12.html) | 可选 | 191 | 36 | 英姿 673、反间 670 | 2 / 未核 / 未核 |
| 13 | [大乔](https://www.sanguosha.cn/pc/hero-detail-13.html) | 可选 | 193 | 26 | 国色 571、流离 322 | 2 / 未核 / 未核 |
| 14 | [陆逊](https://www.sanguosha.cn/pc/hero-detail-14.html) | 可选 | 210 | 6 | 谦逊 0、连营 598 | 2 / 未核 / 未核 |
| 15 | [曹操](https://www.sanguosha.cn/pc/hero-detail-15.html) | 可选 | 307 | 35 | 奸雄 939、护驾 308 | 2 / 未核 / 未核 |
| 16 | [司马懿](https://www.sanguosha.cn/pc/hero-detail-16.html) | 可选 | 192 | 41 | 反馈 464、鬼才 773 | 2 / 未核 / 未核 |
| 17 | [夏侯惇](https://www.sanguosha.cn/pc/hero-detail-17.html) | 可选 | 195 | 66 | 刚烈 568 | 1 / 未核 / 未核 |
| 18 | [张辽](https://www.sanguosha.cn/pc/hero-detail-18.html) | 可选 | 227 | 40 | 突袭 1048 | 1 / 未核 / 未核 |
| 19 | [许褚](https://www.sanguosha.cn/pc/hero-detail-19.html) | 可选 | 194 | 3 | 裸衣 758 | 1 / 未核 / 未核 |
| 20 | [郭嘉](https://www.sanguosha.cn/pc/hero-detail-20.html) | 可选 | 217 | 17 | 天妒 240、遗计 650 | 2 / 未核 / 未核 |
| 21 | [甄姬](https://www.sanguosha.cn/pc/hero-detail-21.html) | 可选 | 222 | 114 | 洛神 1922、倾国 296 | 2 / 未核 / 未核 |
| 22 | [华佗](https://www.sanguosha.cn/pc/hero-detail-22.html) | 可选 | 201 | 42 | 急救 245、青囊 974 | 2 / 未核 / 未核 |
| 23 | [吕布](https://www.sanguosha.cn/pc/hero-detail-23.html) | 可选 | 205 | 185 | 无双 844 | 1 / 未核 / 未核 |
| 24 | [貂蝉](https://www.sanguosha.cn/pc/hero-detail-24.html) | 可选 | 188 | 70 | 闭月 634、离间 594 | 2 / 未核 / 未核 |
| 25 | [孙尚香](https://www.sanguosha.cn/pc/hero-detail-25.html) | 可选 | 202 | 39 | 枭姬 293、结姻 936 | 2 / 未核 / 未核 |
| 26 | [黄忠](https://www.sanguosha.cn/pc/hero-detail-26.html) | 可选 | 202 | 32 | 烈弓 555 | 1 / 未核 / 未核 |
| 27 | [魏延](https://www.sanguosha.cn/pc/hero-detail-27.html) | 可选 | 188 | 6 | 狂骨 289 | 1 / 未核 / 未核 |
| 28 | [夏侯渊](https://www.sanguosha.cn/pc/hero-detail-28.html) | 可选 | 207 | 52 | 神速 984 | 1 / 未核 / 未核 |
| 29 | [曹仁](https://www.sanguosha.cn/pc/hero-detail-29.html) | 可选 | 191 | 136 | 据守 668 | 1 / 未核 / 未核 |
| 30 | [小乔](https://www.sanguosha.cn/pc/hero-detail-30.html) | 可选 | 180 | 37 | 天香 302、红颜 199 | 2 / 未核 / 未核 |
| 31 | [周泰](https://www.sanguosha.cn/pc/hero-detail-31.html) | 可选 | 188 | 2 | 不屈 372 | 1 / 未核 / 未核 |
| 32 | [张角](https://www.sanguosha.cn/pc/hero-detail-32.html) | 可选 | 345 | 3 | 雷击 675、鬼道 1366、黄天 410 | 3 / 未核 / 未核 |
| 33 | [于吉](https://www.sanguosha.cn/pc/hero-detail-33.html) | 可选 | 198 | 38 | 蛊惑 1870 | 1 / 未核 / 未核 |
| 34 | [典韦](https://www.sanguosha.cn/pc/hero-detail-34.html) | 可选 | 182 | 16 | 强袭 495 | 1 / 未核 / 未核 |
| 35 | [荀彧](https://www.sanguosha.cn/pc/hero-detail-35.html) | 可选 | 207 | 74 | 驱虎 466、节命 736 | 2 / 未核 / 未核 |
| 36 | [庞统](https://www.sanguosha.cn/pc/hero-detail-36.html) | 可选 | 189 | 99 | 连环 670、涅槃 132 | 2 / 未核 / 未核 |
| 37 | [卧龙诸葛](https://www.sanguosha.cn/pc/hero-detail-37.html) | 可选 | 181 | 24 | 八阵 525、火计 657、看破 825 | 3 / 未核 / 未核 |
| 38 | [太史慈](https://www.sanguosha.cn/pc/hero-detail-38.html) | 可选 | 206 | 162 | 天义 902 | 1 / 未核 / 未核 |
| 39 | [庞德](https://www.sanguosha.cn/pc/hero-detail-39.html) | 可选 | 230 | 0 | 马术 324、猛进 251 | 2 / 未核 / 未核 |
| 40 | [颜良文丑](https://www.sanguosha.cn/pc/hero-detail-40.html) | 可选 | 202 | 56 | 双雄 1060 | 1 / 未核 / 未核 |
| 41 | [袁绍](https://www.sanguosha.cn/pc/hero-detail-41.html) | 可选 | 315 | 2 | 乱击 977、血裔 21 | 2 / 未核 / 未核 |
| 42 | [徐晃](https://www.sanguosha.cn/pc/hero-detail-42.html) | 可选 | 189 | 4 | 断粮 681 | 1 / 未核 / 未核 |
| 43 | [曹丕](https://www.sanguosha.cn/pc/hero-detail-43.html) | 可选 | 300 | 55 | 行殇 531、放逐 1015、颂威 0 | 3 / 未核 / 未核 |
| 44 | [孙坚](https://www.sanguosha.cn/pc/hero-detail-44.html) | 可选 | 209 | 85 | 英魂 689 | 1 / 未核 / 未核 |
| 45 | [董卓](https://www.sanguosha.cn/pc/hero-detail-45.html) | 可选 | 342 | 8 | 酒池 873、肉林 275、崩坏 1927、暴虐 0 | 4 / 未核 / 未核 |
| 46 | [祝融](https://www.sanguosha.cn/pc/hero-detail-46.html) | 可选 | 191 | 52 | 巨象 642、烈刃 198 | 2 / 未核 / 未核 |
| 47 | [孟获](https://www.sanguosha.cn/pc/hero-detail-47.html) | 可选 | 189 | 4 | 祸首 395、再起 865 | 2 / 未核 / 未核 |
| 48 | [贾诩](https://www.sanguosha.cn/pc/hero-detail-48.html) | 可选 | 200 | 4 | 完杀 321、乱武 195、帷幕 0 | 3 / 未核 / 未核 |
| 49 | [鲁肃](https://www.sanguosha.cn/pc/hero-detail-49.html) | 可选 | 152 | 22 | 好施 509、缔盟 464 | 2 / 未核 / 未核 |
| 50 | [张郃](https://www.sanguosha.cn/pc/hero-detail-50.html) | 可选 | 211 | 49 | 巧变 2245 | 1 / 未核 / 未核 |
| 51 | [邓艾](https://www.sanguosha.cn/pc/hero-detail-51.html) | 可选 | 174 | 8 | 屯田 839、凿险 98 | 2 / 未核 / 未核 |
| 52 | [姜维](https://www.sanguosha.cn/pc/hero-detail-52.html) | 可选 | 195 | 2 | 挑衅 780、志继 115 | 2 / 未核 / 未核 |
| 53 | [刘禅](https://www.sanguosha.cn/pc/hero-detail-53.html) | 可选 | 190 | 34 | 享乐 0、放权 572、若愚 12 | 3 / 未核 / 未核 |
| 54 | [孙策](https://www.sanguosha.cn/pc/hero-detail-54.html) | 可选 | 299 | 19 | 激昂 1137、魂姿 140、制霸 303 | 3 / 未核 / 未核 |
| 55 | [张昭张纮](https://www.sanguosha.cn/pc/hero-detail-55.html) | 可选 | 210 | 9 | 直谏 495、固政 883 | 2 / 未核 / 未核 |
| 56 | [左慈](https://www.sanguosha.cn/pc/hero-detail-56.html) | 可选 | 203 | 1 | 化身 0、新生 577 | 2 / 未核 / 未核 |
| 57 | [蔡文姬](https://www.sanguosha.cn/pc/hero-detail-57.html) | 可选 | 176 | 19 | 悲歌 969、断肠 135 | 2 / 未核 / 未核 |
| 58 | [孙茹](https://www.sanguosha.cn/pc/hero-detail-58.html) | 未接入 | — | — | 影箭、释衅 | — |
| 59 | [凌操](https://www.sanguosha.cn/pc/hero-detail-59.html) | 可选 | 186 | 84 | 独进 891 | 1 / 未核 / 1 |
| 60 | [伏完](https://www.sanguosha.cn/pc/hero-detail-60.html) | 可选 | 195 | 72 | 谋溃 620 | 1 / 未核 / 1 |
| 61 | [刘协](https://www.sanguosha.cn/pc/hero-detail-61.html) | 未接入 | — | — | 天命、密诏 | — |
| 62 | [灵雎](https://www.sanguosha.cn/pc/hero-detail-62.html) | 未接入 | — | — | 竭缘、焚心 | — |
| 63 | [界·袁术](https://www.sanguosha.cn/pc/hero-detail-63.html) | 未接入 | — | — | 庸肆、觊玺 | — |
| 64 | [SP公孙瓒](https://www.sanguosha.cn/pc/hero-detail-64.html) | 可选 | 212 | 21 | 义从 0 | 1 / 未核 / 有失败 |
| 65 | [SP孙尚香](https://www.sanguosha.cn/pc/hero-detail-65.html) | 可选 | 195 | 68 | 良助 536、返乡 118 | 2 / 未核 / 1 |
| 66 | [杨修](https://www.sanguosha.cn/pc/hero-detail-66.html) | 可选 | 192 | 25 | 啖酪 814、鸡肋 412 | 2 / 未核 / 2 |
| 67 | [SP庞德](https://www.sanguosha.cn/pc/hero-detail-67.html) | 未接入 | — | — | 马术、决死 | — |
| 68 | [SP关羽](https://www.sanguosha.cn/pc/hero-detail-68.html) | 可选 | 188 | 181 | 武圣 621、单骑 87 | 2 / 未核 / 2 |
| 69 | [SP马超](https://www.sanguosha.cn/pc/hero-detail-69.html) | 未接入 | — | — | 追击、誓仇 | — |
| 70 | [SP赵云](https://www.sanguosha.cn/pc/hero-detail-70.html) | 可选 | 199 | 6 | 龙胆 545、冲阵 386 | 2 / 未核 / 2 |
| 71 | [SP貂蝉](https://www.sanguosha.cn/pc/hero-detail-71.html) | 可选 | 175 | 50 | 离魂 330、闭月 349 | 2 / 未核 / 2 |
| 72 | [SP贾诩](https://www.sanguosha.cn/pc/hero-detail-72.html) | 未接入 | — | — | 缜略、间书、拥嫡 | — |
| 73 | [SP曹仁](https://www.sanguosha.cn/pc/hero-detail-73.html) | 未接入 | — | — | 伪溃、励战 | — |
| 74 | [SP蔡文姬](https://www.sanguosha.cn/pc/hero-detail-74.html) | 未接入 | — | — | 陈情、默识 | — |
| 75 | [陈琳](https://www.sanguosha.cn/pc/hero-detail-75.html) | 可选 | 185 | 18 | 笔伐 465、颂词 1109 | 2 / 未核 / 未核 |
| 76 | [曹洪](https://www.sanguosha.cn/pc/hero-detail-76.html) | 可选 | 224 | 134 | 援护 505 | 1 / 未核 / 1 |
| 77 | [关银屏](https://www.sanguosha.cn/pc/hero-detail-77.html) | 未接入 | — | — | 雪恨、虎啸、武继 | — |
| 78 | [夏侯霸](https://www.sanguosha.cn/pc/hero-detail-78.html) | 可选 | 212 | 16 | 豹变 0 | 1 / 未核 / 1 |
| 79 | [大乔小乔](https://www.sanguosha.cn/pc/hero-detail-79.html) | 未接入 | — | — | 星舞、落雁 | — |
| 80 | [诸葛恪](https://www.sanguosha.cn/pc/hero-detail-80.html) | 可选 | 212 | 18 | 傲才 1287、黩武 612 | 2 / 未核 / 1 |
| 81 | [张宝](https://www.sanguosha.cn/pc/hero-detail-81.html) | 可选 | 192 | 84 | 咒缚 1055、影兵 452 | 2 / 未核 / 1 |
| 82 | [乐进](https://www.sanguosha.cn/pc/hero-detail-82.html) | 可选 | 211 | 17 | 骁果 1063 | 1 / 未核 / 1 |
| 83 | [曹昂](https://www.sanguosha.cn/pc/hero-detail-83.html) | 可选 | 196 | 10 | 慷忾 2075 | 1 / 未核 / 未核 |
| 84 | [诸葛瑾](https://www.sanguosha.cn/pc/hero-detail-84.html) | 可选 | 195 | 20 | 缓释 769、弘援 615、明哲 570 | 3 / 未核 / 2 |
| 85 | [张星彩](https://www.sanguosha.cn/pc/hero-detail-85.html) | 未接入 | — | — | 甚贤、枪舞 | — |
| 86 | [祖茂](https://www.sanguosha.cn/pc/hero-detail-86.html) | 未接入 | — | — | 引兵、绝地 | — |
| 87 | [丁奉](https://www.sanguosha.cn/pc/hero-detail-87.html) | 可选 | 189 | 35 | 短兵 0、奋迅 724 | 2 / 未核 / 未核 |
| 88 | [潘凤](https://www.sanguosha.cn/pc/hero-detail-88.html) | 可选 | 216 | 0 | 狂斧 106 | 1 / 未核 / 未核 |
| 89 | [马良](https://www.sanguosha.cn/pc/hero-detail-89.html) | 可选 | 178 | 69 | 自书 1696、应援 1643 | 2 / 未核 / 1 |
| 90 | [诸葛诞](https://www.sanguosha.cn/pc/hero-detail-90.html) | 可选 | 186 | 5 | 功獒 468、举义 97 | 2 / 未核 / 2 |
| 91 | [程昱](https://www.sanguosha.cn/pc/hero-detail-91.html) | 可选 | 218 | 134 | 设伏 1116、贲育 491 | 2 / 未核 / 2 |
| 92 | [何太后](https://www.sanguosha.cn/pc/hero-detail-92.html) | 可选 | 204 | 57 | 鸩毒 1120、戚乱 75 | 2 / 未核 / 1 |
| 93 | [留赞](https://www.sanguosha.cn/pc/hero-detail-93.html) | 可选 | 191 | 102 | 奋音 995 | 1 / 未核 / 1 |
| 94 | [李丰](https://www.sanguosha.cn/pc/hero-detail-94.html) | 可选 | 169 | 1 | 屯储 530、输粮 1602 | 2 / 未核 / 2 |
| 95 | [朱灵](https://www.sanguosha.cn/pc/hero-detail-95.html) | 未接入 | — | — | 战意 | — |
| 96 | [孙鲁育](https://www.sanguosha.cn/pc/hero-detail-96.html) | 未接入 | — | — | 穆穆、魅步 | — |
| 97 | [文聘](https://www.sanguosha.cn/pc/hero-detail-97.html) | 未接入 | — | — | 镇卫 | — |
| 98 | [孙皓](https://www.sanguosha.cn/pc/hero-detail-98.html) | 未接入 | — | — | 残蚀、仇海、归命 | — |
| 99 | [SP姜维](https://www.sanguosha.cn/pc/hero-detail-99.html) | 可选 | 214 | 58 | 困奋 825、逢亮 178 | 2 / 未核 / 2 |
| 100 | [兀突骨](https://www.sanguosha.cn/pc/hero-detail-100.html) | 可选 | 203 | 102 | 燃殇 433、悍勇 22 | 2 / 未核 / 2 |
| 101 | [曹植](https://www.sanguosha.cn/pc/hero-detail-101.html) | 可选 | 207 | 131 | 落英 0、酒诗 1017 | 2 / 未核 / 未核 |
| 102 | [高顺](https://www.sanguosha.cn/pc/hero-detail-102.html) | 可选 | 172 | 50 | 陷阵 699、禁酒 41 | 2 / 未核 / 未核 |
| 103 | [陈宫](https://www.sanguosha.cn/pc/hero-detail-103.html) | 可选 | 211 | 1 | 明策 633、智迟 205 | 2 / 未核 / 未核 |
| 104 | [法正](https://www.sanguosha.cn/pc/hero-detail-104.html) | 可选 | 179 | 185 | 恩怨 0、眩惑 362 | 2 / 未核 / 未核 |
| 105 | [凌统](https://www.sanguosha.cn/pc/hero-detail-105.html) | 可选 | 187 | 51 | 旋风 672 | 1 / 未核 / 未核 |
| 106 | [马谡](https://www.sanguosha.cn/pc/hero-detail-106.html) | 可选 | 181 | 104 | 散谣 816、制蛮 1192 | 2 / 未核 / 未核 |
| 107 | [吴国太](https://www.sanguosha.cn/pc/hero-detail-107.html) | 可选 | 194 | 22 | 甘露 820、补益 622 | 2 / 未核 / 未核 |
| 108 | [徐盛](https://www.sanguosha.cn/pc/hero-detail-108.html) | 可选 | 219 | 58 | 破军 1173 | 1 / 未核 / 未核 |
| 109 | [于禁](https://www.sanguosha.cn/pc/hero-detail-109.html) | 可选 | 212 | 5 | 节钺 1074 | 1 / 未核 / 未核 |
| 110 | [张春华](https://www.sanguosha.cn/pc/hero-detail-110.html) | 可选 | 202 | 3 | 绝情 770、伤逝 952 | 2 / 未核 / 未核 |
| 111 | [曹彰](https://www.sanguosha.cn/pc/hero-detail-111.html) | 可选 | 195 | 35 | 将驰 1007 | 1 / 未核 / 未核 |
| 112 | [王异](https://www.sanguosha.cn/pc/hero-detail-112.html) | 可选 | 211 | 8 | 贞烈 1209、秘计 0 | 2 / 未核 / 未核 |
| 113 | [荀攸](https://www.sanguosha.cn/pc/hero-detail-113.html) | 可选 | 207 | 307 | 奇策 659、智愚 631 | 2 / 未核 / 未核 |
| 114 | [关兴张苞](https://www.sanguosha.cn/pc/hero-detail-114.html) | 可选 | 194 | 2 | 父魂 781 | 1 / 未核 / 未核 |
| 115 | [廖化](https://www.sanguosha.cn/pc/hero-detail-115.html) | 可选 | 202 | 9 | 当先 1247、伏枥 110 | 2 / 未核 / 未核 |
| 116 | [界·马岱](https://www.sanguosha.cn/pc/hero-detail-116.html) | 未接入 | — | — | 马术、潜袭 | — |
| 117 | [步练师](https://www.sanguosha.cn/pc/hero-detail-117.html) | 可选 | 184 | 65 | 安恤 695、追忆 102 | 2 / 未核 / 未核 |
| 118 | [程普](https://www.sanguosha.cn/pc/hero-detail-118.html) | 可选 | 209 | 6 | 疬火 224、醇醪 459 | 2 / 未核 / 未核 |
| 119 | [韩当](https://www.sanguosha.cn/pc/hero-detail-119.html) | 可选 | 197 | 9 | 弓骑 819、解烦 188 | 2 / 未核 / 未核 |
| 120 | [界·华雄](https://www.sanguosha.cn/pc/hero-detail-120.html) | 可选 | 184 | 88 | 耀武 476 | 1 / 未核 / 未核 |
| 121 | [刘表](https://www.sanguosha.cn/pc/hero-detail-121.html) | 可选 | 207 | 37 | 自守 1470、宗室 0 | 2 / 未核 / 未核 |
| 122 | [钟会](https://www.sanguosha.cn/pc/hero-detail-122.html) | 可选 | 223 | 21 | 权计 0、自立 134 | 2 / 未核 / 未核 |
| 123 | [曹冲](https://www.sanguosha.cn/pc/hero-detail-123.html) | 可选 | 179 | 80 | 称象 525、仁心 338 | 2 / 未核 / 1 |
| 124 | [郭淮](https://www.sanguosha.cn/pc/hero-detail-124.html) | 可选 | 195 | 23 | 精策 475 | 1 / 未核 / 1 |
| 125 | [满宠](https://www.sanguosha.cn/pc/hero-detail-125.html) | 可选 | 187 | 20 | 峻刑 671、御策 268 | 2 / 未核 / 2 |
| 126 | [关平](https://www.sanguosha.cn/pc/hero-detail-126.html) | 可选 | 201 | 181 | 龙吟 1974 | 1 / 未核 / 1 |
| 127 | [简雍](https://www.sanguosha.cn/pc/hero-detail-127.html) | 未接入 | — | — | 巧说、纵适 | — |
| 128 | [刘封](https://www.sanguosha.cn/pc/hero-detail-128.html) | 未接入 | — | — | 陷嗣 | — |
| 129 | [潘璋马忠](https://www.sanguosha.cn/pc/hero-detail-129.html) | 可选 | 188 | 48 | 夺刀 100、暗箭 81 | 2 / 未核 / 2 |
| 130 | [虞翻](https://www.sanguosha.cn/pc/hero-detail-130.html) | 未接入 | — | — | 纵玄、直言 | — |
| 131 | [朱然](https://www.sanguosha.cn/pc/hero-detail-131.html) | 未接入 | — | — | 胆守 | — |
| 132 | [伏皇后](https://www.sanguosha.cn/pc/hero-detail-132.html) | 未接入 | — | — | 惴恐、求援 | — |
| 133 | [李儒](https://www.sanguosha.cn/pc/hero-detail-133.html) | 可选 | 196 | 26 | 绝策 371、灭计 247、焚城 191 | 3 / 未核 / 1 |
| 134 | [界·法正](https://www.sanguosha.cn/pc/hero-detail-134.html) | 可选 | 185 | 25 | 恩怨 767、眩惑 614 | 2 / 未核 / 未核 |
| 135 | [徐庶](https://www.sanguosha.cn/pc/hero-detail-135.html) | 可选 | 211 | 18 | 无言 899、举荐 707 | 2 / 未核 / 未核 |
| 136 | [界·王异](https://www.sanguosha.cn/pc/hero-detail-136.html) | 未接入 | — | — | 贞烈、秘计 | — |
| 137 | [界·关兴张苞](https://www.sanguosha.cn/pc/hero-detail-137.html) | 可选 | 191 | 16 | 父魂 686 | 1 / 未核 / 1 |
| 138 | [马岱](https://www.sanguosha.cn/pc/hero-detail-138.html) | 可选 | 226 | 38 | 潜袭 307、马术 337 | 2 / 未核 / 未核 |
| 139 | [神关羽](https://www.sanguosha.cn/pc/hero-detail-139.html) | 可选 | 214 | 35 | 武神 794、武魂 913 | 2 / 未核 / 未核 |
| 140 | [神吕蒙](https://www.sanguosha.cn/pc/hero-detail-140.html) | 可选 | 184 | 20 | 涉猎 792、攻心 770 | 2 / 未核 / 未核 |
| 141 | [神周瑜](https://www.sanguosha.cn/pc/hero-detail-141.html) | 可选 | 194 | 39 | 琴音 81、业炎 187 | 2 / 未核 / 未核 |
| 142 | [神诸葛亮](https://www.sanguosha.cn/pc/hero-detail-142.html) | 可选 | 201 | 21 | 七星 0、狂风 528、大雾 416 | 3 / 未核 / 未核 |
| 143 | [神曹操](https://www.sanguosha.cn/pc/hero-detail-143.html) | 可选 | 183 | 69 | 归心 391、飞影 0 | 2 / 未核 / 未核 |
| 144 | [神吕布](https://www.sanguosha.cn/pc/hero-detail-144.html) | 可选 | 195 | 8 | 狂暴 1360、无谋 678、无前 630、神愤 7 | 4 / 未核 / 未核 |
| 145 | [神赵云](https://www.sanguosha.cn/pc/hero-detail-145.html) | 可选 | 190 | 7 | 绝境 524、龙魂 1517 | 2 / 未核 / 未核 |
| 146 | [神司马懿](https://www.sanguosha.cn/pc/hero-detail-146.html) | 可选 | 181 | 73 | 忍戒 0、拜印 114、连破 62 | 3 / 未核 / 未核 |
| 147 | [界·周泰](https://www.sanguosha.cn/pc/hero-detail-147.html) | 未接入 | — | — | 不屈、奋激 | — |
| 148 | [界·于吉](https://www.sanguosha.cn/pc/hero-detail-148.html) | 未接入 | — | — | 蛊惑 | — |
| 149 | [界·张角](https://www.sanguosha.cn/pc/hero-detail-149.html) | 未接入 | — | — | 雷击、鬼道、黄天 | — |
| 150 | [华雄](https://www.sanguosha.cn/pc/hero-detail-150.html) | 可选 | 205 | 96 | 耀武 198 | 1 / 未核 / 未核 |
| 151 | [袁术](https://www.sanguosha.cn/pc/hero-detail-151.html) | 未接入 | — | — | 妄尊、同疾 | — |
| 152 | [界·刘备](https://www.sanguosha.cn/pc/hero-detail-152.html) | 未接入 | — | — | 仁德、激将 | — |
| 153 | [界·关羽](https://www.sanguosha.cn/pc/hero-detail-153.html) | 可选 | 187 | 2 | 武圣 643、义绝 798 | 2 / 未核 / 未核 |
| 154 | [界·张飞](https://www.sanguosha.cn/pc/hero-detail-154.html) | 可选 | 182 | 7 | 咆哮 318、替身 800 | 2 / 未核 / 未核 |
| 155 | [界·赵云](https://www.sanguosha.cn/pc/hero-detail-155.html) | 可选 | 157 | 18 | 龙胆 410、涯角 0 | 2 / 未核 / 未核 |
| 156 | [界·马超](https://www.sanguosha.cn/pc/hero-detail-156.html) | 可选 | 215 | 165 | 马术 281、铁骑 684 | 2 / 未核 / 未核 |
| 157 | [SP徐庶](https://www.sanguosha.cn/pc/hero-detail-157.html) | 可选 | 206 | 178 | 诛害 0、潜心 147 | 2 / 未核 / 未核 |
| 158 | [界·甘宁](https://www.sanguosha.cn/pc/hero-detail-158.html) | 可选 | 195 | 32 | 奇袭 978、奋威 195 | 2 / 未核 / 未核 |
| 159 | [界·吕蒙](https://www.sanguosha.cn/pc/hero-detail-159.html) | 可选 | 192 | 149 | 克己 103、勤学 55 | 2 / 未核 / 未核 |
| 160 | [界·黄盖](https://www.sanguosha.cn/pc/hero-detail-160.html) | 可选 | 180 | 81 | 苦肉 508、诈降 445 | 2 / 未核 / 未核 |
| 161 | [界·周瑜](https://www.sanguosha.cn/pc/hero-detail-161.html) | 可选 | 222 | 25 | 英姿 844、反间 755 | 2 / 未核 / 未核 |
| 162 | [界·大乔](https://www.sanguosha.cn/pc/hero-detail-162.html) | 可选 | 206 | 34 | 国色 556、流离 420 | 2 / 未核 / 未核 |
| 163 | [界·陆逊](https://www.sanguosha.cn/pc/hero-detail-163.html) | 可选 | 219 | 65 | 谦逊 0、连营 0 | 2 / 未核 / 未核 |
| 164 | [界·曹操](https://www.sanguosha.cn/pc/hero-detail-164.html) | 可选 | 299 | 103 | 奸雄 0、护驾 304 | 2 / 未核 / 未核 |
| 165 | [界·司马懿](https://www.sanguosha.cn/pc/hero-detail-165.html) | 可选 | 193 | 33 | 反馈 0、鬼才 883 | 2 / 未核 / 未核 |
| 166 | [界·夏侯惇](https://www.sanguosha.cn/pc/hero-detail-166.html) | 可选 | 199 | 82 | 刚烈 0、清俭 0 | 2 / 未核 / 未核 |
| 167 | [界·张辽](https://www.sanguosha.cn/pc/hero-detail-167.html) | 可选 | 196 | 7 | 突袭 0 | 1 / 未核 / 未核 |
| 168 | [界·许褚](https://www.sanguosha.cn/pc/hero-detail-168.html) | 可选 | 191 | 9 | 裸衣 828 | 1 / 未核 / 未核 |
| 169 | [界·郭嘉](https://www.sanguosha.cn/pc/hero-detail-169.html) | 可选 | 203 | 56 | 天妒 195、遗计 0 | 2 / 未核 / 未核 |
| 170 | [李典](https://www.sanguosha.cn/pc/hero-detail-170.html) | 可选 | 188 | 134 | 恂恂 0、忘隙 0 | 2 / 未核 / 未核 |
| 171 | [界·华佗](https://www.sanguosha.cn/pc/hero-detail-171.html) | 可选 | 174 | 51 | 急救 171、青囊 1039 | 2 / 未核 / 未核 |
| 172 | [界·吕布](https://www.sanguosha.cn/pc/hero-detail-172.html) | 可选 | 213 | 211 | 无双 1221、利驭 193 | 2 / 未核 / 未核 |
| 173 | [公孙瓒](https://www.sanguosha.cn/pc/hero-detail-173.html) | 可选 | 206 | 1 | 趫猛 0、义从 0 | 2 / 未核 / 未核 |
| 174 | [曹真](https://www.sanguosha.cn/pc/hero-detail-174.html) | 未接入 | — | — | 司敌 | — |
| 175 | [韩浩史涣](https://www.sanguosha.cn/pc/hero-detail-175.html) | 未接入 | — | — | 慎断、勇略 | — |
| 176 | [陈群](https://www.sanguosha.cn/pc/hero-detail-176.html) | 可选 | 226 | 81 | 定品 957、法恩 1069 | 2 / 未核 / 1 |
| 177 | [吴懿](https://www.sanguosha.cn/pc/hero-detail-177.html) | 可选 | 194 | 41 | 奔袭 2284 | 1 / 未核 / 1 |
| 178 | [周仓](https://www.sanguosha.cn/pc/hero-detail-178.html) | 可选 | 196 | 8 | 忠勇 238 | 1 / 未核 / 1 |
| 179 | [张松](https://www.sanguosha.cn/pc/hero-detail-179.html) | 未接入 | — | — | 强识、献图 | — |
| 180 | [孙鲁班](https://www.sanguosha.cn/pc/hero-detail-180.html) | 未接入 | — | — | 谮毁、骄矜 | — |
| 181 | [朱桓](https://www.sanguosha.cn/pc/hero-detail-181.html) | 未接入 | — | — | 奋励、平寇 | — |
| 182 | [顾雍](https://www.sanguosha.cn/pc/hero-detail-182.html) | 可选 | 186 | 56 | 慎行 1177、秉壹 324 | 2 / 未核 / 1 |
| 183 | [沮授](https://www.sanguosha.cn/pc/hero-detail-183.html) | 可选 | 199 | 344 | 渐营 678、矢北 1019 | 2 / 未核 / 2 |
| 184 | [蔡夫人](https://www.sanguosha.cn/pc/hero-detail-184.html) | 未接入 | — | — | 窃听、献州 | — |
| 185 | [曹叡](https://www.sanguosha.cn/pc/hero-detail-185.html) | 可选 | 316 | 0 | 恢拓 1255、明鉴 1023、兴衰 99 | 3 / 1 / 1 |
| 186 | [曹休](https://www.sanguosha.cn/pc/hero-detail-186.html) | 可选 | 206 | 88 | 千驹 190、倾袭 133 | 2 / 未核 / 未核 |
| 187 | [钟繇](https://www.sanguosha.cn/pc/hero-detail-187.html) | 可选 | 198 | 100 | 活墨 959、佐定 2509 | 2 / 未核 / 未核 |
| 188 | [刘谌](https://www.sanguosha.cn/pc/hero-detail-188.html) | 可选 | 310 | 0 | 战绝 1293、勤王 475 | 2 / 未核 / 未核 |
| 189 | [夏侯氏](https://www.sanguosha.cn/pc/hero-detail-189.html) | 可选 | 201 | 6 | 樵拾 854、燕语 1367 | 2 / 未核 / 1 |
| 190 | [张嶷](https://www.sanguosha.cn/pc/hero-detail-190.html) | 可选 | 209 | 22 | 怃戎 903、矢志 76 | 2 / 未核 / 未核 |
| 191 | [孙休](https://www.sanguosha.cn/pc/hero-detail-191.html) | 可选 | 325 | 4 | 宴诛 857、兴学 3831、诏缚 148 | 3 / 未核 / 未核 |
| 192 | [朱治](https://www.sanguosha.cn/pc/hero-detail-192.html) | 可选 | 175 | 19 | 安国 711 | 1 / 未核 / 未核 |
| 193 | [全琮](https://www.sanguosha.cn/pc/hero-detail-193.html) | 可选 | 210 | 55 | 邀名 1128 | 1 / 未核 / 未核 |
| 194 | [公孙渊](https://www.sanguosha.cn/pc/hero-detail-194.html) | 可选 | 186 | 5 | 怀异 1367 | 1 / 未核 / 未核 |
| 195 | [郭图逢纪](https://www.sanguosha.cn/pc/hero-detail-195.html) | 可选 | 201 | 7 | 急攻 780、饰非 512 | 2 / 未核 / 未核 |
| 196 | [张鲁](https://www.sanguosha.cn/pc/hero-detail-196.html) | 未接入 | — | — | 义舍、布施、米道 | — |
| 197 | [士燮](https://www.sanguosha.cn/pc/hero-detail-197.html) | 未接入 | — | — | 避乱、礼下 | — |
| 198 | [蹋顿](https://www.sanguosha.cn/pc/hero-detail-198.html) | 未接入 | — | — | 乱战 | — |
| 199 | [严白虎](https://www.sanguosha.cn/pc/hero-detail-199.html) | 未接入 | — | — | 雉盗、寄篱 | — |
| 200 | [关索](https://www.sanguosha.cn/pc/hero-detail-200.html) | 未接入 | — | — | 征南、撷芳 | — |
| 201 | [王朗](https://www.sanguosha.cn/pc/hero-detail-201.html) | 未接入 | — | — | 鼓舌、激词 | — |
| 202 | [司马朗](https://www.sanguosha.cn/pc/hero-detail-202.html) | 未接入 | — | — | 郡兵、去疾 | — |
| 203 | [SP黄月英](https://www.sanguosha.cn/pc/hero-detail-203.html) | 未接入 | — | — | 机巧、玲珑 | — |
| 204 | [王基](https://www.sanguosha.cn/pc/hero-detail-204.html) | 可选 | 183 | 20 | 奇制 1238、进趋 598 | 2 / 未核 / 未核 |
| 205 | [步骘](https://www.sanguosha.cn/pc/hero-detail-205.html) | 未接入 | — | — | 弘德、定叛 | — |
| 206 | [李通](https://www.sanguosha.cn/pc/hero-detail-206.html) | 可选 | 214 | 56 | 推锋 1043 | 1 / 未核 / 1 |
| 207 | [糜竺](https://www.sanguosha.cn/pc/hero-detail-207.html) | 可选 | 216 | 49 | 资援 589、巨贾 216 | 2 / 未核 / 1 |
| 208 | [董白](https://www.sanguosha.cn/pc/hero-detail-208.html) | 未接入 | — | — | 连诛、黠慧 | — |
| 209 | [赵襄](https://www.sanguosha.cn/pc/hero-detail-209.html) | 未接入 | — | — | 芳魂、扶汉 | — |
| 210 | [贺齐](https://www.sanguosha.cn/pc/hero-detail-210.html) | 未接入 | — | — | 绮胄、闪袭 | — |
| 211 | [马忠](https://www.sanguosha.cn/pc/hero-detail-211.html) | 可选 | 171 | 18 | 抚蛮 954 | 1 / 未核 / 1 |
| 212 | [阚泽](https://www.sanguosha.cn/pc/hero-detail-212.html) | 未接入 | — | — | 下书、宽释 | — |
| 213 | [王允](https://www.sanguosha.cn/pc/hero-detail-213.html) | 未接入 | — | — | 连计、谋逞 | — |
| 214 | [麹义](https://www.sanguosha.cn/pc/hero-detail-214.html) | 可选 | 202 | 97 | 伏骑 1973、骄恣 207 | 2 / 未核 / 2 |
| 215 | [戏志才](https://www.sanguosha.cn/pc/hero-detail-215.html) | 可选 | 186 | 101 | 天妒 893、先辅 845、筹策 1606 | 3 / 未核 / 2 |
| 216 | [孙乾](https://www.sanguosha.cn/pc/hero-detail-216.html) | 未接入 | — | — | 谦雅、说盟 | — |
| 217 | [郭皇后](https://www.sanguosha.cn/pc/hero-detail-217.html) | 未接入 | — | — | 矫诏、殚心 | — |
| 218 | [李严](https://www.sanguosha.cn/pc/hero-detail-218.html) | 未接入 | — | — | 督粮、腹鳞 | — |
| 219 | [孙登](https://www.sanguosha.cn/pc/hero-detail-219.html) | 可选 | 212 | 5 | 匡弼 2075 | 1 / 未核 / 1 |
| 220 | [刘虞](https://www.sanguosha.cn/pc/hero-detail-220.html) | 未接入 | — | — | 止戈、宗祚 | — |
| 221 | [岑昏](https://www.sanguosha.cn/pc/hero-detail-221.html) | 未接入 | — | — | 极奢、链祸 | — |
| 222 | [孙资刘放](https://www.sanguosha.cn/pc/hero-detail-222.html) | 未接入 | — | — | 瑰藻、讥谀 | — |
| 223 | [黄皓](https://www.sanguosha.cn/pc/hero-detail-223.html) | 未接入 | — | — | 寝情、贿生 | — |
| 224 | [张让](https://www.sanguosha.cn/pc/hero-detail-224.html) | 未接入 | — | — | 滔乱 | — |
| 225 | [辛宪英](https://www.sanguosha.cn/pc/hero-detail-225.html) | 未接入 | — | — | 忠鉴、才识 | — |
| 226 | [吴苋](https://www.sanguosha.cn/pc/hero-detail-226.html) | 未接入 | — | — | 福绵、怠宴 | — |
| 227 | [徐氏](https://www.sanguosha.cn/pc/hero-detail-227.html) | 未接入 | — | — | 问卦、伏诛 | — |
| 228 | [曹节](https://www.sanguosha.cn/pc/hero-detail-228.html) | 未接入 | — | — | 守玺、惠民 | — |
| 229 | [嵇康](https://www.sanguosha.cn/pc/hero-detail-229.html) | 未接入 | — | — | 清弦、绝响 | — |
| 230 | [秦宓](https://www.sanguosha.cn/pc/hero-detail-230.html) | 可选 | 202 | 23 | 谏征 451、专对 606、天辩 225 | 3 / 未核 / 2 |
| 231 | [薛综](https://www.sanguosha.cn/pc/hero-detail-231.html) | 未接入 | — | — | 复难、诫训 | — |
| 232 | [蔡邕](https://www.sanguosha.cn/pc/hero-detail-232.html) | 可选 | 202 | 3 | 辟撰 788、通博 797 | 2 / 未核 / 2 |
| 233 | [界·黄月英](https://www.sanguosha.cn/pc/hero-detail-233.html) | 未接入 | — | — | 集智、奇才 | — |
| 234 | [界·诸葛亮](https://www.sanguosha.cn/pc/hero-detail-234.html) | 可选 | 213 | 0 | 观星 1127、空城 1 | 2 / 未核 / 1 |
| 235 | [界·孙权](https://www.sanguosha.cn/pc/hero-detail-235.html) | 可选 | 320 | 10 | 制衡 1778、救援 17 | 2 / 未核 / 未核 |
| 236 | [界·孙尚香](https://www.sanguosha.cn/pc/hero-detail-236.html) | 未接入 | — | — | 结姻、枭姬 | — |
| 237 | [界·甄姬](https://www.sanguosha.cn/pc/hero-detail-237.html) | 可选 | 163 | 49 | 洛神 1620、倾国 229 | 2 / 未核 / 未核 |
| 238 | [界·貂蝉](https://www.sanguosha.cn/pc/hero-detail-238.html) | 可选 | 219 | 3 | 离间 736、闭月 799 | 2 / 未核 / 未核 |
| 239 | [刘焉](https://www.sanguosha.cn/pc/hero-detail-239.html) | 可选 | 209 | 80 | 图射 693、立牧 535 | 2 / 未核 / 1 |
| 240 | [潘濬](https://www.sanguosha.cn/pc/hero-detail-240.html) | 未接入 | — | — | 观微、公清 | — |
| 241 | [赵统赵广](https://www.sanguosha.cn/pc/hero-detail-241.html) | 未接入 | — | — | 翊赞、龙渊 | — |
| 242 | [董允](https://www.sanguosha.cn/pc/hero-detail-242.html) | 未接入 | — | — | 秉正、舍宴 | — |
| 243 | [吕虔](https://www.sanguosha.cn/pc/hero-detail-243.html) | 未接入 | — | — | 威虏、赠刀 | — |
| 244 | [sp庞统](https://www.sanguosha.cn/pc/hero-detail-244.html) | 未接入 | — | — | 过论、送丧 | — |
| 245 | [sp太史慈](https://www.sanguosha.cn/pc/hero-detail-245.html) | 未接入 | — | — | 击虚 | — |
| 246 | [鲁芝](https://www.sanguosha.cn/pc/hero-detail-246.html) | 未接入 | — | — | 清忠、卫境 | — |
| 247 | [马云騄](https://www.sanguosha.cn/pc/hero-detail-247.html) | 可选 | 211 | 41 | 凤魄 684、马术 282 | 2 / 未核 / 2 |
| 248 | [张梁](https://www.sanguosha.cn/pc/hero-detail-248.html) | 未接入 | — | — | 集军、方统 | — |
| 249 | [严颜](https://www.sanguosha.cn/pc/hero-detail-249.html) | 可选 | 202 | 118 | 拒战 1632 | 1 / 未核 / 未核 |
| 250 | [王平](https://www.sanguosha.cn/pc/hero-detail-250.html) | 可选 | 205 | 116 | 飞军 948、兵略 538 | 2 / 未核 / 未核 |
| 251 | [陆绩](https://www.sanguosha.cn/pc/hero-detail-251.html) | 可选 | 198 | 133 | 怀橘 0、遗礼 873、整论 404 | 3 / 未核 / 未核 |
| 252 | [孙亮](https://www.sanguosha.cn/pc/hero-detail-252.html) | 可选 | 309 | 1 | 溃诛 312、掣政 591、立军 389 | 3 / 未核 / 未核 |
| 253 | [蒯越蒯良](https://www.sanguosha.cn/pc/hero-detail-253.html) | 可选 | 199 | 64 | 荐降 1931、审时 951 | 2 / 未核 / 未核 |
| 254 | [许攸](https://www.sanguosha.cn/pc/hero-detail-254.html) | 可选 | 218 | 4 | 成略 967、恃才 2220、寸目 0 | 3 / 未核 / 未核 |
| 255 | [卢植](https://www.sanguosha.cn/pc/hero-detail-255.html) | 可选 | 169 | 36 | 明任 574、贞良 377 | 2 / 未核 / 未核 |
| 256 | [刘琦](https://www.sanguosha.cn/pc/hero-detail-256.html) | 未接入 | — | — | 问计、屯江 | — |
| 257 | [界·伊籍](https://www.sanguosha.cn/pc/hero-detail-257.html) | 未接入 | — | — | 机捷、急援 | — |
| 258 | [马钧](https://www.sanguosha.cn/pc/hero-detail-258.html) | 可选 | 194 | 25 | 精械 143、巧思 1267 | 2 / 未核 / 1 |
| 259 | [李傕](https://www.sanguosha.cn/pc/hero-detail-259.html) | 可选 | 190 | 5 | 狼袭 830、亦算 413 | 2 / 未核 / 2 |
| 260 | [郭汜](https://www.sanguosha.cn/pc/hero-detail-260.html) | 未接入 | — | — | 贪狈、伺盗 | — |
| 261 | [徐荣](https://www.sanguosha.cn/pc/hero-detail-261.html) | 未接入 | — | — | 凶镬、杀绝 | — |
| 262 | [界·卧龙诸葛](https://www.sanguosha.cn/pc/hero-detail-262.html) | 可选 | 193 | 16 | 八阵 547、火计 639、看破 925 | 3 / 未核 / 未核 |
| 263 | [界·典韦](https://www.sanguosha.cn/pc/hero-detail-263.html) | 可选 | 216 | 3 | 强袭 829 | 1 / 未核 / 1 |
| 264 | [界·荀彧](https://www.sanguosha.cn/pc/hero-detail-264.html) | 可选 | 191 | 69 | 驱虎 414、节命 696 | 2 / 未核 / 未核 |
| 265 | [SP司马昭](https://www.sanguosha.cn/pc/hero-detail-265.html) | 未接入 | — | — | 怠攻、昭心 | — |
| 266 | [王元姬](https://www.sanguosha.cn/pc/hero-detail-266.html) | 未接入 | — | — | 谦冲、尚俭 | — |
| 267 | [界·庞德](https://www.sanguosha.cn/pc/hero-detail-267.html) | 未接入 | — | — | 马术、鞬出 | — |
| 268 | [界·庞统](https://www.sanguosha.cn/pc/hero-detail-268.html) | 未接入 | — | — | 连环、涅槃 | — |
| 269 | [界·颜良文丑](https://www.sanguosha.cn/pc/hero-detail-269.html) | 未接入 | — | — | 双雄 | — |
| 270 | [界·袁绍](https://www.sanguosha.cn/pc/hero-detail-270.html) | 未接入 | — | — | 乱击、血裔 | — |
| 271 | [神刘备](https://www.sanguosha.cn/pc/hero-detail-271.html) | 可选 | 244 | 19 | 龙怒 1787、结营 785 | 2 / 未核 / 未核 |
| 272 | [神陆逊](https://www.sanguosha.cn/pc/hero-detail-272.html) | 可选 | 218 | 132 | 军略 2436、摧克 697、绽火 165 | 3 / 未核 / 未核 |
| 273 | [张济](https://www.sanguosha.cn/pc/hero-detail-273.html) | 未接入 | — | — | 掠命、屯军 | — |
| 274 | [樊稠](https://www.sanguosha.cn/pc/hero-detail-274.html) | 可选 | 208 | 37 | 兴乱 983 | 1 / 未核 / 1 |
| 275 | [界·徐晃](https://www.sanguosha.cn/pc/hero-detail-275.html) | 未接入 | — | — | 断粮、截辎 | — |
| 276 | [界·孟获](https://www.sanguosha.cn/pc/hero-detail-276.html) | 未接入 | — | — | 祸首、再起 | — |
| 277 | [界·祝融](https://www.sanguosha.cn/pc/hero-detail-277.html) | 未接入 | — | — | 巨象、烈刃 | — |
| 278 | [严畯](https://www.sanguosha.cn/pc/hero-detail-278.html) | 未接入 | — | — | 观潮、逊贤 | — |
| 279 | [杜畿](https://www.sanguosha.cn/pc/hero-detail-279.html) | 未接入 | — | — | 安东、应势 | — |
| 280 | [鲍三娘](https://www.sanguosha.cn/pc/hero-detail-280.html) | 未接入 | — | — | 姝勇、许身、镇南 | — |
| 281 | [卑弥呼](https://www.sanguosha.cn/pc/hero-detail-281.html) | 未接入 | — | — | 纵傀、骨疽、拜假 | — |
| 282 | [界·曹丕](https://www.sanguosha.cn/pc/hero-detail-282.html) | 未接入 | — | — | 行殇、放逐、颂威 | — |
| 283 | [界·孙坚](https://www.sanguosha.cn/pc/hero-detail-283.html) | 未接入 | — | — | 英魂、破虏 | — |
| 284 | [界·董卓](https://www.sanguosha.cn/pc/hero-detail-284.html) | 可选 | 336 | 10 | 酒池 841、肉林 256、崩坏 1716、暴虐 6 | 4 / 未核 / 1 |
| 285 | [吕岱](https://www.sanguosha.cn/pc/hero-detail-285.html) | 未接入 | — | — | 勤国 | — |
| 286 | [周鲂](https://www.sanguosha.cn/pc/hero-detail-286.html) | 可选 | 196 | 36 | 断发 1320、诱敌 764 | 2 / 未核 / 2 |
| 287 | [刘繇](https://www.sanguosha.cn/pc/hero-detail-287.html) | 可选 | 203 | 20 | 戡难 954 | 1 / 未核 / 1 |
| 288 | [曹婴](https://www.sanguosha.cn/pc/hero-detail-288.html) | 可选 | 188 | 17 | 凌人 554、伏间 265 | 2 / 未核 / 2 |
| 289 | [审配](https://www.sanguosha.cn/pc/hero-detail-289.html) | 未接入 | — | — | 守邺、烈直 | — |
| 290 | [界·邓艾](https://www.sanguosha.cn/pc/hero-detail-290.html) | 可选 | 201 | 6 | 屯田 1026、凿险 117 | 2 / 未核 / 未核 |
| 291 | [界·姜维](https://www.sanguosha.cn/pc/hero-detail-291.html) | 未接入 | — | — | 挑衅、志继 | — |
| 292 | [界·蔡文姬](https://www.sanguosha.cn/pc/hero-detail-292.html) | 未接入 | — | — | 悲歌、断肠 | — |
| 293 | [沙摩柯](https://www.sanguosha.cn/pc/hero-detail-293.html) | 可选 | 221 | 54 | 蒺藜 1340 | 1 / 未核 / 1 |
| 294 | [界·左慈](https://www.sanguosha.cn/pc/hero-detail-294.html) | 未接入 | — | — | 化身、新生 | — |
| 295 | [界·孙策](https://www.sanguosha.cn/pc/hero-detail-295.html) | 未接入 | — | — | 激昂、魂姿、制霸 | — |
| 296 | [界·张昭张纮](https://www.sanguosha.cn/pc/hero-detail-296.html) | 未接入 | — | — | 直谏、固政 | — |
| 297 | [界·刘禅](https://www.sanguosha.cn/pc/hero-detail-297.html) | 未接入 | — | — | 享乐、放权、若愚 | — |
| 298 | [胡金定](https://www.sanguosha.cn/pc/hero-detail-298.html) | 未接入 | — | — | 仁释、武缘、怀子 | — |
| 299 | [何进](https://www.sanguosha.cn/pc/hero-detail-299.html) | 未接入 | — | — | 谋诛、延祸 | — |
| 300 | [牛金](https://www.sanguosha.cn/pc/hero-detail-300.html) | 未接入 | — | — | 挫锐、裂围 | — |
| 301 | [韩遂](https://www.sanguosha.cn/pc/hero-detail-301.html) | 未接入 | — | — | 逆乱、骁袭 | — |
| 302 | [诸葛果](https://www.sanguosha.cn/pc/hero-detail-302.html) | 未接入 | — | — | 祈禳、羽化 | — |
| 303 | [曹纯](https://www.sanguosha.cn/pc/hero-detail-303.html) | 未接入 | — | — | 缮甲 | — |
| 304 | [祢衡](https://www.sanguosha.cn/pc/hero-detail-304.html) | 未接入 | — | — | 狂才、舌剑 | — |
| 305 | [陶谦](https://www.sanguosha.cn/pc/hero-detail-305.html) | 未接入 | — | — | 招祸、义襄、揖让 | — |
| 306 | [刘晔](https://www.sanguosha.cn/pc/hero-detail-306.html) | 未接入 | — | — | 破橹、筹略 | — |
| 307 | [界·黄忠](https://www.sanguosha.cn/pc/hero-detail-307.html) | 未接入 | — | — | 烈弓 | — |
| 308 | [界·魏延](https://www.sanguosha.cn/pc/hero-detail-308.html) | 未接入 | — | — | 狂骨、奇谋 | — |
| 309 | [界·夏侯渊](https://www.sanguosha.cn/pc/hero-detail-309.html) | 未接入 | — | — | 神速 | — |
| 310 | [界·曹仁](https://www.sanguosha.cn/pc/hero-detail-310.html) | 未接入 | — | — | 据守、解围 | — |
| 311 | [界·小乔](https://www.sanguosha.cn/pc/hero-detail-311.html) | 未接入 | — | — | 天香、红颜 | — |
| 312 | [庞德公](https://www.sanguosha.cn/pc/hero-detail-312.html) | 未接入 | — | — | 评才、隐世 | — |
| 313 | [司马徽](https://www.sanguosha.cn/pc/hero-detail-313.html) | 未接入 | — | — | 荐杰、称好、隐士 | — |
| 314 | [甘夫人](https://www.sanguosha.cn/pc/hero-detail-314.html) | 可选 | 197 | 52 | 淑慎 546、神智 564 | 2 / 未核 / 未核 |
| 316 | [孔融](https://www.sanguosha.cn/pc/hero-detail-316.html) | 未接入 | — | — | 名士、礼让 | — |
| 317 | [纪灵](https://www.sanguosha.cn/pc/hero-detail-317.html) | 可选 | 191 | 4 | 双刃 736 | 1 / 未核 / 1 |
| 318 | [田丰](https://www.sanguosha.cn/pc/hero-detail-318.html) | 未接入 | — | — | 死谏、随势 | — |
| 319 | [邹氏](https://www.sanguosha.cn/pc/hero-detail-319.html) | 未接入 | — | — | 祸水、倾城 | — |
| 320 | [蒋琬费祎](https://www.sanguosha.cn/pc/hero-detail-320.html) | 未接入 | — | — | 生息、守成 | — |
| 321 | [臧霸](https://www.sanguosha.cn/pc/hero-detail-321.html) | 可选 | 182 | 42 | 横江 658 | 1 / 未核 / 1 |
| 322 | [糜夫人](https://www.sanguosha.cn/pc/hero-detail-322.html) | 未接入 | — | — | 闺秀、存嗣 | — |
| 323 | [陈武董袭](https://www.sanguosha.cn/pc/hero-detail-323.html) | 未接入 | — | — | 断绁、奋命 | — |
| 324 | [张任](https://www.sanguosha.cn/pc/hero-detail-324.html) | 未接入 | — | — | 穿心、锋矢 | — |
| 325 | [蒋钦](https://www.sanguosha.cn/pc/hero-detail-325.html) | 未接入 | — | — | 尚义、鸟翔 | — |
| 326 | [李傕郭汜](https://www.sanguosha.cn/pc/hero-detail-326.html) | 未接入 | — | — | 凶算 | — |
| 327 | [吕范](https://www.sanguosha.cn/pc/hero-detail-327.html) | 未接入 | — | — | 调度、典财 | — |
| 332 | [神太史慈](https://www.sanguosha.cn/pc/hero-detail-332.html) | 未接入 | — | — | 笃烈、破围 | — |
| 333 | [王凌](https://www.sanguosha.cn/pc/hero-detail-333.html) | 未接入 | — | — | 星启、自缚、秘备 | — |
| 334 | [卞夫人](https://www.sanguosha.cn/pc/hero-detail-334.html) | 未接入 | — | — | 挽危、约俭 | — |
| 335 | [孔融](https://www.sanguosha.cn/pc/hero-detail-335.html) | 未接入 | — | — | 名仕、礼让 | — |
| 336 | [神郭嘉](https://www.sanguosha.cn/pc/hero-detail-336.html) | 可选 | 199 | 8 | 慧识 979、天翊 120、辉逝 193 | 3 / 未核 / 2 |
| 337 | [神荀彧](https://www.sanguosha.cn/pc/hero-detail-337.html) | 未接入 | — | — | 天佐、灵策、定汉 | — |
| 338 | [神孙策](https://www.sanguosha.cn/pc/hero-detail-338.html) | 未接入 | — | — | 英霸、覆海、冯河 | — |
| 339 | [毌丘俭](https://www.sanguosha.cn/pc/hero-detail-339.html) | 可选 | 217 | 2 | 征荣 152、鸿举 5 | 2 / 未核 / 未核 |
| 340 | [陈到](https://www.sanguosha.cn/pc/hero-detail-340.html) | 可选 | 200 | 21 | 往烈 907 | 1 / 未核 / 未核 |
| 341 | [诸葛瞻](https://www.sanguosha.cn/pc/hero-detail-341.html) | 可选 | 183 | 17 | 罪论 1737、父荫 0 | 2 / 未核 / 未核 |
| 342 | [周妃](https://www.sanguosha.cn/pc/hero-detail-342.html) | 可选 | 195 | 53 | 良姻 1167、箜声 848 | 2 / 未核 / 未核 |
| 343 | [陆抗](https://www.sanguosha.cn/pc/hero-detail-343.html) | 可选 | 195 | 112 | 谦节 0、决堰 571、破势 120 | 3 / 未核 / 未核 |
| 344 | [张绣](https://www.sanguosha.cn/pc/hero-detail-344.html) | 可选 | 201 | 6 | 雄乱 197、从谏 828 | 2 / 未核 / 未核 |
| 345 | [郝昭](https://www.sanguosha.cn/pc/hero-detail-345.html) | 可选 | 226 | 81 | 镇骨 1244 | 1 / 未核 / 未核 |
| 346 | [仲帝袁术](https://www.sanguosha.cn/pc/hero-detail-346.html) | 可选 | 323 | 1 | 庸肆 2456、伪帝 246 | 2 / 未核 / 2 |
| 347 | [神张辽](https://www.sanguosha.cn/pc/hero-detail-347.html) | 可选 | 194 | 180 | 夺锐 87、止啼 13 | 2 / 未核 / 未核 |
| 348 | [神甘宁](https://www.sanguosha.cn/pc/hero-detail-348.html) | 可选 | 193 | 116 | 魄袭 727、劫营 1378 | 2 / 未核 / 未核 |
| 349 | [张琪瑛](https://www.sanguosha.cn/pc/hero-detail-349.html) | 未接入 | — | — | 法箓、真仪、点化 | — |
| 350 | [许贡](https://www.sanguosha.cn/pc/hero-detail-350.html) | 未接入 | — | — | 表召、业仇 | — |
| 351 | [张恭](https://www.sanguosha.cn/pc/hero-detail-351.html) | 未接入 | — | — | 遣信、镇行 | — |
| 352 | [吕凯](https://www.sanguosha.cn/pc/hero-detail-352.html) | 未接入 | — | — | 图南、闭境 | — |
| 353 | [卫温诸葛直](https://www.sanguosha.cn/pc/hero-detail-353.html) | 未接入 | — | — | 浮海 | — |
| 354 | [张翼](https://www.sanguosha.cn/pc/hero-detail-354.html) | 可选 | 224 | 10 | 执义 1479 | 1 / 未核 / 1 |
| 355 | [贾逵](https://www.sanguosha.cn/pc/hero-detail-355.html) | 未接入 | — | — | 通渠、挽澜 | — |
| 356 | [界·徐盛](https://www.sanguosha.cn/pc/hero-detail-356.html) | 可选 | 185 | 22 | 破军 756 | 1 / 未核 / 未核 |
| 357 | [界·吴国太](https://www.sanguosha.cn/pc/hero-detail-357.html) | 可选 | 207 | 10 | 甘露 916、补益 706 | 2 / 未核 / 未核 |
| 358 | [界·高顺](https://www.sanguosha.cn/pc/hero-detail-358.html) | 可选 | 209 | 67 | 陷阵 899、禁酒 46 | 2 / 未核 / 未核 |
| 359 | [杨彪](https://www.sanguosha.cn/pc/hero-detail-359.html) | 未接入 | — | — | 昭汉、让节、义争 | — |
| 360 | [陈登](https://www.sanguosha.cn/pc/hero-detail-360.html) | 未接入 | — | — | 周旋、丰积 | — |
| 361 | [董承](https://www.sanguosha.cn/pc/hero-detail-361.html) | 未接入 | — | — | 承诏 | — |
| 362 | [杨仪](https://www.sanguosha.cn/pc/hero-detail-362.html) | 未接入 | — | — | 度断、共损 | — |
| 363 | [界·于禁](https://www.sanguosha.cn/pc/hero-detail-363.html) | 可选 | 195 | 67 | 节钺 878 | 1 / 未核 / 未核 |
| 364 | [界·曹植](https://www.sanguosha.cn/pc/hero-detail-364.html) | 可选 | 193 | 112 | 落英 0、酒诗 962、成章 85 | 3 / 未核 / 未核 |
| 365 | [界·凌统](https://www.sanguosha.cn/pc/hero-detail-365.html) | 可选 | 178 | 66 | 旋风 548 | 1 / 未核 / 未核 |
| 366 | [界·韩当](https://www.sanguosha.cn/pc/hero-detail-366.html) | 未接入 | — | — | 弓骑、解烦 | — |
| 367 | [界·程普](https://www.sanguosha.cn/pc/hero-detail-367.html) | 未接入 | — | — | 疬火、醇醪 | — |
| 368 | [界·钟会](https://www.sanguosha.cn/pc/hero-detail-368.html) | 未接入 | — | — | 权计、自立 | — |
| 369 | [界·曹彰](https://www.sanguosha.cn/pc/hero-detail-369.html) | 未接入 | — | — | 将驰 | — |
| 370 | [界·廖化](https://www.sanguosha.cn/pc/hero-detail-370.html) | 可选 | 199 | 42 | 当先 1267、伏枥 92 | 2 / 未核 / 1 |
| 371 | [界·步练师](https://www.sanguosha.cn/pc/hero-detail-371.html) | 未接入 | — | — | 安恤、追忆 | — |
| 372 | [界·刘表](https://www.sanguosha.cn/pc/hero-detail-372.html) | 可选 | 190 | 22 | 自守 976、宗室 890 | 2 / 未核 / 1 |
| 373 | [邓芝](https://www.sanguosha.cn/pc/hero-detail-373.html) | 未接入 | — | — | 急盟、率言 | — |
| 374 | [郑玄](https://www.sanguosha.cn/pc/hero-detail-374.html) | 未接入 | — | — | 整经 | — |
| 375 | [星·张辽](https://www.sanguosha.cn/pc/hero-detail-375.html) | 未接入 | — | — | 威风 | — |
| 376 | [星·甘宁](https://www.sanguosha.cn/pc/hero-detail-376.html) | 未接入 | — | — | 锦帆、射却 | — |
| 377 | [星·徐晃](https://www.sanguosha.cn/pc/hero-detail-377.html) | 未接入 | — | — | 治严 | — |
| 378 | [星·张郃](https://www.sanguosha.cn/pc/hero-detail-378.html) | 未接入 | — | — | 知略 | — |
| 379 | [苏飞](https://www.sanguosha.cn/pc/hero-detail-379.html) | 未接入 | — | — | 诤荐、告援 | — |
| 380 | [傅肜](https://www.sanguosha.cn/pc/hero-detail-380.html) | 未接入 | — | — | 血卫、烈斥 | — |
| 381 | [界·公孙瓒](https://www.sanguosha.cn/pc/hero-detail-381.html) | 未接入 | — | — | 义从、趫猛 | — |
| 382 | [丁原](https://www.sanguosha.cn/pc/hero-detail-382.html) | 未接入 | — | — | 备诛 | — |
| 383 | [界·李儒](https://www.sanguosha.cn/pc/hero-detail-383.html) | 未接入 | — | — | 绝策、灭计、焚城 | — |
| 384 | [界·满宠](https://www.sanguosha.cn/pc/hero-detail-384.html) | 未接入 | — | — | 峻刑、御策 | — |
| 385 | [界·简雍](https://www.sanguosha.cn/pc/hero-detail-385.html) | 未接入 | — | — | 巧说、纵适 | — |
| 386 | [界·虞翻](https://www.sanguosha.cn/pc/hero-detail-386.html) | 未接入 | — | — | 纵玄、直言 | — |
| 387 | [司马师](https://www.sanguosha.cn/pc/hero-detail-387.html) | 未接入 | — | — | 败移、景略、擅立 | — |
| 388 | [羊徽瑜](https://www.sanguosha.cn/pc/hero-detail-388.html) | 未接入 | — | — | 弘仪、劝封 | — |
| 389 | [界·朱然](https://www.sanguosha.cn/pc/hero-detail-389.html) | 未接入 | — | — | 胆守 | — |
| 390 | [胡车儿](https://www.sanguosha.cn/pc/hero-detail-390.html) | 未接入 | — | — | 盗戟 | — |
| 391 | [公孙康](https://www.sanguosha.cn/pc/hero-detail-391.html) | 未接入 | — | — | 据辽、讨灭 | — |
| 392 | [界·郭淮](https://www.sanguosha.cn/pc/hero-detail-392.html) | 未接入 | — | — | 精策 | — |
| 393 | [界·潘璋马忠](https://www.sanguosha.cn/pc/hero-detail-393.html) | 未接入 | — | — | 夺刀、暗箭 | — |
| 394 | [界·伏皇后](https://www.sanguosha.cn/pc/hero-detail-394.html) | 未接入 | — | — | 惴恐、求援 | — |
| 395 | [王粲](https://www.sanguosha.cn/pc/hero-detail-395.html) | 未接入 | — | — | 七哀、善檄 | — |
| 396 | [陈震](https://www.sanguosha.cn/pc/hero-detail-396.html) | 可选 | 219 | 73 | 歃盟 624 | 1 / 未核 / 1 |
| 397 | [孙邵](https://www.sanguosha.cn/pc/hero-detail-397.html) | 未接入 | — | — | 定仪、罪辞、辅弼 | — |
| 398 | [荀谌](https://www.sanguosha.cn/pc/hero-detail-398.html) | 未接入 | — | — | 危迫、陈势、谋识 | — |
| 399 | [南华老仙](https://www.sanguosha.cn/pc/hero-detail-399.html) | 未接入 | — | — | 御风、天书 | — |
| 400 | [费祎](https://www.sanguosha.cn/pc/hero-detail-400.html) | 未接入 | — | — | 谏喻、生息 | — |
| 401 | [骆统](https://www.sanguosha.cn/pc/hero-detail-401.html) | 可选 | 208 | 90 | 勤政 3016 | 1 / 未核 / 1 |
| 402 | [杜预](https://www.sanguosha.cn/pc/hero-detail-402.html) | 未接入 | — | — | 武库、三陈 | — |
| 403 | [辛毗](https://www.sanguosha.cn/pc/hero-detail-403.html) | 未接入 | — | — | 引裾、持节 | — |
| 404 | [吴景](https://www.sanguosha.cn/pc/hero-detail-404.html) | 未接入 | — | — | 合击 | — |
| 405 | [糜夫人](https://www.sanguosha.cn/pc/hero-detail-405.html) | 未接入 | — | — | 闺秀、清玉 | — |
| 406 | [界·陈群](https://www.sanguosha.cn/pc/hero-detail-406.html) | 未接入 | — | — | 定品、法恩 | — |
| 407 | [王甫赵累](https://www.sanguosha.cn/pc/hero-detail-407.html) | 未接入 | — | — | 殉义 | — |
| 408 | [周处](https://www.sanguosha.cn/pc/hero-detail-408.html) | 未接入 | — | — | 乡害、除害 | — |
| 409 | [周群](https://www.sanguosha.cn/pc/hero-detail-409.html) | 未接入 | — | — | 天算 | — |
| 410 | [界·周仓](https://www.sanguosha.cn/pc/hero-detail-410.html) | 未接入 | — | — | 忠勇 | — |
| 411 | [羊祜](https://www.sanguosha.cn/pc/hero-detail-411.html) | 未接入 | — | — | 明伐、戎备 | — |
| 412 | [华歆](https://www.sanguosha.cn/pc/hero-detail-412.html) | 未接入 | — | — | 渊清、疏陈 | — |
| 413 | [许靖](https://www.sanguosha.cn/pc/hero-detail-413.html) | 未接入 | — | — | 博名、恶荐 | — |
| 414 | [蔡贞姬](https://www.sanguosha.cn/pc/hero-detail-414.html) | 未接入 | — | — | 舍裔、天音 | — |
| 415 | [向宠](https://www.sanguosha.cn/pc/hero-detail-415.html) | 未接入 | — | — | 固营、睦阵 | — |
| 416 | [刘璋](https://www.sanguosha.cn/pc/hero-detail-416.html) | 未接入 | — | — | 据土、邀虎、怀璧 | — |
| 417 | [张仲景](https://www.sanguosha.cn/pc/hero-detail-417.html) | 未接入 | — | — | 济世、疗疫、病论 | — |
| 418 | [张温](https://www.sanguosha.cn/pc/hero-detail-418.html) | 未接入 | — | — | 戈帛、颂蜀 | — |
| 419 | [谯周](https://www.sanguosha.cn/pc/hero-detail-419.html) | 未接入 | — | — | 知命、星卜 | — |
| 420 | [文鸯](https://www.sanguosha.cn/pc/hero-detail-420.html) | 未接入 | — | — | 却敌、椎锋、冲坚、仇决 | — |
| 421 | [袁涣](https://www.sanguosha.cn/pc/hero-detail-421.html) | 未接入 | — | — | 请决、奉节 | — |
| 422 | [宗预](https://www.sanguosha.cn/pc/hero-detail-422.html) | 未接入 | — | — | 直辩、御严 | — |
| 423 | [陈武董袭](https://www.sanguosha.cn/pc/hero-detail-423.html) | 未接入 | — | — | 毅烈、奋命 | — |
| 424 | [花鬘](https://www.sanguosha.cn/pc/hero-detail-424.html) | 未接入 | — | — | 象阵、芳踪、嬉战 | — |
| 425 | [孙翊](https://www.sanguosha.cn/pc/hero-detail-425.html) | 未接入 | — | — | 躁厉 | — |
| 426 | [高览](https://www.sanguosha.cn/pc/hero-detail-426.html) | 未接入 | — | — | 峻攻、等力 | — |
| 427 | [马元义](https://www.sanguosha.cn/pc/hero-detail-427.html) | 未接入 | — | — | 集兵、往京、谋篡 | — |
| 428 | [崔琰](https://www.sanguosha.cn/pc/hero-detail-428.html) | 未接入 | — | — | 雅俊、尊嫡 | — |
| 429 | [蒋琬·改](https://www.sanguosha.cn/pc/hero-detail-429.html) | 待核来源 | — | — | 镇庭、镇庭、尽瘁 | — |
| 430 | [蒋钦](https://www.sanguosha.cn/pc/hero-detail-430.html) | 未接入 | — | — | 俭衣、尚义 | — |
| 431 | [阎圃](https://www.sanguosha.cn/pc/hero-detail-431.html) | 未接入 | — | — | 缓图、避祸 | — |
| 432 | [界·顾雍](https://www.sanguosha.cn/pc/hero-detail-432.html) | 未接入 | — | — | 慎行、秉壹 | — |
| 433 | [界·蔡夫人](https://www.sanguosha.cn/pc/hero-detail-433.html) | 未接入 | — | — | 窃听、献州 | — |
| 434 | [界·孙鲁班](https://www.sanguosha.cn/pc/hero-detail-434.html) | 未接入 | — | — | 谮毁、骄矜 | — |
| 435 | [界·曹真](https://www.sanguosha.cn/pc/hero-detail-435.html) | 未接入 | — | — | 司敌 | — |
| 436 | [星·黄忠](https://www.sanguosha.cn/pc/hero-detail-436.html) | 未接入 | — | — | 势敌、义释、骑射 | — |
| 437 | [毛玠](https://www.sanguosha.cn/pc/hero-detail-437.html) | 未接入 | — | — | 秉清 | — |
| 438 | [王双](https://www.sanguosha.cn/pc/hero-detail-438.html) | 未接入 | — | — | 异勇、擅械 | — |
| 439 | [孙寒华](https://www.sanguosha.cn/pc/hero-detail-439.html) | 未接入 | — | — | 冲虚、妙剑、莲华 | — |
| 440 | [谋·刘赪](https://www.sanguosha.cn/pc/hero-detail-440.html) | 未接入 | — | — | 掠影、莺舞 | — |
| 441 | [谋·徐晃](https://www.sanguosha.cn/pc/hero-detail-441.html) | 未接入 | — | — | 断粮、势迫 | — |
| 442 | [谋·吕蒙](https://www.sanguosha.cn/pc/hero-detail-442.html) | 未接入 | — | — | 克己、渡江 | — |
| 443 | [谋·于禁](https://www.sanguosha.cn/pc/hero-detail-443.html) | 未接入 | — | — | 狭援、节钺 | — |
| 444 | [谋·黄忠](https://www.sanguosha.cn/pc/hero-detail-444.html) | 未接入 | — | — | 烈弓 | — |
| 445 | [界·孙休](https://www.sanguosha.cn/pc/hero-detail-445.html) | 未接入 | — | — | 宴诛、兴学、诏缚 | — |
| 446 | [谋·华雄](https://www.sanguosha.cn/pc/hero-detail-446.html) | 未接入 | — | — | 耀武、扬威 | — |
| 447 | [桥公](https://www.sanguosha.cn/pc/hero-detail-447.html) | 未接入 | — | — | 遗珠、鸾俦、共患 | — |
| 448 | [张昌蒲](https://www.sanguosha.cn/pc/hero-detail-448.html) | 未接入 | — | — | 抵诽、严教 | — |
| 449 | [皇甫嵩](https://www.sanguosha.cn/pc/hero-detail-449.html) | 未接入 | — | — | 讨乱、势击、整军 | — |
| 450 | [吕范](https://www.sanguosha.cn/pc/hero-detail-450.html) | 未接入 | — | — | 调度、典财、严纪 | — |
| 451 | [朱儁](https://www.sanguosha.cn/pc/hero-detail-451.html) | 未接入 | — | — | 佯解、拒降、厚俸 | — |
| 452 | [谋·杨婉](https://www.sanguosha.cn/pc/hero-detail-452.html) | 未接入 | — | — | 暝眩、陷仇 | — |
| 453 | [谋·马超](https://www.sanguosha.cn/pc/hero-detail-453.html) | 未接入 | — | — | 铁骑、马术 | — |
| 454 | [谋·张飞](https://www.sanguosha.cn/pc/hero-detail-454.html) | 未接入 | — | — | 咆哮、协击 | — |
| 455 | [谋·赵云](https://www.sanguosha.cn/pc/hero-detail-455.html) | 未接入 | — | — | 龙胆、积著 | — |
| 472 | [傅佥](https://www.sanguosha.cn/pc/hero-detail-472.html) | 未接入 | — | — | 破降、绝勇 | — |
| 473 | [阮慧](https://www.sanguosha.cn/pc/hero-detail-473.html) | 未接入 | — | — | 明察、敬重 | — |
| 492 | [界·沮授](https://www.sanguosha.cn/pc/hero-detail-492.html) | 未接入 | — | — | 渐营、矢北 | — |
| 493 | [谋·孙尚香](https://www.sanguosha.cn/pc/hero-detail-493.html) | 未接入 | — | — | 结姻、良助、枭姬 | — |
| 494 | [马日磾](https://www.sanguosha.cn/pc/hero-detail-494.html) | 未接入 | — | — | 承业、补续 | — |
| 495 | [王濬](https://www.sanguosha.cn/pc/hero-detail-495.html) | 未接入 | — | — | 筑舰、断索 | — |
| 496 | [界·全琮](https://www.sanguosha.cn/pc/hero-detail-496.html) | 未接入 | — | — | 邀名 | — |
| 497 | [谋·夏侯氏](https://www.sanguosha.cn/pc/hero-detail-497.html) | 未接入 | — | — | 燕语、樵拾 | — |
| 498 | [谋·曹操](https://www.sanguosha.cn/pc/hero-detail-498.html) | 未接入 | — | — | 奸雄、清正、护驾 | — |
| 499 | [谋·曹仁](https://www.sanguosha.cn/pc/hero-detail-499.html) | 未接入 | — | — | 据守、解围 | — |
| 500 | [谋·周瑜](https://www.sanguosha.cn/pc/hero-detail-500.html) | 未接入 | — | — | 英姿、反间 | — |
| 501 | [谋·甄姬](https://www.sanguosha.cn/pc/hero-detail-501.html) | 未接入 | — | — | 洛神、倾国 | — |
| 502 | [曹嵩](https://www.sanguosha.cn/pc/hero-detail-502.html) | 未接入 | — | — | 亿金、惯纵 | — |
| 503 | [界·吴懿](https://www.sanguosha.cn/pc/hero-detail-503.html) | 未接入 | — | — | 奔袭 | — |
| 504 | [裴秀](https://www.sanguosha.cn/pc/hero-detail-504.html) | 未接入 | — | — | 行图、爵制 | — |
| 505 | [界·朱治](https://www.sanguosha.cn/pc/hero-detail-505.html) | 未接入 | — | — | 安国 | — |
| 506 | [谋·貂蝉](https://www.sanguosha.cn/pc/hero-detail-506.html) | 未接入 | — | — | 离间、闭月 | — |
| 507 | [谋·袁绍](https://www.sanguosha.cn/pc/hero-detail-507.html) | 未接入 | — | — | 乱击、血裔 | — |
| 508 | [谋·庞统](https://www.sanguosha.cn/pc/hero-detail-508.html) | 未接入 | — | — | 连环、涅槃 | — |
| 509 | [谋·刘备](https://www.sanguosha.cn/pc/hero-detail-509.html) | 未接入 | — | — | 仁德、章武、激将 | — |
| 510 | [谋·姜维](https://www.sanguosha.cn/pc/hero-detail-510.html) | 未接入 | — | — | 挑衅、志继 | — |
| 511 | [谋·法正](https://www.sanguosha.cn/pc/hero-detail-511.html) | 未接入 | — | — | 眩惑、恩怨 | — |
| 512 | [谋·陈宫](https://www.sanguosha.cn/pc/hero-detail-512.html) | 未接入 | — | — | 明策、智迟 | — |
| 513 | [谋·甘宁](https://www.sanguosha.cn/pc/hero-detail-513.html) | 未接入 | — | — | 奇袭、奋威 | — |
| 514 | [谋·黄盖](https://www.sanguosha.cn/pc/hero-detail-514.html) | 未接入 | — | — | 苦肉、诈降 | — |
| 552 | [谋·孙权](https://www.sanguosha.cn/pc/hero-detail-552.html) | 未接入 | — | — | 制衡、统业、救援 | — |
| 553 | [界·张嶷](https://www.sanguosha.cn/pc/hero-detail-553.html) | 未接入 | — | — | 怃戎、矢志 | — |
| 554 | [十常侍](https://www.sanguosha.cn/pc/hero-detail-554.html) | 未接入 | — | — | 党锢、殁亡 | — |
| 555 | [杨阜](https://www.sanguosha.cn/pc/hero-detail-555.html) | 未接入 | — | — | 借兵、扞难 | — |
| 556 | [谋·大乔](https://www.sanguosha.cn/pc/hero-detail-556.html) | 未接入 | — | — | 国色、流离 | — |
| 557 | [谋·孟获](https://www.sanguosha.cn/pc/hero-detail-557.html) | 未接入 | — | — | 祸首、再起 | — |
| 558 | [牵招](https://www.sanguosha.cn/pc/hero-detail-558.html) | 未接入 | — | — | 势吓、镇抚 | — |
| 559 | [濮阳兴](https://www.sanguosha.cn/pc/hero-detail-559.html) | 未接入 | — | — | 征建、众斥 | — |
| 560 | [界·曹休](https://www.sanguosha.cn/pc/hero-detail-560.html) | 可选 | 197 | 23 | 千驹 158、倾袭 421 | 2 / 未核 / 2 |
| 561 | [谋·孙策](https://www.sanguosha.cn/pc/hero-detail-561.html) | 未接入 | — | — | 激昂、魂姿、制霸 | — |
| 562 | [郭女王](https://www.sanguosha.cn/pc/hero-detail-562.html) | 未接入 | — | — | 易宠、诬诽 | — |
| 563 | [星·魏延](https://www.sanguosha.cn/pc/hero-detail-563.html) | 未接入 | — | — | 孤厉、骜肆 | — |
| 564 | [界·朱桓](https://www.sanguosha.cn/pc/hero-detail-564.html) | 未接入 | — | — | 奋励、平寇 | — |
| 565 | [谋·祝融](https://www.sanguosha.cn/pc/hero-detail-565.html) | 未接入 | — | — | 烈刃、巨象 | — |
| 566 | [阎象](https://www.sanguosha.cn/pc/hero-detail-566.html) | 未接入 | — | — | 苦谏、睿敛 | — |
| 567 | [星·周不疑](https://www.sanguosha.cn/pc/hero-detail-567.html) | 未接入 | — | — | 慧夭、雀颂 | — |
| 568 | [神华佗](https://www.sanguosha.cn/pc/hero-detail-568.html) | 未接入 | — | — | 五灵、游医 | — |
| 569 | [谋·卢植](https://www.sanguosha.cn/pc/hero-detail-569.html) | 未接入 | — | — | 明任、贞良 | — |
| 570 | [鲍信](https://www.sanguosha.cn/pc/hero-detail-570.html) | 未接入 | — | — | 募讨、毅谋 | — |
| 571 | [谋·诸葛亮](https://www.sanguosha.cn/pc/hero-detail-571.html) | 可选 | 231 | 40 | 火计 615、看破 577、观星 218、空城 77 | 4 / 未核 / 未核 |
| 572 | [谋·关羽](https://www.sanguosha.cn/pc/hero-detail-572.html) | 未接入 | — | — | 武圣、义绝 | — |
| 573 | [胡班](https://www.sanguosha.cn/pc/hero-detail-573.html) | 未接入 | — | — | 义烈 | — |
| 574 | [陈珪](https://www.sanguosha.cn/pc/hero-detail-574.html) | 未接入 | — | — | 诡谋、州贤 | — |
| 576 | [谋·曹丕](https://www.sanguosha.cn/pc/hero-detail-576.html) | 未接入 | — | — | 行殇、放逐、颂威 | — |
| 577 | [谋·黄月英](https://www.sanguosha.cn/pc/hero-detail-577.html) | 未接入 | — | — | 集智、奇才 | — |
| 578 | [谋·小乔](https://www.sanguosha.cn/pc/hero-detail-578.html) | 未接入 | — | — | 天香、红颜 | — |
| 579 | [木鹿大王](https://www.sanguosha.cn/pc/hero-detail-579.html) | 未接入 | — | — | 兽法、咒鳞、御象 | — |
| 580 | [霍峻](https://www.sanguosha.cn/pc/hero-detail-580.html) | 未接入 | — | — | 伺怠、竭御 | — |
| 581 | [神鲁肃](https://www.sanguosha.cn/pc/hero-detail-581.html) | 未接入 | — | — | 榻谟、定州、智盟 | — |
| 583 | [谋·夏侯惇](https://www.sanguosha.cn/pc/hero-detail-583.html) | 未接入 | — | — | 刚烈、清俭 | — |
| 584 | [曹髦](https://www.sanguosha.cn/pc/hero-detail-584.html) | 未接入 | — | — | 潜龙、卫统 | — |
| 587 | [谋·公孙瓒](https://www.sanguosha.cn/pc/hero-detail-587.html) | 未接入 | — | — | 义从、趫猛 | — |
| 588 | [司马孚](https://www.sanguosha.cn/pc/hero-detail-588.html) | 未接入 | — | — | 蹒襄、臣节 | — |
| 589 | [谋·韩当](https://www.sanguosha.cn/pc/hero-detail-589.html) | 未接入 | — | — | 弓骑、解烦 | — |
| 590 | [谋·陆逊](https://www.sanguosha.cn/pc/hero-detail-590.html) | 未接入 | — | — | 谦逊、连营 | — |
| 591 | [来敏](https://www.sanguosha.cn/pc/hero-detail-591.html) | 未接入 | — | — | 来寿、乱群 | — |
| 593 | [张奋](https://www.sanguosha.cn/pc/hero-detail-593.html) | 未接入 | — | — | 渠冲、逊节、大攻车·进击、大攻车·守御 | — |
| 594 | [文钦](https://www.sanguosha.cn/pc/hero-detail-594.html) | 未接入 | — | — | 孛明、仇铓 | — |
| 595 | [SP甄姬](https://www.sanguosha.cn/pc/hero-detail-595.html) | 未接入 | — | — | 博鉴、济危 | — |
| 596 | [贾充](https://www.sanguosha.cn/pc/hero-detail-596.html) | 未接入 | — | — | 悖逆、定法 | — |
| 597 | [谋·贾诩](https://www.sanguosha.cn/pc/hero-detail-597.html) | 未接入 | — | — | 完杀、乱武、帷幕 | — |
| 598 | [谋·诸葛瑾](https://www.sanguosha.cn/pc/hero-detail-598.html) | 未接入 | — | — | 缓释、弘援、明哲 | — |
| 599 | [司马昭](https://www.sanguosha.cn/pc/hero-detail-599.html) | 未接入 | — | — | 挟征、谦吞、威肆、昭凶 | — |
| 600 | [势·太史慈](https://www.sanguosha.cn/pc/hero-detail-600.html) | 未接入 | — | — | 酣战、战烈、振锋 | — |
| 601 | [星·董卓](https://www.sanguosha.cn/pc/hero-detail-601.html) | 未接入 | — | — | 雄进、镇边、暴袭 | — |
| 602 | [势·董昭](https://www.sanguosha.cn/pc/hero-detail-602.html) | 未接入 | — | — | 妙略、迎驾 | — |
| 603 | [王经](https://www.sanguosha.cn/pc/hero-detail-603.html) | 未接入 | — | — | 阻进、节谏 | — |
| 604 | [友·诸葛亮](https://www.sanguosha.cn/pc/hero-detail-604.html) | 未接入 | — | — | 演策、方遒、共砺 | — |
| 605 | [友·庞统](https://www.sanguosha.cn/pc/hero-detail-605.html) | 未接入 | — | — | 漫卷、养名、共砺 | — |
| 606 | [友·徐庶](https://www.sanguosha.cn/pc/hero-detail-606.html) | 未接入 | — | — | 侠行、启诲、共砺 | — |
| 607 | [谋·郭淮](https://www.sanguosha.cn/pc/hero-detail-607.html) | 未接入 | — | — | 精策 | — |
| 608 | [清河公主](https://www.sanguosha.cn/pc/hero-detail-608.html) | 未接入 | — | — | 谮构、诽离 | — |
| 609 | [娄圭](https://www.sanguosha.cn/pc/hero-detail-609.html) | 未接入 | — | — | 灌沙、急御 | — |
| 610 | [势·于吉](https://www.sanguosha.cn/pc/hero-detail-610.html) | 未接入 | — | — | 符济、道转 | — |
| 611 | [杨弘](https://www.sanguosha.cn/pc/hero-detail-611.html) | 未接入 | — | — | 间计、远谟 | — |
| 612 | [张布](https://www.sanguosha.cn/pc/hero-detail-612.html) | 未接入 | — | — | 惩凶、妄专 | — |
| 613 | [谋·吕布](https://www.sanguosha.cn/pc/hero-detail-613.html) | 未接入 | — | — | 无双、利驭 | — |
| 614 | [吴珂](https://www.sanguosha.cn/pc/hero-detail-614.html) | 未接入 | — | — | 谙达、助国 | — |
| 615 | [势·魏延](https://www.sanguosha.cn/pc/hero-detail-615.html) | 可选 | 230 | 40 | 壮誓 394、饮战 283、忠傲 222、狂骨 285、困奋 310 | 5 / 未核 / 未核 |
| 616 | [孙韶](https://www.sanguosha.cn/pc/hero-detail-616.html) | 未接入 | — | — | 敢决、筑墼 | — |
| 617 | [势·陈到](https://www.sanguosha.cn/pc/hero-detail-617.html) | 未接入 | — | — | 往烈、弘毅 | — |
| 618 | [庞羲](https://www.sanguosha.cn/pc/hero-detail-618.html) | 未接入 | — | — | 蓄业、匡襄 | — |
| 619 | [势·陆郁生](https://www.sanguosha.cn/pc/hero-detail-619.html) | 未接入 | — | — | 润微、霜怀 | — |
| 620 | [势·黄祖](https://www.sanguosha.cn/pc/hero-detail-620.html) | 未接入 | — | — | 鸱张、断鞅 | — |
| 621 | [笮融](https://www.sanguosha.cn/pc/hero-detail-621.html) | 未接入 | — | — | 浮图、净土、劫辨、佛宗 | — |
| 622 | [势·张燕](https://www.sanguosha.cn/pc/hero-detail-622.html) | 未接入 | — | — | 飞径、骁戈 | — |
| 623 | [势·田丰](https://www.sanguosha.cn/pc/hero-detail-623.html) | 未接入 | — | — | 刚鲠、死谏 | — |
| 630 | [乐就](https://www.sanguosha.cn/pc/hero-detail-630.html) | 未接入 | — | — | 催进 | — |
| 631 | [势·国渊](https://www.sanguosha.cn/pc/hero-detail-631.html) | 未接入 | — | — | 清蹈、修耕、陈赦 | — |
| 632 | [SP曹操](https://www.sanguosha.cn/pc/hero-detail-632.html) | 未接入 | — | — | 令法、治暗 | — |
| 633 | [势·辛宪英](https://www.sanguosha.cn/pc/hero-detail-633.html) | 未接入 | — | — | 诫节、清识 | — |
| 634 | [孟达](https://www.sanguosha.cn/pc/hero-detail-634.html) | 未接入 | — | — | 积戾、恃术 | — |
| 635 | [蒋济](https://www.sanguosha.cn/pc/hero-detail-635.html) | 未接入 | — | — | 急筹、机论 | — |
| 636 | [玄·毌丘俭](https://www.sanguosha.cn/pc/hero-detail-636.html) | 未接入 | — | — | 摧阵、溃离 | — |
| 637 | [崔芙](https://www.sanguosha.cn/pc/hero-detail-637.html) | 待核来源 | — | — | 裁裘、袭裳、褽装、褽装、褽装 | — |
| 638 | [势·鲁肃](https://www.sanguosha.cn/pc/hero-detail-638.html) | 未接入 | — | — | 好施、缔盟 | — |
| 639 | [势·陈祗](https://www.sanguosha.cn/pc/hero-detail-639.html) | 未接入 | — | — | 权宠、任行 | — |
| 640 | [势·钟会](https://www.sanguosha.cn/pc/hero-detail-640.html) | 未接入 | — | — | 肆恣、挟志、迂难、克昌 | — |
| 641 | [势·王昶](https://www.sanguosha.cn/pc/hero-detail-641.html) | 未接入 | — | — | 开济、慑叛 | — |
| 642 | [SP于禁](https://www.sanguosha.cn/pc/hero-detail-642.html) | 未接入 | — | — | 镇军 | — |
| 643 | [势·邓艾](https://www.sanguosha.cn/pc/hero-detail-643.html) | 可选 | 200 | 24 | 屯田 0、凿险 0、急袭 821 | 3 / 未核 / 未核 |
| 644 | [势·桓阶](https://www.sanguosha.cn/pc/hero-detail-644.html) | 未接入 | — | — | 共谋、正朔 | — |
| 645 | [神姜维](https://www.sanguosha.cn/pc/hero-detail-645.html) | 可选 | 208 | 4 | 星魂 1297、天涛 0、神霈 161、回天 126 | 4 / 未核 / 未核 |
| 646 | [张既](https://www.sanguosha.cn/pc/hero-detail-646.html) | 未接入 | — | — | 定镇、攸业 | — |
| 647 | [骥·张辽](https://www.sanguosha.cn/pc/hero-detail-647.html) | 未接入 | — | — | 冲垒、荡势、合御 | — |
| 648 | [骥·李典](https://www.sanguosha.cn/pc/hero-detail-648.html) | 未接入 | — | — | 断津、慨公、合御 | — |
| 649 | [骥·乐进](https://www.sanguosha.cn/pc/hero-detail-649.html) | 未接入 | — | — | 陷坚、折锐、合御 | — |
| 650 | [星·法正](https://www.sanguosha.cn/pc/hero-detail-650.html) | 待核来源 | — | — | 藏铗、堕洄、跃渊 | — |
| 651 | [阳球](https://www.sanguosha.cn/pc/hero-detail-651.html) | 待核来源 | — | — | 藏铗、堕洄、跃渊 | — |
| 652 | [谋·朱然](https://www.sanguosha.cn/pc/hero-detail-652.html) | 未接入 | — | — | 镇围、合援 | — |
| 654 | [谋·张郃](https://www.sanguosha.cn/pc/hero-detail-654.html) | 未接入 | — | — | 巧变、料势 | — |
| 655 | [国战于禁](https://www.sanguosha.cn/pc/hero-detail-655.html) | 未接入 | — | — | 节钺 | — |
| 656 | [谋·田豫](https://www.sanguosha.cn/pc/hero-detail-656.html) | 未接入 | — | — | 震袭、扬师 | — |
| 657 | [神马超](https://www.sanguosha.cn/pc/hero-detail-657.html) | 未接入 | — | — | 驭雳、霆威、寂灭 | — |
| 658 | [彻里吉](https://www.sanguosha.cn/pc/hero-detail-658.html) | 未接入 | — | — | 驱乘、羌勇 | — |
| 660 | [势·孙綝](https://www.sanguosha.cn/pc/hero-detail-660.html) | 未接入 | — | — | 逆固、戮连 | — |
| 661 | [势·孙峻](https://www.sanguosha.cn/pc/hero-detail-661.html) | 未接入 | — | — | 凶图、先率 | — |
| 662 | [势·周瑜](https://www.sanguosha.cn/pc/hero-detail-662.html) | 未接入 | — | — | 炽沄、焰洄、焚涛、雄姿 | — |
| 663 | [界周妃](https://www.sanguosha.cn/pc/hero-detail-663.html) | 未接入 | — | — | 良姻、箜声 | — |
| 664 | [星王朗](https://www.sanguosha.cn/pc/hero-detail-664.html) | 未接入 | — | — | 负隅、瞻势 | — |
| 665 | [势·曹真](https://www.sanguosha.cn/pc/hero-detail-665.html) | 未接入 | — | — | 伺锋 | — |
| 666 | [势·小乔](https://www.sanguosha.cn/pc/hero-detail-666.html) | 未接入 | — | — | 合韵、音洄 | — |
| 667 | [界严颜](https://www.sanguosha.cn/pc/hero-detail-667.html) | 未接入 | — | — | 拒战 | — |
| 668 | [崔琰毛玠](https://www.sanguosha.cn/pc/hero-detail-668.html) | 未接入 | — | — | 奉迎、征辟 | — |
| 669 | [司马伷](https://www.sanguosha.cn/pc/hero-detail-669.html) | 未接入 | — | — | 避锋、宿望 | — |
| 670 | [势·贺齐](https://www.sanguosha.cn/pc/hero-detail-670.html) | 未接入 | — | — | 闪袭、绮胄 | — |
| 671 | [界王基](https://www.sanguosha.cn/pc/hero-detail-671.html) | 未接入 | — | — | 奇制、进趋 | — |
| 672 | [势·赵云](https://www.sanguosha.cn/pc/hero-detail-672.html) | 未接入 | — | — | 武翊、摧锋 | — |
| 673 | [势·陈群](https://www.sanguosha.cn/pc/hero-detail-673.html) | 未接入 | — | — | 定品、法恩 | — |
| 674 | [谋郭攸之](https://www.sanguosha.cn/pc/hero-detail-674.html) | 未接入 | — | — | 裨阙、忠纯 | — |
| 675 | [邴原](https://www.sanguosha.cn/pc/hero-detail-675.html) | 未接入 | — | — | 秉德、清滔 | — |
| 691 | [苏越](https://www.sanguosha.cn/pc/hero-detail-691.html) | 未接入 | — | — | 筑殿、罗材 | — |
| 692 | [星马岱](https://www.sanguosha.cn/pc/hero-detail-692.html) | 未接入 | — | — | 隐锋、陇骁、决仇、马术 | — |
| 693 | [界郭皇后](https://www.sanguosha.cn/pc/hero-detail-693.html) | 未接入 | — | — | 矫诏、殚心 | — |
| 698 | [魔曹植](https://www.sanguosha.cn/pc/hero-detail-698.html) | 未接入 | — | — | 维清、式微、黍离 | — |
| 699 | [丁姝](https://www.sanguosha.cn/pc/hero-detail-699.html) | 未接入 | — | — | 照抚、泣留 | — |

## 国战

| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 1 | [刘备](https://www.sanguosha.cn/pc/hero-detail-1.html) | 可选 | 906 | 14 | 仁德 11152 | 1 / 未核 / 1 |
| 2 | [关羽](https://www.sanguosha.cn/pc/hero-detail-2.html) | 可选 | 986 | 12 | 武圣 4219 | 1 / 未核 / 1 |
| 3 | [张飞](https://www.sanguosha.cn/pc/hero-detail-3.html) | 可选 | 972 | 15 | 咆哮 1674 | 1 / 未核 / 未核 |
| 4 | [诸葛亮](https://www.sanguosha.cn/pc/hero-detail-4.html) | 可选 | 983 | 11 | 观星 5668 | 1 / 未核 / 未核 |
| 6 | [马超](https://www.sanguosha.cn/pc/hero-detail-6.html) | 可选 | 980 | 14 | 马术 1017 | 1 / 未核 / 未核 |
| 7 | [黄月英](https://www.sanguosha.cn/pc/hero-detail-7.html) | 可选 | 950 | 11 | 集智 5042、奇才 211 | 2 / 未核 / 1 |
| 8 | [孙权](https://www.sanguosha.cn/pc/hero-detail-8.html) | 可选 | 984 | 15 | 制衡 5996 | 1 / 未核 / 未核 |
| 9 | [甘宁](https://www.sanguosha.cn/pc/hero-detail-9.html) | 待核来源 | — | — | 奇袭 | — |
| 13 | [大乔](https://www.sanguosha.cn/pc/hero-detail-13.html) | 可选 | 967 | 12 | 国色 4571、流离 1665 | 2 / 未核 / 未核 |
| 15 | [曹操](https://www.sanguosha.cn/pc/hero-detail-15.html) | 可选 | 984 | 11 | 奸雄 2750 | 1 / 未核 / 未核 |
| 16 | [司马懿](https://www.sanguosha.cn/pc/hero-detail-16.html) | 可选 | 930 | 27 | 反馈 2604、鬼才 6789 | 2 / 未核 / 未核 |
| 17 | [夏侯惇](https://www.sanguosha.cn/pc/hero-detail-17.html) | 可选 | 973 | 11 | 刚烈 3334 | 1 / 未核 / 未核 |
| 18 | [张辽](https://www.sanguosha.cn/pc/hero-detail-18.html) | 可选 | 934 | 12 | 突袭 5306 | 1 / 未核 / 未核 |
| 19 | [许褚](https://www.sanguosha.cn/pc/hero-detail-19.html) | 可选 | 979 | 13 | 裸衣 5254 | 1 / 未核 / 1 |
| 20 | [郭嘉](https://www.sanguosha.cn/pc/hero-detail-20.html) | 可选 | 1004 | 13 | 天妒 2631、遗计 3219 | 2 / 未核 / 未核 |
| 21 | [甄姬](https://www.sanguosha.cn/pc/hero-detail-21.html) | 可选 | 992 | 11 | 洛神 12213、倾国 1363 | 2 / 未核 / 未核 |
| 22 | [华佗](https://www.sanguosha.cn/pc/hero-detail-22.html) | 可选 | 960 | 15 | 急救 1615 | 1 / 未核 / 未核 |
| 23 | [吕布](https://www.sanguosha.cn/pc/hero-detail-23.html) | 可选 | 1017 | 29 | 无双 5922 | 1 / 未核 / 未核 |
| 24 | [貂蝉](https://www.sanguosha.cn/pc/hero-detail-24.html) | 可选 | 942 | 12 | 闭月 4888、离间 2948 | 2 / 未核 / 未核 |
| 25 | [孙尚香](https://www.sanguosha.cn/pc/hero-detail-25.html) | 可选 | 986 | 13 | 枭姬 3610、结姻 6308 | 2 / 未核 / 未核 |
| 26 | [黄忠](https://www.sanguosha.cn/pc/hero-detail-26.html) | 待核来源 | — | — | 烈弓 | — |
| 28 | [夏侯渊](https://www.sanguosha.cn/pc/hero-detail-28.html) | 待核来源 | — | — | 神速 | — |
| 30 | [小乔](https://www.sanguosha.cn/pc/hero-detail-30.html) | 可选 | 987 | 28 | 红颜 486 | 1 / 未核 / 未核 |
| 32 | [张角](https://www.sanguosha.cn/pc/hero-detail-32.html) | 可选 | 954 | 27 | 雷击 1105、鬼道 4547 | 2 / 未核 / 未核 |
| 34 | [典韦](https://www.sanguosha.cn/pc/hero-detail-34.html) | 待核来源 | — | — | 强袭 | — |
| 35 | [荀彧](https://www.sanguosha.cn/pc/hero-detail-35.html) | 可选 | 944 | 12 | 驱虎 1668、节命 3202 | 2 / 未核 / 未核 |
| 36 | [庞统](https://www.sanguosha.cn/pc/hero-detail-36.html) | 可选 | 970 | 15 | 连环 4616、涅槃 727 | 2 / 未核 / 未核 |
| 37 | [卧龙诸葛](https://www.sanguosha.cn/pc/hero-detail-37.html) | 可选 | 975 | 29 | 八阵 3220、火计 4428、看破 6505 | 3 / 未核 / 未核 |
| 38 | [太史慈](https://www.sanguosha.cn/pc/hero-detail-38.html) | 可选 | 954 | 12 | 天义 5022 | 1 / 未核 / 未核 |
| 39 | [庞德](https://www.sanguosha.cn/pc/hero-detail-39.html) | 可选 | 955 | 11 | 马术 961 | 1 / 未核 / 未核 |
| 40 | [颜良文丑](https://www.sanguosha.cn/pc/hero-detail-40.html) | 可选 | 921 | 11 | 双雄 6358 | 1 / 未核 / 未核 |
| 43 | [曹丕](https://www.sanguosha.cn/pc/hero-detail-43.html) | 待核来源 | — | — | 行殇 | — |
| 44 | [孙坚](https://www.sanguosha.cn/pc/hero-detail-44.html) | 可选 | 948 | 15 | 英魂 3964 | 1 / 未核 / 未核 |
| 46 | [祝融](https://www.sanguosha.cn/pc/hero-detail-46.html) | 可选 | 935 | 15 | 巨象 2468、烈刃 911 | 2 / 未核 / 未核 |
| 47 | [孟获](https://www.sanguosha.cn/pc/hero-detail-47.html) | 可选 | 947 | 15 | 祸首 1607、再起 5364 | 2 / 未核 / 未核 |
| 48 | [贾诩](https://www.sanguosha.cn/pc/hero-detail-48.html) | 可选 | 984 | 12 | 完杀 1730、乱武 966 | 2 / 未核 / 未核 |
| 49 | [鲁肃](https://www.sanguosha.cn/pc/hero-detail-49.html) | 可选 | 947 | 14 | 好施 4665、缔盟 3917 | 2 / 未核 / 未核 |
| 50 | [张郃](https://www.sanguosha.cn/pc/hero-detail-50.html) | 可选 | 980 | 12 | 巧变 15357 | 1 / 未核 / 未核 |
| 51 | [邓艾](https://www.sanguosha.cn/pc/hero-detail-51.html) | 未接入 | — | — | 屯田 | — |
| 52 | [姜维](https://www.sanguosha.cn/pc/hero-detail-52.html) | 待核来源 | — | — | 挑衅 | — |
| 53 | [刘禅](https://www.sanguosha.cn/pc/hero-detail-53.html) | 可选 | 916 | 31 | 享乐 0、放权 4879 | 2 / 未核 / 未核 |
| 54 | [孙策](https://www.sanguosha.cn/pc/hero-detail-54.html) | 未接入 | — | — | 激昂 | — |
| 55 | [张昭张纮](https://www.sanguosha.cn/pc/hero-detail-55.html) | 可选 | 947 | 13 | 直谏 3306、固政 3958 | 2 / 未核 / 未核 |
| 57 | [蔡文姬](https://www.sanguosha.cn/pc/hero-detail-57.html) | 可选 | 978 | 13 | 悲歌 5467、断肠 0 | 2 / 未核 / 未核 |
| 67 | [SP庞德](https://www.sanguosha.cn/pc/hero-detail-67.html) | 未接入 | — | — | 马术 | — |
| 68 | [SP关羽](https://www.sanguosha.cn/pc/hero-detail-68.html) | 未接入 | — | — | 武圣 | — |
| 71 | [SP貂蝉](https://www.sanguosha.cn/pc/hero-detail-71.html) | 未接入 | — | — | 闭月 | — |
| 82 | [乐进](https://www.sanguosha.cn/pc/hero-detail-82.html) | 可选 | 930 | 11 | 骁果 4751 | 1 / 未核 / 未核 |
| 87 | [丁奉](https://www.sanguosha.cn/pc/hero-detail-87.html) | 待核来源 | — | — | 短兵、奋迅 | — |
| 88 | [潘凤](https://www.sanguosha.cn/pc/hero-detail-88.html) | 待核来源 | — | — | 狂斧 | — |
| 92 | [何太后](https://www.sanguosha.cn/pc/hero-detail-92.html) | 未接入 | — | — | 鸩毒、戚乱 | — |
| 106 | [马谡](https://www.sanguosha.cn/pc/hero-detail-106.html) | 未接入 | — | — | 制蛮 | — |
| 113 | [荀攸](https://www.sanguosha.cn/pc/hero-detail-113.html) | 未接入 | — | — | 奇策、智愚 | — |
| 138 | [马岱](https://www.sanguosha.cn/pc/hero-detail-138.html) | 未接入 | — | — | 马术 | — |
| 147 | [界·周泰](https://www.sanguosha.cn/pc/hero-detail-147.html) | 未接入 | — | — | 不屈、奋激 | — |
| 149 | [界·张角](https://www.sanguosha.cn/pc/hero-detail-149.html) | 未接入 | — | — | 鬼道 | — |
| 152 | [界·刘备](https://www.sanguosha.cn/pc/hero-detail-152.html) | 未接入 | — | — | 仁德 | — |
| 156 | [界·马超](https://www.sanguosha.cn/pc/hero-detail-156.html) | 未接入 | — | — | 马术 | — |
| 158 | [界·甘宁](https://www.sanguosha.cn/pc/hero-detail-158.html) | 未接入 | — | — | 奇袭 | — |
| 161 | [界·周瑜](https://www.sanguosha.cn/pc/hero-detail-161.html) | 未接入 | — | — | 英姿、反间 | — |
| 162 | [界·大乔](https://www.sanguosha.cn/pc/hero-detail-162.html) | 未接入 | — | — | 流离 | — |
| 165 | [界·司马懿](https://www.sanguosha.cn/pc/hero-detail-165.html) | 未接入 | — | — | 鬼才 | — |
| 166 | [界·夏侯惇](https://www.sanguosha.cn/pc/hero-detail-166.html) | 未接入 | — | — | 刚烈 | — |
| 169 | [界·郭嘉](https://www.sanguosha.cn/pc/hero-detail-169.html) | 未接入 | — | — | 天妒 | — |
| 170 | [李典](https://www.sanguosha.cn/pc/hero-detail-170.html) | 未接入 | — | — | 恂恂、忘隙 | — |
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
| 308 | [界·魏延](https://www.sanguosha.cn/pc/hero-detail-308.html) | 未接入 | — | — | 狂骨 | — |
| 311 | [界·小乔](https://www.sanguosha.cn/pc/hero-detail-311.html) | 未接入 | — | — | 天香、红颜 | — |
| 314 | [甘夫人](https://www.sanguosha.cn/pc/hero-detail-314.html) | 待核来源 | — | — | 淑慎、神智 | — |
| 316 | [孔融](https://www.sanguosha.cn/pc/hero-detail-316.html) | 可选 | 968 | 15 | 名士 492、礼让 6488 | 2 / 未核 / 未核 |
| 317 | [纪灵](https://www.sanguosha.cn/pc/hero-detail-317.html) | 待核来源 | — | — | 双刃 | — |
| 318 | [田丰](https://www.sanguosha.cn/pc/hero-detail-318.html) | 待核来源 | — | — | 死谏、随势 | — |
| 319 | [邹氏](https://www.sanguosha.cn/pc/hero-detail-319.html) | 可选 | 931 | 14 | 祸水 0、倾城 0 | 2 / 未核 / 未核 |
| 320 | [蒋琬费祎](https://www.sanguosha.cn/pc/hero-detail-320.html) | 未接入 | — | — | 生息、守成 | — |
| 321 | [臧霸](https://www.sanguosha.cn/pc/hero-detail-321.html) | 待核来源 | — | — | 横江 | — |
| 322 | [糜夫人](https://www.sanguosha.cn/pc/hero-detail-322.html) | 待核来源 | — | — | 闺秀、存嗣 | — |
| 323 | [陈武董袭](https://www.sanguosha.cn/pc/hero-detail-323.html) | 未接入 | — | — | 断绁、奋命 | — |
| 324 | [张任](https://www.sanguosha.cn/pc/hero-detail-324.html) | 待核来源 | — | — | 穿心、锋矢 | — |
| 325 | [蒋钦](https://www.sanguosha.cn/pc/hero-detail-325.html) | 待核来源 | — | — | 尚义、鸟翔 | — |
| 326 | [李傕郭汜](https://www.sanguosha.cn/pc/hero-detail-326.html) | 未接入 | — | — | 凶算 | — |
| 327 | [吕范](https://www.sanguosha.cn/pc/hero-detail-327.html) | 未接入 | — | — | 调度、典财 | — |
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

## 待核玩法

| ID | 武将 | 选将池 | 整局 | 样局编号 | 技能及事件次数 | 引擎／房间／Flash 定向通过数 |
| ---: | --- | --- | ---: | ---: | --- | --- |
| 653 | [朱绩](https://www.sanguosha.cn/pc/hero-detail-653.html) | 待核来源 | — | — | — | — |
| 659 | [马腾](https://www.sanguosha.cn/pc/hero-detail-659.html) | 待核来源 | — | — | — | — |
