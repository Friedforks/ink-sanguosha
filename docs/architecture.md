# 牌桌架构

墨阵把一局游戏保存为一个可以暂停的规则引擎。浏览器展示当前玩家可见的快照并提交选择。自托管版由 [Go 平台](backend/README.md) 调度本机 TypeScript 规则桥，落盘到 SQLite。Cloudflare 版由 Worker 调用同一套规则，写入 D1。两者各自保存房间与战绩。修改武将时可以从 [规则与界面扩展指南](rules-and-ui.md) 入手。

## 模式、武将版本与持久化

房间用 `mode` 决定胜负、人数和牌堆，身份场的 `ruleset` 单独决定武将池。新建房请求省略 `mode` 时选择 160 张经典身份，并在房间快照写入 `identityDeck: "military"`。旧大厅曾以 `mode: "identity"` 表示 108 张身份牌。缺少新版标记的旧身份大厅按纯标准身份开局。已经开局的牌桌以保存的玩法和实体牌目录识别版本，继续原有的 `game.cards`、牌序和当前结算栈。角色的牌面、模型说明和行动选项都从当前玩法对应的名册取得。[建房与兼容逻辑](../server/room.ts) · [牌堆与玩法](../game/room-rules.ts) · [创建与投影](../game/engine.ts)

国战的每个席位独立保存主将、副将和两张牌的明置状态。`kingdomView` 对本人、其他席位和旁观者分别裁剪，暗将发动技能的询问保存在同一可恢复的结算栈中。公开发言始终从公开牌桌生成。改国战专属技能前，先确认是修改身份技能的同名版本，还是添加国战专属结算。[国战名册与牌文](../game/kingdoms-catalog.ts) · [暗将与明置](../game/kingdoms.ts) · [触发时机](../game/kingdoms-timing.ts) · [国战专属将](../game/kingdoms-generals.ts)

### 武将版本开关

[建房](../server/room.ts)分开保存玩法 `mode`、武将版本 `edition` 和武将包 `ruleset`。欢乐成双固定经典版。建房请求省略 `edition` 时，单挑也沿用经典版，其他玩法默认移动版。单挑要使用移动版专属将，需显式选择移动版。[新局](../game/engine.ts)为移动版写入 `poolRevision: 2`，缺少这个字段的旧局按原名册读取。回放时保留原来的版本、池修订和牌序。

经典全池中的夏侯氏另受 [`INK_CANDIDATE_FAME2015`](../game/expansions/fame-2015-candidate.ts) 控制。[Go 前端构建](../backend/build-ui.mjs)、规则进程和离线校验需保持一致。具体见[离线复现说明](backend/06-security-anticheat.md)。这些开关决定可选的将牌，与 AI 策略分开选择。

## 武将立绘与可见范围

同一画稿可以对应多张将牌。规则按 `heroId` 和版本识别技能，旧存档的 `portrait` 数字编号保持不变。前端按[立绘映射](../app/game-ui/public-portrait.ts)查找图片，不能用画稿名反查将牌版本。

1. `heroAsset(name)` 先取美术别名，再将每个字符的 Unicode 码点转成小写十六进制，用短横线连接。例如曹操对应 `public/assets/heroes/66f9-64cd.webp`。界徐盛与徐盛共用画稿，界孙权和 SP 孙尚香保留各自专用文件。只有指定的国战别名才共用普通版。
2. [构建清单](../lib/portrait-files.mjs)扫描 `public/assets/heroes/`。[Go 前端](../backend/build-ui.mjs)与 [Worker 前端](../vite.config.ts)将文件名写入 `__INK_PORTRAIT_FILES__`。新增文件后要重新构建，对应命令为 `npm run build:go-ui` 和 `npm run build`。浏览器按 `heroImage` 的结果加载静态 WebP，清单中缺图时生成[姓名和势力印章](../app/game-ui/portrait-seal.ts)。[Go 账号头像](../backend/go/platform_accounts_delivery.go)另行检查 UI 目录里的资源，修改别名时要同时核对[两端的映射](../backend/go/platform_portrait_test.go)。
3. [选将面板](../app/game-ui/draft-picker.tsx)只为可见候选展示画稿和技能。单挑的暗选格保持隐藏。[国战选将](../app/game-ui/kingdom-table.tsx)只展示本席候选。上桌后，主副将各自按 `kingdomView` 授权，已移除的将牌不再显示。
4. 公开头像与技能特写始终按明置状态选图。以吕范、蒋钦为例，两将都暗置时，特写只标席号。只明置副将时只画蒋钦。两将都明置时，优先展示拥有该技能的武将。即使本席知道暗将，公开特写也不能用组合名或编号补出暗将。[回放](../app/game-ui/replay-player.tsx)先检查文件是否标为完整。完整的全量导出允许查看该帧内的暗将信息，完整的公开导出要等到胜负已定的帧。

