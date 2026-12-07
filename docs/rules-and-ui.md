# 扩展规则、武将和牌桌界面

一将成名、界一将成名 2011、首发界限突破、SP、军争和经典国战（四势力基础版）的版本依据及验收场景见[新扩展规则索引](expansions/README.md)。

同名技能的不同印刷版本由“武将名＋所属包”区分。例如界徐盛独立归在 `fame2011Jie`，普通徐盛仍归 `fame2011`。增加身份扩展包时，保留既有画像编号，给新包使用新的索引段；角色来源编号与画像编号分别维护。单包通过 `heroesForRuleset` 追加到标准 25 将，自由选将与图鉴再按武将实际包名筛选。[界一将名册](../game/expansions/limit-fame-2011.roster.ts) · [独立编目与边界测试](../game/expansions/identity-mobile.test.ts)

改规则之前，先确定采用哪一版武将文本、在哪个阶段触发、谁付费、谁选目标、谁能知道所选的牌，以及结算能否被别的技能打断。仓库对风、火、林、山、阴、雷采用的版本和资料来源记在项目说明和部分名册的文件头。[规则来源](../README.md) · [风包名册示例](../game/expansions/wind.roster.ts)

## 神赵云的版本

神赵云沿用「山」包归属。新身份局使用移动版图鉴中的技能，更新前已经开局的房间沿用原山包技能。牌桌头像、自由选将的预览、卡牌图鉴中龙魂的转化说明和模型读取的技能均跟随本局版本。规则引擎在开局时保存专属字段 `godZhaoyunVersion: "mobile"`，恢复时保留缺失字段的旧档版本，也保留已经等待响应的选项。[移动版身份场图鉴](https://www.sanguosha.cn/pc/hero-detail-145.html) · [原版技能在 OL 2.83 上线时的文字](https://www.sanguosha.com/news/20161207_6342_3611)

| 版本 | 绝境 | 龙魂 |
| --- | --- | --- |
| 新身份局、移动版 | 手牌上限加二。进入濒死时摸一张，获救脱离濒死时再摸一张。从负体力回复到零仍在求桃，连续询问和断线重连沿用同一次濒死。 | 使用一或两张同花色牌。双红加强回复或火属性伤害。双黑生效时，若当前回合角色有可弃的牌，由你弃置其一张牌。 |
| 旧存档、原山包 | 手牌上限加二。摸牌阶段按已失去的体力额外摸牌。 | 同花色牌张数等于当前体力，最低为一张。 |

两版龙魂都按花色转化。红桃作桃，方块作火杀，梅花作闪，黑桃作无懈可击。[新版技能与旧档恢复测试](../tests/god-zhaoyun-edition.test.ts) · [原山包上线前的官方武将列传](https://www.sanguosha.com/news/20150120_2807_5217)

## 根据改动找到入口

| 要改什么 | 数据和规则入口 | 可以参照的测试 |
| --- | --- | --- |
| 显示名称、势力、体力、技能描述、所属包 | [武将编目与牌表](../game/catalog.ts)、[扩展包名册](../game/expansions/) | [标准武将测试](../game/hero-suite.test.ts)、[全扩展对局](../tests/all-packs-playthrough.test.ts) |
| 出牌阶段可发动的技能 | [出牌阶段汇总选项](../game/phases.ts)、[标准武将](../game/generals.ts)、各包中的选项生成器和任务处理器 | [技能交互测试](../tests/skill-controls.test.ts)、[扩展技能交互](../tests/expansion-skill-controls.test.ts) |
| 摸牌、回合开始或结束时可发动的技能 | [各阶段入口](../game/phases.ts)、[扩展包处理器注册顺序](../game/engine.ts) | [风包行为](../game/wind.test.ts)、[山包与阴包](../game/expansions/mountain-shadow.test.ts) |
| 响应、伤害、濒死、救援和胜负 | [响应引擎](../game/reactions.ts)、[卡牌及装备结算](../game/cards.ts) | [卡牌效果](../game/card-effects.test.ts)、[目标顺序](../game/targeting.test.ts) |
| 实体牌、技能转化牌、装备距离 | [实体牌表](../game/catalog.ts)、[衍生牌说明](../game/derived-card-rules.ts)、[卡牌选项和结算](../game/cards.ts)、[军争衍生效果](../game/military.ts) | [牌表与基本行为](../game/cards.test.ts)、[卡牌效果](../game/card-effects.test.ts) |
| 多牌支付、双区交换、拖动排牌 | [批选条件](../game/multi-cards.ts)、[技能决策视图](../game/skill-ui.ts)、[引擎提交](../game/engine.ts) | [规则级批选测试](../game/multi-cards.test.ts)、[浏览器多选](../tests/browser/multi-cards.py) |

玩法决定牌堆。经典身份和军八均用标准含 EX 的 108 张加军争 52 张，纯标准身份用 108 张，国战从独立的 108 张牌表发牌。身份武将包单独控制选将范围。实体牌在牌表中的位置会成为运行时编号。如果新增一张物理牌或改动现有牌组，应核对牌表测试、素材、图鉴和旧存档中的编号。技能临时产生的「火攻」「铁索连环」等可以使用已有的转化与衍生牌逻辑。[编目](../game/catalog.ts) · [衍生牌说明](../game/derived-card-rules.ts)

## 孙权如何从手牌和装备区发动「制衡」

假设孙权有一张杀、一张闪，身上装备了八卦阵。他点「制衡」，选择杀和八卦阵，点击「弃置 2 张」。服务器将两张实体牌移入弃牌堆，给孙权摸两张牌，并记录本回合已用制衡。他保留原来的闪。

1. 名册声明孙权拥有「制衡」。`generalOptions` 使用 `skill(g, seat, name)`、出牌次数和牌区生成 `skill:制衡`。判断当前技能时调用 `skill` 可涵盖角色的技能失效和本局获得的技能。[编目](../game/catalog.ts) · [主动技能入口](../game/generals.ts) · [技能可用性](../game/shared.ts)
2. 执行该选项进入 `genBuild`。这个任务把已选的牌编号放进 `ids`，准备出可选手牌、可选装备及取消选项。界面依据 `humanDecision` 取得 `skillUI` 和 `multiCards`，因此各客户端可以使用相同候选及数量范围。[候选生成](../game/generals.ts) · [控件元数据](../game/skill-ui.ts)
3. 玩家仍在改选时，本地只维护草稿。发送 `cards-batch` 时携带决策 ID 和实体牌编号列表。引擎验证归属席位、当前决策、数量、重复编号以及适用的牌区和花色，在状态副本上应用整组选择。若需要先响应其他技能，剩余结算会随状态保存。固定两张的技能可在点满时提交；制衡张数可变，由玩家结束选择。[前端批选](../app/game-ui/multi-card-picker.tsx) · [批选规则](../game/multi-cards.ts) · [提交](../game/engine.ts)
4. `genBuild` 到达发动时点才标记本回合已发动、发出技能事件和执行弃摸。取消准备阶段应保留牌和技能次数。已有旧房可能逐张选过部分牌，接续这份选择时要保留已付的费用。[技能结算](../game/generals.ts) · [旧房回归](../game/multi-cards.test.ts)

下面是可以运行的最小示例。安装项目依赖后，在项目根目录执行 `node --import tsx --input-type=module`，粘贴代码并结束标准输入；也可将它保存成根目录下的 `.mjs` 文件，用 `node --import tsx 文件名.mjs` 运行。没有报错即表示断言成立。

```js
import assert from 'node:assert/strict'
import { give, pick, run, table } from './game/card-test-support.ts'
import { applyCardBatch } from './game/engine.ts'

const game = table()
game.players[0].hero = '孙权'
const slash = give(game, 0, '杀')
const dodge = give(game, 0, '闪')
const armor = give(game, 0, '八卦阵', 'equip')
run(game, { k: 'play', seat: 0 })
pick(game, 'skill:制衡')

const decision = game.decision
assert.ok(decision)
assert.equal(applyCardBatch(game, 0, decision.id, [slash, slash]), null)
const next = applyCardBatch(game, 0, decision.id, [slash, armor])
assert.ok(next)
assert.ok(next.players[0].hand.includes(dodge))
assert.equal(next.players[0].hand.length, 3)
assert.deepEqual(next.players[0].equip, [])
assert.deepEqual(next.discard, [slash, armor])
assert.equal(next.turn['制衡'], true)
```

如果要加入一个与制衡类似的技能，可先写对应成功、取消、重复发动和非法支付的用例，再增加名册、合法选项和结算分支。涉及多个候选区域时，把该技能的任务接入 `cardBatch`，并验证逐张选择和批量选择产生相同的牌区、后续决策与触发效果。[测试辅助函数](../game/card-test-support.ts) · [标准技能用例](../game/hero-suite.test.ts)

## 「南蛮入侵」的指向与响应

`cardCommit` 按座次确定受影响的人，并用 `openPlay` 建立公开的目标列表。外层用牌有 `playId`；每个目标有 `targetKey`、原目标与当前目标。引擎把目标开始、锦囊反制、效果以及结果依次排入任务栈。具有「祸首」或「巨象」的目标按其规则处理。对普通目标，`cardEffect` 询问能否打出杀，响应成功记为 `answered`，否则转入伤害流程。当祸首改变伤害来源时，伤害统计应采用实际来源。[用牌与响应](../game/cards.ts) · [伤害结算](../game/reactions.ts)

改一个群体牌特效时，先检查这些公开数据。

| 场景 | 该消费的数据 |
| --- | --- |
| 整张牌发动、轮到某席 | `openPlay` 与 `startTarget` 记录谁打出、当时包含哪些目标以及轮到哪一个。 |
| 有人打出响应牌或反制牌 | 使用实际公开的响应事件。仅收到私密响应询问时，旁观者尚不知道谁有对应牌。 |
| 目标被改写、该目标结算完毕 | 按 `playId` 与 `targetKey` 对应目标，处理 `redirect` 或 `result`。目标席改变后该次结算仍用原有目标键。 |
| 当前客户端错过若干事件 | 根据最新公开结算快照重建。初次进入、标签页重新可见或事件序列有缺口时，从当前桌面继续。 |

`useTableEffects` 按公开事件的序号推进动画，`advanceHistory` 按当时发生的那一条事件更新目标。动画队列可能落后于最新的轮询结果，因此一条旧动画的箭头应跟随它对应的历史目标。[公开结算对象](../game/resolution.ts) · [桌面与动画](../app/game-ui/round-table.tsx) · [目标历史](../app/game-ui/target-history.ts) · [回放断言](../tests/target-replay.test.ts)

## 接入牌桌界面

出牌、亮牌和音效共用已公开的结算顺序。新的 `PublicEvent` 和 `PublicReveal` 使用可选的 `publicOrder` 合并播放，各流原有的 `seq` 继续用于去重和亮牌分组。新增演出从公开事件读取来源、目标与结果，飞牌按所属牌区的实际位置定位。涉及暗牌时只使用已公开的张数或牌背，牌面仍由规则引擎决定何时公开。实现专属技能演出后，请用真实引擎生成的事件同时测试发动者和旁观者。

持续效果由 `game/seat-status.ts` 从当前牌局投影为各席的 `statuses`。增加技能时，请在身份或国战状态模块里读取结算实际使用的标志，为受影响的席位填写稳定的标记 ID、短名称、效果和期限。有明确来源时填写零起算的 `sourceSeat`。私有牌面按查看权限处理，笔伐等临时私看由当事人的决策窗口展示。回归用例从技能发动开始，检查目标席、旁观席以及效果解除后的快照。

- **手牌、目标与技能按钮。** 桌面组件读取 `decision.options` 和当前玩家的 `skillUI` 来标出可用操作。将技能归入 `skillClasses`，并在要暂停的 `ask` 中携带 `skillContext`，可让技能面板展示技能名称、已选牌和已选目标。动作或费用含私人信息时，只把必要信息放进行动席的决策。[技能视图](../game/skill-ui.ts) · [技能控件](../app/game-ui/skill-controls.tsx) · [手牌组件](../app/game-ui/player-cards.tsx)
- **公开亮牌。** 规则确定牌面已经公开后，用 `reveal` 或 `revealUse` 产生独立步骤。判定、改判与结果使用同一个分组，五谷丰登的展示与领取也用分组关联。亮牌区按序号排队和停留，用户能暂停和回看。私下观星用 `rememberLook` 和专属排列控件。[亮牌记录](../game/reveals.ts) · [展示队列](../app/game-ui/reveal-tray.tsx) · [观星校验](../game/skill-ui.ts)
- **状态与桌面区域。** 状态在服务端区分公开标记和本席可见信息。已装备或判定区的牌通过投影视图进入弹窗；转化成延时锦囊的牌可能同时有实际名称和 `printedName`。检查窄屏换行、长内容滚动和关闭后焦点是否仍回到原来的牌。[状态投影](../game/seat-status.ts) · [装备与判定区](../app/game-ui/seat-zones.tsx) · [弹窗浏览器测试](../tests/browser/zone-dialog.py)
- **武将标识与卡面。** 开源版默认使用文字卡牌和武将标识。规则和行动都要能通过名称、花色、点数和目标提示辨认。接入自有美术时，在视觉组件处理展示和回退，验证静态模式、键盘操作和弱动效偏好。[武将标识](../app/game-ui/visuals.tsx) · [卡面组件](../app/game-ui/card-art.tsx)

## 如何验证一次规则改动

从项目根目录运行相关用例，再运行整套测试。下列测试使用本地规则数据，无需模型密钥。

```sh
node --import tsx --test game/hero-suite.test.ts game/multi-cards.test.ts
node --import tsx --test game/card-effects.test.ts game/targeting.test.ts tests/target-replay.test.ts
npm test
```

浏览器测试需要一个已经启动的本地站点和 Python Playwright。将下面的端口替换为本机服务实际显示的端口。固定局面覆盖批选、多人结算、铁索传导、公共亮牌和不同屏宽的牌桌布局。最后一个脚本用五个独立真人会话和一个手机旁观会话走公开 HTTP 入口，完成后会关闭测试房。

```sh
python tests/browser/multi-cards.py http://127.0.0.1:5181
python tests/browser/targeting.py http://127.0.0.1:5181
python tests/browser/elemental-chain.py http://127.0.0.1:5181
python tests/browser/reveal-tray.py http://127.0.0.1:5181
python tests/browser/battle-layout.py http://127.0.0.1:5181
python tests/browser/live-multi-discard.py http://127.0.0.1:5181
```

编写新用例时，把断言放在玩家能观察到的结果上。一项改变弃牌的技能，可以同时检查哪些牌离开了哪个区、下一次正在询问谁、重新进入后是否还能继续，以及旁观端在确认前能看到什么。固定牌局有利于稳定复现规则，真实房间能覆盖 Cookie、并发存储、轮询和另一席的显示。[引擎批选用例](../game/multi-cards.test.ts) · [真人房回归](../tests/browser/live-multi-discard.py)
