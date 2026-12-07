# 经典国战

房间模式 `kingdoms` 使用四势力、双将和独立游戏牌堆。实体范围取自游卡 2012 年发售的基础盒。线上采用经典 OL 的 4 至 8 席、每席四个候选将，人数与候选数量均为房间全员一致的规则。所有玩家从同一份牌池取牌。实体基础盒支持 2 至 12 人，盒内有 60 张武将、108 张游戏牌、12 张体力牌及 4 张野心家牌。[游卡 2012 年发行说明](https://www.prnasia.com/story/68213-1.shtml) · [游卡国战专题](https://guozhan.sanguosha.com/novice_teaching/guozhan.html) · [繁体实体盒数量和规则](https://www.phantasia.tw/bg/home/2520) · [OL 开局](https://guozhan.sanguosha.com/game_rule/ready_to_play.html)

## 选将、身份与胜负

| 时机 | 本局如何结算 |
| --- | --- |
| 选将 | 从候选中私选一主一副，两张牌必须同势力。完整体力为两张将牌上阴阳鱼数之和向下取整。两张各有半鱼的牌能拼出一点体力。 |
| 尚未明置 | 玩家可见自己的双将。对手只知道两张牌均暗置。未明置武将没有公开势力与性别，到了技能时机可以明置对应将牌。 |
| 明置 | 只亮一张时以该张的性别为准，两张都亮后以主将为准。第一位主动明置的角色可摸两张。 |
| 双将第一次全明 | 若剩余半鱼，可摸一张。珠联璧合另给出摸两张或回复一点体力的选择。倾城盖回再亮不能重领。 |
| 势力过半 | 确定势力时，以开局人数为分母。某印刷势力将超过半数时，新明置者成为独立野心家。两名野心家也互为敌对势力。 |
| 死亡与结算 | 暗将死亡时验明势力。已确定势力的凶手击杀己方须弃掉所有手牌和装备，击杀敌方摸该势力人数的牌，包含刚死亡者。存活者均已确定势力且只剩一个势力时游戏结束。 |

官方专题给出了 6/7 人出现第 4 名、8 人出现第 5 名同印刷势力时的野心家示例。结算后死亡的同势力角色也可以随阵营获胜。[暗将、性别与野心家](https://guozhan.sanguosha.com/game_rule/dark_rule.html) · [珠联璧合](https://guozhan.sanguosha.com/game_rule/fits.html) · [击杀奖惩](https://guozhan.sanguosha.com/game_rule/role_death.html) · [阵营胜负](https://guozhan.sanguosha.com/game_rule/settlement.html)

## 基础盒名单

| 势力 | 15 张武将牌 |
| --- | --- |
| 魏 | 曹操、司马懿、夏侯惇、张辽、许褚、郭嘉、甄姬、夏侯渊、曹仁、典韦、荀彧、徐晃、曹丕、张郃、乐进 |
| 蜀 | 刘备、关羽、张飞、诸葛亮、赵云、马超、黄月英、黄忠、魏延、庞统、卧龙诸葛亮、孟获、祝融、刘禅、甘夫人 |
| 吴 | 孙权、甘宁、吕蒙、黄盖、周瑜、大乔、陆逊、孙尚香、小乔、周泰、太史慈、孙坚、鲁肃、张昭张纮、丁奉 |
| 群 | 华佗、吕布、貂蝉、张角、袁绍、颜良文丑、庞德、贾诩、蔡文姬、孔融、田丰、纪灵、邹氏、马腾、潘凤 |

`game/kingdoms-catalog.ts` 保存每张将牌的体力、性别、技能和 19 组双向珠联关系。单张将牌与该角色在身份局的技能由各自目录维护。卧龙诸葛亮在程序中有独立名称以区分两张诸葛亮牌。[游卡武将索引](https://guozhan.sanguosha.com/prince_brand/) · [刘备的三位珠联武将](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/shu/2013/0126/48.html) · [黄月英与两张诸葛亮](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/shu/2013/0126/54.html) · [游卡珠联专题](https://www.sanguosha.com/news/20150112_4426_5515)

**版次差异。** 关羽采用 2.5 鱼，按 2013 国战专题的武圣从红色手牌转化。吕布、纪灵按实体规则集的国标条目分别取 2.5、2 鱼，旧 OL 专题目录分别写作 2、1.5。陆逊按线上四次度势，游卡在 2013 年的署名稿中说明过这一调整。当时的枭姬按一次装备损失、洛神在技能结束时收牌。仅看身份版的同名武将无法复核这些差异。[关羽专题](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/shu/2013/0126/49.html) · [旧 OL 群将目录](https://guozhan.sanguosha.com/a/kapaiyilan/list_13_9.html) · [凌天翼《三国杀官方规则集》群将条目存档](https://gltjk.com/sanguosha/rules/card/hero/neutral.html) · [游卡对初版线上与实体差异的说明](https://www.prnasia.com/story/75615-1.shtml)

## 108 张游戏牌

牌堆由 54 张基本牌、34 张锦囊（含延时）和 20 张装备组成。每种花色均为 27 张。完整花色、点数和重复牌位按 A 至 K 排列于 `game/kingdoms-deck.ts`。例如，国战【兵粮寸断】在黑桃 10 和梅花 10，各有一张。[游卡游戏牌索引](https://guozhan.sanguosha.com/game_card/)

| 国战专属牌 | 数量 | 对实现影响最大的规则 |
| --- | ---: | --- |
| 远交近攻 | 1 | 使用者与目标都要已明置且势力不同。目标先摸一张，使用者随后摸三张。无懈会一起抵消两次摸牌。[官方 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/youxipai/jinnanpai/2013/0128/106.html) |
| 知己知彼 | 2 | 私下观看一个暗将位置或目标的全部手牌，也可重铸。所见内容只进入观察者的局内记忆。[官方牌面](https://guozhan.sanguosha.com/a/kapaiyilan/youxipai/jinnanpai/2013/0128/105.html) |
| 以逸待劳 | 2 | 使用者和已确定同势力的角色依次各摸两张，所有摸牌结束后再依次各弃两张。[官方 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/youxipai/jinnanpai/2013/0128/104.html) |
| 无懈可击·国 | 2 | 可以只抵消当前目标的效果，或保护当时已知同势力且尚未结算的目标。之后明置的新队友不追溯。对这张无懈的反无懈同时撤销整组保护。[官方示例](https://guozhan.sanguosha.com/a/kapaiyilan/youxipai/jinnanpai/2013/0128/100.html) |
| 吴六剑 | 1 | 武器范围 2，其他已确定同势力角色攻击范围加 1。[官方装备索引](https://guozhan.sanguosha.com/a/kapaiyilan/youxipai/zhuangbeipai/) |
| 三尖两刃刀 | 1 | 武器范围 3。杀伤害结算完且目标存活后，可以弃一张手牌，再对距离该目标 1 的另一人造成一点普通伤害。[官方装备索引](https://guozhan.sanguosha.com/a/kapaiyilan/youxipai/zhuangbeipai/) |

## 自动化回归

在仓库根目录运行 `node --import tsx --test game/kingdoms-cards.test.ts`。该文件检查四势力名单、珠联对称性、牌数和每种国战专属牌，并从规则引擎入口逐将验证以下情况。

| 武将 | 已覆盖的结算边界 |
| --- | --- |
| 乐进 | 别人的结束阶段弃基本牌。对方可弃手中或装备区的装备，亦可选择受伤。[骁果](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/wei/2013/0126/47.html) |
| 甘夫人 | 神智比较当前体力与实际弃牌数，淑慎只允许选其他同势力角色。[蜀将索引](https://guozhan.sanguosha.com/prince_brand/list_14_4.html) |
| 丁奉 | 奋迅改变单向距离。短兵增加的杀目标中，至少要有一人距离为 1。[丁奉 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/wu/2013/0127/77.html) |
| 孔融 | 尚有暗将的来源造成伤害时，先结算名士，再处理藤甲。礼让区别于重铸、拼点和使用牌。[孔融 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/qun/2013/0127/87.html) |
| 田丰 | 死谏在失去最后手牌时触发。随势分别处理同势力伤害来源导致濒死与同势力角色死亡。[田丰 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/qun/2013/0127/88.html) |
| 纪灵 | 双刃同点结束出牌阶段，获胜可对拼点对象的队友出杀，保留通常的出杀次数。[群将索引](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/qun/list_19_2.html) |
| 邹氏 | 出牌阶段明置祸水，阻止其他人亮将。倾城可暗置对方选定的将，再明置不重复给珠联和半鱼。[邹氏 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/qun/2013/0127/90.html) |
| 马腾 | 雄异包含自己，群体摸牌后检查存活势力人数。不同野心家各算一方。[游卡马腾技能](https://guozhan.sanguosha.com/a/kapaiyilan/list_13_10.html) |
| 潘凤 | 狂斧可弃目标装备，或移入自己空闲的同类型装备区。传导伤害不能触发对杀目标的效果。[游卡潘凤技能](https://guozhan.sanguosha.com/prince_brand/) |

两个武将技能在同一时机生效时，测试还覆盖以下组合。

| 场景 | 预期行为 |
| --- | --- |
| 周瑜与鲁肃的摸牌阶段 | 可发动其中一项或同时发动两项。同时发动先摸五张，再检查是否须把一半手牌分给别人。张辽与许褚也可选择突袭、裸衣或正常摸牌。[鲁肃 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/wu/2013/0127/75.html) |
| 刘备仁德、孙权制衡 | 仁德在同阶段累计送出第三张时回复一次。制衡的手牌与装备合计最多等于体力上限，客户端多选和服务器提交使用同一上限。[蜀将索引](https://guozhan.sanguosha.com/prince_brand/list_14_2.html) · [国标吴将条目存档](https://gltjk.com/sanguosha/rules/card/hero/wu.html) |
| 暗将与伤害 | 铁索传导轮到小乔时可明置，以红颜转化的红桃发动天香。司马懿与郭嘉受伤后，可先选反馈或遗计，并决定是否明置第二张武将。马术、奇才和断粮可在选牌后、指定远处目标前明置。[小乔 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/wu/2013/0127/71.html) · [暗将规则](https://guozhan.sanguosha.com/game_rule/dark_rule.html) |
| 濒死求桃 | 暗周泰可先明置发动不屈。进入濒死时，回合内的暗贾诩可明置完杀。已使用的桃继续结算。[周泰 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/wu/2013/0127/72.html) · [贾诩 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/qun/2013/0127/85.html) |
| 曹丕与蔡文姬 | 先验明死者并检查胜负。继续游戏时，从当前回合角色起按座次处理行殇、断肠，再执行击杀奖惩。蔡文姬可点选凶手一个暗将位置，选择时仅显示该位置。[断肠 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/qun/2013/0127/86.html) · [死亡结算流程存档](https://gltjk.com/sanguosha/rules/flow/death.html) |

天香选择弃牌和转移目标时只向小乔本人显示，完成选择后才亮将。国战专属武将的可选触发、魏将的受伤后技能和摸牌技能也将明置绑定在接受的操作上。周泰已有同点「创」时，求桃可持续到最后一名响应者。重复点数全部消失可以存活，移走最后一张「创」时体力恢复到一。此前已有「创」且这次放弃不屈时，回复先补上这次没有翻「创」的体力损失。[小乔 FAQ](https://guozhan.sanguosha.com/a/kapaiyilan/wujiangpai/wu/2013/0127/71.html) · [旧风与国标周泰结算条目](https://gltjk.com/sanguosha/rules/card/hero/wu.html)

张郃在选择用于巧变的手牌时明置，放弃便正常进入该阶段。夏侯渊的神速一在指定杀的目标时明置，神速二可先私选装备，到指定目标时一并明置并支付，放弃则保留装备。自动化用例分别检查没有合法代价、主动放弃和完成发动后的手牌、明置状态与阶段流转。[国标魏将条目存档](https://gltjk.com/sanguosha/rules/card/hero/wei.html)

## 后续扩展的范围

本模式默认使用上述 60 将和 108 张牌。君临天下的后续内容有独立版次和牌池。

| 产品或版本 | 可查内容 |
| --- | --- |
| 君临天下·阵、势 | 繁体发行目录分别列出两盒的名称及出版商。游卡 OL 2.81 公告单列姜维、曹洪、张任、蒋钦及各自的阵法、主副将技能。公告的四人是当次线上更新名单。[阵](https://www.phantasia.tw/bg/home/2639) · [势](https://www.phantasia.tw/bg/home/2740) · [OL 2.81 武将和技能](https://www.sanguosha.com/news/20161010_8561_2809) |
| 势备篇 | 游卡 2014 年的预售公告确认有 52 张国战扩展牌，包括专属装备和锦囊。基础模式没有将这 52 张混入 108 张牌堆。[实体预售公告](https://www.sanguosha.com/news/20141021_1214_2016) |
| 2027 典藏版 | 游卡店铺商品资料标示 2 至 10 人、156 张武将、174 张游戏牌，收录不臣篇及多种后续扩展。这个盒装版本有不同的名单、更新后的武将文字和物料数量。商品总数无法代替逐张花色点数和牌文，当前基础规则的测试以 2012 国标与经典 OL 为准。[商品页](https://item.jd.com/10237564606254.html) · [商品配置表](https://img.alicdn.com/i2/2413290282/O1CN01yvC8dBG7t6K2vH2e_!!2413290282.jpg) · [扩展目录](https://img.alicdn.com/i1/2413290282/O1CN01CWfitMF4DfI2vH2e_!!2413290282.jpg) |