### 立绘验收

[本次新增的 358 个武将版本](expansions/mobile-rollout-24.md)包括身份 321 个、国战 34 个、单挑 3 个。正式服为其中 268 个版本补绘 256 幅静态立绘，其余 90 个版本沿用已有画稿。[全池清单](../tests/portrait-catalog.test.ts)按文件名去重后共 446 项，包含旧统率池。这个数字表示映射的文件名数量。公开仓库不附带新增的私有原画。

公开版默认按需绘制 SVG 姓名印，无需预先生成每位武将的 WebP。在游戏根目录运行以下测试，核对已有文件、缺图回退、别名映射和暗将可见性。默认测试允许缺图。完整素材版专用的严格检查会要求所有图片及相关原画清单，公开版无需开启。

```sh
node --import tsx --test tests/portrait-catalog.test.ts tests/portrait-art.test.ts tests/frontier-portraits.test.ts
```

公开版可直接使用程序绘制的姓名势力牌。项目代码和随附文档按 AGPL-3.0-only 提供。完整素材版的原画与制作素材由各自权利人保留权利，不随公开版分发。详见[发布范围与署名](../THIRD_PARTY_NOTICES.md)。

## 一次出牌如何经过系统

下面以 Cloudflare 版的「杀」为例。自托管版的 HTTP、WebSocket 与规则桥路径见 [Go 运行时](backend/02-runtime.md)。

1. 玩家点击手牌。[页面控制器](../app/page.tsx) 提交 `POST /api/table`，携带房号、`op: "act"`、当前 `decisionId` 和服务器给出的 `optionId`。如果当前决策要求指定目标，服务器返回下一次选择，点击合法座位后才开始结算。
2. [HTTP 入口](../app/api/table/route.ts) 检查请求来源、JSON 格式和会话 Cookie。从 Cookie 摘要得到成员标识，交给 [房间请求处理器](../server/table.ts)。[Worker 入口](../worker/index.ts) 将请求交给 vinext 的路由。
3. 请求处理器读取房间快照及版本号。`change` 从当前成员查找真人席位。`advance` 检查席位、决策编号和候选项。`act` 找到服务器保存的 `option.next`，将其任务加入栈，调用 `settle`。[房间动作](../server/room.ts) · [引擎](../game/engine.ts)
4. 牌生效时，规则创建此次用牌的 `playId` 并逐个处理目标。碰到需要打闪、改目标或发动技能的时点，引擎把下一步写入 `decision`，其余任务留在栈中。[卡牌逻辑](../game/cards.ts) · [响应与伤害](../game/reactions.ts) · [目标结算](../game/resolution.ts)
5. 服务端按读取到的版本号尝试写入。成功后，`project` 根据请求者生成房间视图。行动者收到这次 POST 的结果，其他可见牌桌通过轮询收到更新。当目标打出闪时，同一流程从另一个席位继续。[存储和调度](../server/table.ts) · [浏览器同步](../app/page.tsx)

请求者提交的是服务器列出的选择 ID。伤害值、扣哪张手牌、下一位响应者等事实来自服务端任务。新增控件时可以复用已有选择；新增一种提交格式时，需要在客户端、房间层和引擎同时定义输入范围及失效条件。

## 四种数据表示

