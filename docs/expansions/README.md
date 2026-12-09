# 新扩展规则与验收索引

本目录记录墨阵采用的身份场武将、经典军争牌堆和经典国战的规则依据。条目中的测试场景描述预期行为。已经通过的游戏测试由项目测试命令单独报告。

[查看全部 198 张武将牌和 24 种装备的核对索引](skill-equipment-audit.md)。

| 规则底本 | 对照资料 | 查阅时注意 |
| --- | --- | --- |
| 移动版身份场 | [一将成名、界一将、首发界限突破及 SP](identity-generals.md) | 两届一将成名分别为 11 张、12 张，首发界包含 21 张，另外两张 SP 为曹昂、陈琳。界一将成名 2011 的七位按手杀分包图鉴选取，技能逐人核对移动版官网。 |
| 经典实体军争 | [52 张逐牌清单、八人身份配置及结算场景](military-deck.md) | 普通经典身份和军八都使用标准含 EX 的 108 张，加军争 52 张。纯标准身份保留 108 张。选将包与牌堆分开配置。 |
| 经典国战 | [四势力基础国战的版本和结算](classic-kingdoms.md) | 4–8 人，60 名基础武将和 108 张牌。首亮、半鱼与珠联璧合按 2019 年改标记前的即时奖励结算。 |

## 怎样把规则转成验收用例

1. 确定版本并记录可定位的来源。对有多个同名技能的角色，分别记录所属武将牌、玩法和发动条件。先确定动作发生在指定目标、造成伤害、体力流失还是死亡时，再选结算入口。
2. 给用例写明席位、牌区、具体牌面、阶段和行动顺序。分别检查谁支付、谁选择、哪些状态发生变化，以及取消后还能否发动。需要展示的牌同时检查公开事件，检查过的暗牌同时检查其他席位的输出。
3. 同一场景从引擎合法选项、真人牌桌和模型席位触发。遇到跨回合或多次询问的效果，在中间保存并重连，用同一决定编号重复提交一次，核对牌区和费用只变动一次。
4. 按模式和人数记录整局测试结果、随机种子、最后一个合法决定与实际终局原因。用固定场景覆盖低概率技能组合，用整局模拟检查卡死、重复实体牌和断点续局。

## 容易遗漏的可见性检查

| 场景 | 应观察到的结果 |
| --- | --- |
| 曹昂展示递出的牌 | 旁观者和各席位都能看见该牌。接牌者仍拥有是否立即使用装备的决定权。 |
| 陈琳扣置笔伐牌 | 公共牌桌可记录目标收到笔伐。目标在牌文规定的时点私看，旁观者的日志与公共聊天提示词不包含扣牌的牌面。 |
| 国战私看暗将 | 记录谁看过哪一张主将或副将；分别对本人、其他席位、公共发言和断线重连检查同一段事件。公开回放按事件发生时的知情范围播放。 |
| 身份或势力发生变化 | 对局统计使用事件发生时的关系判定友方伤害。结束时的公开资料和中途可见事件分别断言。 |

已有引擎按位置分配实体牌编号，选将与模型提示使用武将名称。新增版本时需要测试旧房恢复及同名技能归属。可从[开局和席位视图](../../game/engine.ts)、[模型决策上下文](../../server/model-context.ts)、[公共发言](../../server/public-chat.ts)以及[完整对局回归](../../tests/all-packs-playthrough.test.ts)沿调用路径核对。

## 复现本次扩展的回归

在仓库根目录执行 `npm test` 运行全部规则及服务端测试。只复核新玩法时，可以分别运行以下命令。

```sh
node --import tsx --test tests/classic-modes.test.ts game/kingdoms-cards.test.ts
node --import tsx --test game/military-deck.test.ts tests/elemental-impact.test.ts
node --import tsx --test game/expansions/identity-mobile.test.ts game/expansions/mobile-breakthrough.test.ts game/expansions/identity-playthrough.test.ts
node --import tsx --test game/expansions/limit-fame-warriors.test.ts game/expansions/limit-fame-support.test.ts
```

启动本地服务并安装 Python Playwright 与 Chromium 后，从另一个终端运行下面的浏览器测试。将地址换成本机实际端口。

```sh
python -X utf8 tests/browser/classic-modes.py http://127.0.0.1:8787
python -X utf8 tests/browser/elemental-chain.py http://127.0.0.1:8787
python -X utf8 tests/browser/expansion-room.py http://127.0.0.1:8787
python -X utf8 tests/browser/free-draft.py http://127.0.0.1:8787
```

第一项建立八人军争房和四人国战房，用独立浏览器会话核对暗选、明置与旁观视角。第二项在桌面和手机宽度检查火杀、雷杀的传导。第三项逐一打开七张界一将的图鉴和来源链接，再创建限定此包的房间并重连。第四项通过五名真人会话自由选将，由玩家筛选出界徐盛并正式落座开局。这些命令均无需模型 API Key。