| 表示 | 包含什么 | 修改时先查哪里 |
| --- | --- | --- |
| `Room` | 主机和成员、席位所有者、房间状态、模型凭据密文、当前调用租约、决策计时器、聊天任务以及 `game` | [房间类型与状态迁移](../server/room.ts) |
| `Game` | 角色、所有实体牌、各区、回合状态、待结算任务、当前决策、事件、全局记忆和胜者 | [引擎类型](../game/types.ts) |
| 返回给浏览器的视图 | 可见身份和手牌、各席公开区域、当前公开结算、经授权的决策、房间级聊天和倒计时 | [游戏视图](../game/engine.ts) · [房间视图](../server/room.ts) · [前端类型](../app/game-ui/types.ts) |
| 发给外部大模型的输入 | 决策用的本席牌桌、合法行动和完整可见时间线，或发言用的公共牌桌和公共聊天 | [出牌上下文](../server/model-context.ts) · [桌聊上下文](../server/public-chat.ts) |

`Room.phase` 在 `lobby`、`playing`、`ended`、`closed` 之间变化。`Game.phase` 则用于选将和游戏内阶段。模型额度不足时 `Room.paused` 会记录原因，发出请求的阶段和未完成决策仍留在快照里。房主关闭房间时 `game` 被清掉。正常结束时保留战报并清除未授权跨局使用的模型密钥。房主确认 `rematch` 后，`matchNumber` 加一，全桌回到准备区并保留座位。新局的决策编号从上局末尾继续，归档从新的 `historyBase` 开始。阶段请求检查局号，模型回包另校验租约，旧响应不能推进新局。[房间生命周期](../server/room.ts) · [终局统计](../game/match-report.ts)

## 可暂停的规则结算

游戏中的席号从 0 开始，界面给玩家显示时加 1。`Game.cards` 存每张实体牌的名称、花色、点数和编号；手牌、装备区、判定区、牌堆、弃牌堆和处理区保存实体牌编号。一种牌名可以对应多个编号。同一张实体牌作为其他牌使用时，支付、移动和公开原牌都需要它原来的编号。普通牌堆从数组尾部摸牌。[牌组定义](../game/catalog.ts) · [牌区与摸牌](../game/shared.ts)

每个 `Task` 至少有一个 `k` 区分任务。`push(g, a, b)` 反向入栈，实际先执行 `a`，再执行 `b`。处理器可以生成子任务、写入结果或用 `ask` 暂停。选项含 `id`、`label` 和后续任务数组 `next`。快照用 JSON 持久化，因此等待另一名玩家时所需的数据应当放进任务或状态字段。旧版房间可能缺少新字段，读取新字段时参照已有的默认值处理。[任务、选项、决策](../game/types.ts) · [辅助函数](../game/shared.ts) · [调度顺序](../game/engine.ts)

`settle` 在出现决策、胜负或栈清空时停止。一次自动结算超过 5000 个任务会报错，可检查某个触发器是否反复把同一个任务放回栈。无显式随机种子的实战使用安全随机数；测试可向 `createGame` 传固定种子，使洗牌与后续引擎随机操作可复现。[随机数实现](../game/shared.ts) · [引擎入口](../game/engine.ts)

## 存储、并发与重连

| 表 | 用途 |
| --- | --- |
| `rooms` | 以六位房号为主键。保存当前 `rev`、JSON 房间快照及过期时间。更新谓词同时检查房号、版本和有效期。 |
| `match_history` | 存放已归档的整局记忆，以房号和该分块首条记录位置为键。每满 96 条归档一个块，快照保存游标和剩余尾部。 |
| `chat_requests` | 以房号、成员和客户端请求 ID 去重。玩家发言重试时，用同一个 `clientId` 可避免重复发言。 |

表的定义见 [Drizzle schema](../db/schema.ts)，已提交的数据库变更见 [SQL 迁移](../drizzle/)。历史分块插入、聊天回执和房间更新共享版本检查。执行成功后才推进内存中的归档游标；读取时会校验分块连续性。[D1 适配器](../server/table.ts) · [历史分块](../server/history-store.ts)

同时读取同一版本的两个请求中，只有一个能够以该版本成功更新。另一个请求重新读取，过时的 `decisionId` 会被拒绝。因此第二个浏览器标签页不能让同一次弃牌生效两次。手牌、任务栈、租约和截止时间都从新快照恢复。客户端未提交的多选草稿仅属于当前界面；刷新后按服务器已提交的选择继续。[并发与权限测试](../tests/table.test.ts) · [批量支付回归](../game/multi-cards.test.ts)

房间成功写入后续期 24 小时。查询会忽略已过期房间，创建新房时清理过期记录。请求处理器在处理常规牌桌状态和行动时对照服务端时钟检查倒计时，超时会执行规则允许的默认选择。客户端使用服务器时间差绘制倒计时，超时的最终判断由服务端完成。[存储和超时检查](../server/table.ts) · [计时器配置](../server/room.ts)

## 模型如何进行行动和桌聊

### 墨阵 V16

| 入口 | 从哪里选座或分配 | 在哪里决策 |
| --- | --- | --- |
| 自定义房 | [准备房](../app/game-ui/table.tsx)的「一键补满墨阵 V16」先用 `seat` 把 `ink-v16` 放到第一个空位，再用 [`fillModels`](../server/fill-model-seats.ts)填剩余空位。已有席位保持不变。 | [房间调度](../server/table.ts)收到 `tick` 后，单一合法选项且无需多选时自动推进。其余 V16 决策调用 `inverseMove`。 |
| 平台补位 | [Go 匹配](../backend/go/platform_match.go)安排休闲补位。[匹配房初始化](../backend/match-lobby.ts)将机器人写成 `ink-v16` 模型席。排位不补机器人。 | 平台匹配房对补位席、旧 `matchbot` 席和托管席都调用 `inverseMove`。同一席在同一回合连续自动处理超过 30 步时采用规则默认项。 |
| 平台托管 | 匹配房真人连续两次超时会进入托管。过期的决定先执行默认项。[掉线托管与取回](../backend/go/platform_match_control.go)也会改变席位的 `trustee` 标记。 | 后续操作由同一托管分支处理，取回后交还真人。 |
| 单机演武 | [自由对局](../backend/browser/practice.tsx)默认「墨阵 V16 Inverse」。残局教学另有教学策略。 | [浏览器本机计算](../backend/browser/practice-inverse.ts)直接调用 `chooseInverse`。每局按席保存记忆，相同决策编号复用上次选择。 |

[V16 可用性](../lib/inverse-model.ts)检查七种玩法的合法人数，统率三军支持六人分席，双人统率不开放。联机时 `inverseMove` 读取本席 `inverseState[seat]`，调用 [`chooseInverse`](../server/inverse/index.ts)，把返回的状态、计数和 [`advance`](../server/room.ts) 的执行结果按同一房间修订号提交。新局重置席位记忆。计数表示本地决策，不产生外部模型请求。全知观战也不会让 V16 收到整桌暗牌。

正式服与本次公开版使用首轮增量权重 `ink-v16-frontier-20261224.1`，SHA-256 以 `aebaecdb` 开头。第二轮尚未上线。联机牌桌和演武共同调用 [`chooseInverse`](../server/inverse/index.ts)，它加载 `server/inverse/mobile-weights.json`，检查七种玩法的策略是否完整，再把增量适配器交给 `chooseInverseWith`。做基准测试时显式调用 `chooseInverseWith(game, saved)`，即可保留同一份原 V16 策略而关闭增量评分。

八人军争全池随机选将使用专用分支，其他组合由[各玩法策略](../server/inverse/modes.ts)处理。[适配器](../server/inverse/v16-adapter.ts)只收到当前席可见的信息和合法菜单。先算出原选择，再按实际玩法为[可见选将](../server/inverse/mobile-features.ts)、出牌、选目标和其他选择分别[增量评分](../server/inverse/mobile-policy.ts)。新选项必须合法且分差超过阈值。暗选、已经选牌或指定目标、弃牌、重铸、濒死救援、响应和明置等受保护的选择沿用原策略。

欢乐成双继续使用经典版。启用夏侯氏时，经典全池的对照配置有 139 将。[演武自由对局](../game/practice/setup.ts)的欢乐成双使用经典标准将池，联机候选还取决于[房间选择的武将包](../game/competition.ts)。训练中的跨玩法迁移不会把移动版新将加入该模式。

#### 增量对照结果

以下是首轮 V16 发布前的合成对照结果。此前的[武将发布记录](expansions/mobile-rollout-24.md)使用当时的策略。训练分片和独立验收目录不随游戏仓库发布，运行已集成的策略无需训练环境。

训练侧采样使用 **128,256** 个不同的合成对局种子，按整局划分拟合与留出数据。同一种子重采不重复计数。独立对照用相同起手牌、身份和座次，仅替换指定席位或公开队伍的策略。胜、和、负分别计 1、0.5、0 分，先在同一种子内求差，再对七种玩法等权平均。

| 对照范围 | 配对组数 | 原 V16 得分 | 增量 V16 得分 | 平均得分差及 95% 区间 |
| --- | ---: | ---: | ---: | --- |
| 从选将到终局 | 28,672 | 0.4131 | 0.5272 | +11.41 个百分点，区间 +10.82 至 +12.00 |
| 固定选将，仅比较实战决策 | 14,336 | 0.4108 | 0.4249 | +1.41 个百分点，区间 +0.83 至 +1.99 |

两项对照均通过预设门槛。结果只适用于这套冻结对手与抽样方式，不能推算真人胜率或断言每个武将都有提升。单挑的选目标样本仅有一组可比较分支，继续采用原目标策略。国战主副将分别记录上阵，但共用同一席记忆。统计操作数时按席位去重。

### 可选 ONNX 推理

公开版包含六份演武对战网络。联机用的七份服务端 ONNX 网络需另行提供。联机房手选「本地 ONNX（旧版推理服务）」时，`localrl` 通过[服务端适配](../server/local-rl.ts)调用管理员配置的[本机端点](../backend/local-model.ts)，默认 `http://127.0.0.1:8788/decide`。同一个推理服务按玩法和人数选择七套策略之一。演武手选「已训练 ONNX 模型」时，浏览器按玩法加载六套资源之一，用 [Worker](../backend/browser/practice-worker.ts) 和 [WASM 运行时](../backend/browser/practice-runtime.ts)在玩家设备上计算。

| 玩法 | [服务端 `checkpoints/`](../deploy/stage.py) | [演武 `backend/browser/practice-assets/`](../backend/browser/practice-inference.ts) |
| --- | --- | --- |
| 经典身份 | 五人用 `ink_policy.onnx`，六至八人用 `ink_policy_military8.onnx` | `identity.onnx` |
| 纯标准身份 | 五人用 `ink_policy_standard.onnx`，六至八人用 `ink_policy_military8.onnx` | 与经典身份共用 `identity.onnx` |
| 八人军争 | `ink_policy_military8.onnx` | `military8.onnx` |
| 经典国战 | `ink_policy_kingdoms.onnx` | `kingdoms.onnx` |
| 单挑擂台 | `ink_policy_duel1v1.onnx` | `duel1v1.onnx` |
| 欢乐成双 | `ink_policy_team2v2.onnx` | `team2v2.onnx` |
| 统率三军 | `ink_policy_team3v3.onnx` | `team3v3.onnx` |

[演武印次词表](../game/practice/print-vocab.ts)按版本和名册修订选择编码，移动版修订 2 可区分新增印次，隐藏信息使用空编号。[复盘评分器](../backend/browser/review-inference.ts)继续加载原来的 `review-v2.onnx`，摘要未变，单独核验。打包时参照[部署前复核](backend/README.md#部署前复核)。

以下是首轮配套 ONNX 模型的独立测试记录。服务端与演武端共用 **30,503** 个不同对局种子的轨迹，包括拟合、校准、留出和对照。当前网络在常规引擎对照中分别完成 976 场和 912 场。解读结果时要区分候选、主动选将和实战表现。

- 两端都为 358 个印次记录了合法选将候选和本人实战决策。生成样本的冻结策略主动挑过其中 357 个。国战马谡出现在 78 次候选中，未被主动选中，2,108 次实战选择来自定向上阵。上阵不会自动证明每个技能都发动过。
- 军八专项的选将一致率衡量与参考答案的相似程度，受菜单顺序影响。浏览器演武只开放随机发将。离线测试强制启用自由选将后，演武 ONNX 在 384 次移动版选择中没有选到新将，未通过这项额外检查。服务端对应检查为 102/384。
- 在另一项军八专项换边对照中，服务端与演武端的得分差区间都包含零，尚不能断言胜率提高。

### 外部大模型

轮到外部大模型时，可见网页根据 `modelPending` 发送 `tick`。服务端先将租约、决策 ID 与调用次数写入房间，再请求模型。模型响应回来后重新加载房间，只有租约仍匹配且对局仍在进行，才能应用该结果。新请求争用同一租约会读到已有任务。回包格式不合法时可纠正一次，再按规则采用默认动作。暂停、超时、撤销凭据以及达到额度上限各有相应的房间分支。[回合调度](../server/table.ts) · [模型传输](../server/models.ts) · [平台配置](../lib/model-config.ts)

V16、平台补位机器人和本地 ONNX 不参与桌聊。外部大模型的桌聊有独立的任务队列和 `chatTick`，允许玩家在非行动回合提问。发言任务将公共桌聊与公开牌局构造成一份独立的模型请求，对局决策返回值只用于推进牌局。出牌和发言使用同一席位的调用额度。项目按房间、席位、提供者绑定密钥密文，添加或复制模型时要重新按目标席位加密。[聊天队列](../server/chat-queue.ts) · [公共发言输入](../server/public-chat.ts) · [复制模型座位](../server/fill-model-seats.ts)

## 隐私检查点

- 混合局中，真人获得自己手牌和自己可用的选项。其他人通常只看到手牌数量、公开区域及已亮明的身份。特殊技能一时获知的暗牌和观星牌序，要通过本席决策或私有记忆送达。终局会公开身份，游戏视图也会揭示手牌。[游戏视图](../game/engine.ts) · [房间视图](../server/room.ts)
- 纯模型局可按席位或全桌观战。外部大模型出牌使用全知记忆还需房间设置 `agentVision="omniscient"`。即便在全知观战视角，观星等私有选择不对观众下发。公共聊天输入始终基于普通观众视图。[出牌上下文](../server/model-context.ts) · [公开聊天输入测试](../tests/public-chat-input.test.ts)
- 是否持有桃或无懈可击，也可能被响应席、倒计时、模型调用次数或目标动画间接透露。`project` 会按可见性隐去这些字段。为公开视图增加字段时，用持牌人与旁观者分别跑同一场景，并断言旁观视图中私有信息确实缺失。[房间隔离测试](../tests/table.test.ts)
- 浏览器的动画和战报只消费公开事件。座位记忆使用数字席号，公开记忆使用 `-1`。技能让本人看到了几张牌，可调用 `rememberLook`；规则要求大家同时看牌，才可调用 `reveal`。[整局记忆](../game/match-memory.ts) · [公开亮牌](../game/reveals.ts)

## 从症状找到第一处断点

| 看到的现象 | 优先检查 |
| --- | --- |
| 点牌后立即收到「选择已过期」 | 对比发送时的 `decisionId`、当前操作席和服务端截止时间。排查多个标签页是否已代为提交。 |
| 客户端有动画，刷新后看不到应有的结算 | 检查规则是否写入 `resolutionStack` 和公开事件。瞬时的组件状态不能支撑重连。 |
| 人机看得到其他席私密信息 | 先查房间类型、`agentVision` 及送往模型的具体输入，再查公开日志是否写入了私有牌面。 |
| 修改技能后客户端有按钮但点了报错 | 用 `getDecision` 检查真实选项 ID，再看 `humanDecision` 送给界面的动作和牌区。 |
| 长局模型上下文断档 | 依次核对 `memory.archived`、历史表的 `start`、尾部 `rows` 和按席位过滤的时间线。 |

调试时使用测试牌局、假密钥和模拟模型返回。浏览器面板可以观察 `POST /api/table`，共享问题报告前先删去 Cookie、模型密钥和未公开的手牌。[模拟房间与模型测试](../tests/table.test.ts)
