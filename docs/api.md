# 牌桌 HTTP 协议

客户端通过同源的 `POST /api/table` 创建房间、读取状态和提交操作。若要写自定义观战页，从 `state` 开始。若要接入独立模型服务，参阅[模型与桌聊](models-and-chat.md)。HTTP 入口负责 Cookie、正文校验与错误封装，房间服务负责授权、并发写入和视角裁剪。[HTTP 入口](../app/api/table/route.ts) · [房间服务](../server/table.ts) · [房间操作和投影](../server/room.ts)

## 在本地走一遍

打开已启动的本地游戏，在该页面的浏览器开发者工具控制台运行以下 JavaScript。示例创建并关闭一间全新的房间，展示入座、发言和读回消息。使用同源 Cookie 即可，无须模型密钥。

```js
{
  async function table(op, fields = {}) {
    const response = await fetch('/api/table', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op, ...fields }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(response.status + ' ' + result.error)
    return result
  }

  const { room } = await table('create', { size: 5, name: '练习房主' })
  const code = room.code
  try {
    await table('seat', { code, kind: 'human', index: 0 })
    await table('chat', { code, text: '准备就绪', clientId: crypto.randomUUID() })
    const { room: state } = await table('state', { code })
    console.log(state.seats[0].mine, state.chat.at(-1).text) // true, 准备就绪
  } finally {
    await table('close', { code })
  }
}
```

五人联机示例使用五份相互独立的 Cookie。共享一个浏览器配置的标签页代表同一位成员。仓库中的浏览器回归分别创建独立上下文，再让观众读取第六份视图。[五人联机示例](../tests/browser/live-table.py) · [五人批量弃牌示例](../tests/browser/live-multi-discard.py)

## 请求与响应约定

- 请求体是 JSON 对象。`op` 必填，创建以外的操作带 `code`。房号由服务端生成，共六位。协议中的 `index`、`seat`、`to`、`targetSeat` 均从 **0** 开始，聊天文本中的 `@2号` 指 `seat: 1`。
- 必须发送 `Content-Type: application/json`。HTTP 入口按读取后字符串的 `length` 限制为 10,000 个 UTF-16 代码单元。接受同源请求，浏览器设置 `credentials: 'same-origin'`。访问其他部署时使用各自的会话。
- 首次 `create` 或 `join` 会写入 30 天有效的 `HttpOnly`、`SameSite=Lax` Cookie `ink_player`，HTTPS 下加 `Secure`。昵称与房号用于显示和邀请，服务器根据 Cookie 决定房主、席位与模型所有权。命令行或测试客户端必须保存并复用 Cookie。
- 成功通常返回 `{"room": ...}`，内容是**调用者自己的最新投影**。`models` 单独返回 `{"models": [...]}`。失败返回非 2xx 和 `{"error":"可读说明"}`。响应带 `Cache-Control: private, no-store`。不要跨会话缓存投影。

## 操作一览

下表列出除 `op`、`code` 以外的参数。标为可选的参数可省略。`viewAs` 可附在获取房间投影的请求上。

| 操作 | 主要参数 | 权限和行为 |
| --- | --- | --- |
| `create` | `size`，可选 `name`、`mode`、`ruleset`、`draftMode`、`agentVision` | 创建各玩法支持人数的房间，申请人是房主，所有席位初始为空。每次调用都会尝试新建房间。 |
| `join` | 可选 `name` | 凭房号加入并获得当前视图。重进可沿用昵称。可在已开局房间观战。最多 100 名已登记成员。 |
| `state` | 可选 `visible`、`viewAs` | 房间成员读取状态。可触发已到期的真人默认行动。可见的纯模型房间轮询更新观众心跳。 |
| `seat` | `index`、`kind`，模型字段见下文 | 准备阶段可入空席或改动自己的席位。`kind` 为 `human`、`model` 或 `empty`。一人最多一个真人席，可持有多个模型席。 |
| `fillModels` | `index` | 准备阶段，以调用者已连接的模型席为样板，填入所有空席，保留其他已占席位。复制后的调用计数从 0 开始。 |
| `revoke` | `index` | 模型提供者撤销自己的凭据。准备阶段清空席位，进行中的牌局暂停并指明需要重新连接的席位。 |
| `models` | `provider`、`key` | 已加入且房间未关闭的成员查询内置厂商的模型目录。返回 `id`、`name`、`efforts`，不占用席位调用额度。 |
| `start` | 无 | 房主在全部席位就绪后开始选将。 |
| `replay` | `code`，可选 `matchNumber`、`after`、`until`、`scope` | 房间成员分段读取指定局号的记录，返回 `{meta, frames, until, next}`。首段使用 `after: -1`，后续请求沿用首次返回的 `until` 和 `meta.scope`，以 `next` 为新的 `after`，直至 `next` 为 `null`。 |
| `rematch` | `matchNumber` | 房主在结算后用该局局号返回原房准备区，保留成员、席位与玩法。重发刚处理过的续局请求不会增加局号。 |
| `act` | `decisionId`、`optionId`，部分操作另带 `cardIds` 或 `layout` | 只有当前决策对应的真人席可以提交。`decisionId` 必须等于当前选择编号。 |
| `tick` | 可选 `visible`、`viewAs` | 房间成员驱动一个待处理的模型行动。只有轮到模型、未暂停且可见时，才可能申请新的模型调用。用返回的 `modelPending` 判断是否需要继续驱动。 |
| `chat` | `text`，建议附 `clientId` | 成员可在准备、对局及结算时发言。服务器填写作者、席位和提及信息。准备或对局中可触发模型回复。 |
| `chatTick` | 可选 `visible` | 房间成员驱动一份独立的桌聊任务。`visible: false` 时返回现有投影。检查 `chatReplies` 和 `chatReplyPending` 跟踪进度。 |
| `emote` | `to`、`kind`、`clientId`、`sentAt` | 开局后及结算时，已入座真人可给其他已入座玩家发送表情。`kind` 可用 `egg`、`bomb`、`flower`、`tea`。 |
| `resume` | 无 | 进行中纯模型房因无人观看暂停时，任一房间成员可恢复。`blockedSeat` 有值时仅该席提供者可处理，凭据与剩余额度必须可用。 |
| `leave` | 无 | 在准备阶段同时释放本人全部席位并移除成员身份。房主离开时移交首位剩余成员，空房关闭。进行中或已结算时调用会保留席位，适合随后重连。 |
| `close` | 无 | 房主关闭房间、清空牌局与模型凭据。成功响应的 `phase` 为 `closed`，后续访问已关闭房间会收到错误。 |

### 建房与模型入座

建房请求的 `mode` 值决定人数和牌堆，`ruleset` 单独选择武将包。若客户端需要固定的 108 张身份牌，请显式传入 `{"op":"create","size":5,"mode":"standard"}`。

| `mode` | 人数 | 开局牌堆 |
| --- | --- | --- |
| `identity`（省略时默认） | 5–8 | 标准＋EX＋军争，160 张 |
| `standard` | 5–8 | 标准＋EX，108 张 |
| `military8` | 8 | 标准＋EX＋军争，160 张 |
| `kingdoms` | 4–8 | 国战专属，108 张 |

重连时以响应的 `mode` 为准。原先保存的 108 张身份房返回 `standard`；已开局的房间继续使用保存的牌序、手牌和待答操作。国战强制使用私有随机双将和席位视角。在本人选将投影中，`kingdomCandidates` 包含四名候选，`kgHero:` 合法行动给出当前可选的主将或副将。`players[].kingdom.head/deputy` 分别返回已知姓名或 `null`，每张牌独立保存 `headShown/deputyShown`。

`ruleset` 默认 `standard`，可指定 `wind`、`fire`、`forest`、`mountain`、`shadow`、`thunder` 中的单包以加入对应武将，`expansion` 同时启用六包。`fame2011`、`fame2012`、`breakthrough`、`sp` 和 `fame2011Jie` 各加入对应单包。`fame2011Jie` 的抽选范围是标准 25 将加手杀界一将 2011 七将，共 32 张身份将牌，`all` 启用所有已开放身份武将。`draftMode` 为 `random` 或 `free`，默认为 `random`。新客户端发送 `free` 与 `all` 开放完整身份将池。旧客户端省略 `all` 时保留原有六包自由池。`agentVision` 默认 `seat`，`omniscient` 只在纯模型对局中开放给行动模型。`roleCounts` 按房间人数公开各身份总数。[武将包](../game/catalog.ts) · [身份构成](../game/room-rules.ts)

模型入座除 `index`、`kind: "model"` 外，需要 `provider` 和 `key`。可传 `name`、`model`、`effort`、`limit`。预设厂商有默认模型。`provider: "custom"` 还需要指定 `model` 和公网 HTTPS `endpoint`。模型席可显式传 `keepForRematch: true` 授权在同房间续用密钥，默认仅当前局有效。准备区中的 `seats[].needsKey` 表示原提供者需要补回密钥。续局沿用原席位的额度与用量。额度 `limit` 是每席整数 1 至 10,000，默认 160。因为凭据或额度而暂停时，提供者可在 `blockedSeat` 再次调用 `seat` 并设置 `kind: "model"`。调用上限须高于此前用量，已有用量会保留，成功即恢复对局。[模型参数与密钥管理](models-and-chat.md)

### 单步、选目标与多牌提交

先读 `room.decision`。真人通过 `seat` 和 `seats[].mine` 识别当前权限。`decision.prompt` 用来展示提示，`options[].id` 用来提交。提交后使用响应中的新选择。部分牌先决定出牌、再由下一次决策指定目标，重复使用旧编号会收到 409。

```js
// 在上方 table() 与 code 所在的作用域中运行。d 来自本次 state。
const { room: state } = await table('state', { code })
const d = state.decision
if (d && state.seats[d.seat].mine && state.seats[d.seat].kind === 'human') {
  console.table(d.options.map(({ id, label }) => ({ id, label })))
  // 用户在界面点选时调用。option 是刚显示的 options 中的成员。
  const choose = (option) =>
    table('act', { code, matchNumber: state.matchNumber, decisionId: d.id, optionId: option.id })
}
```

| 场景 | 提交形式 | 校验与结果 |
| --- | --- | --- |
| 普通牌、选将、技能、指定目标、响应或放弃 | `optionId: option.id` | 从当前合法选项读取 ID。`label` 和座位昵称只用于显示。 |
| `d.multiCards` 存在 | `optionId: "cards-batch"`，`cardIds` 为整数数组或该数组的 JSON 字符串 | 按 `cards[].id`、`min/max`、`suitRule` 及 `equalGroups` 选择，ID 不重复。所选牌一次提交。中途应触发的其他技能仍可暂停结算。暗牌候选的负编号指匿名抽取位。 |
| `d.skillUI.mode === "stargaze"` | `optionId: "stargaze-layout"`，`layout: JSON.stringify({top, bottom})` | `top`、`bottom` 都是有序的整数 ID 数组，合起来必须恰好覆盖本次提供的牌且每张只出现一次。 |

固定张数的 UI 点满时一次提交，可变张数的 UI 等玩家明确交付。旧房间可能已通过旧客户端支付部分费用，按当前 `min`、`max` 与 `cancelId` 渲染。某些已付过费用的决策允许空数组完成已有选择。不要自行推测支付数量。[多牌协议](../game/multi-cards.ts) · [技能 UI 投影](../game/skill-ui.ts) · [规则回归](../game/multi-cards.test.ts)

## 状态、计时与并发

游戏快照的 `events[]` 与 `reveals[]` 各自保留流内 `seq`。新记录还携带共同递增的 `publicOrder`，用于还原两种公开记录之间的发生顺序。旧记录缺少此字段时，沿用对应流的顺序和亮牌分组。甘露事件的 `targets` 是参与交换的两席，`swapCounts` 按同一顺序给出两席各自移出的装备数。破军扣牌事件的 `amount` 表示扣牌张数。

- 每局 `phase` 依次取 `lobby`、`playing`、`ended`，房主可关房或以 `rematch` 返回 `lobby`。投影的 `matchNumber` 从 1 开始。已入房的客户端应在写入、`tick` 和 `chatTick` 请求中附上最新局号。第一局兼容省略局号的旧客户端；续局后过期的普通操作返回 409。`state` 和 `join` 可直接读取当前局。准备区和对局内聊天均可用。`host`、`me`、`seats[].mine` 都相对于当前会话。`game.phase` 描述选将、出牌等规则阶段，与房间生命周期分开。
- `game.players[].handCount` 是公开数量。`hand`、`role` 等字段的出现取决于视角或规则揭晓。混合桌的观众只能看到公共信息。纯模型桌可传 `viewAs: 0` 等整数切换座位，或 `viewAs: "all"`。观战投影可能隐藏选目标、观星等决策。可见模型手牌或选择不授予替模型行动的权限。
- `serverNow` 和 `decisionDeadline` 均为 Unix 毫秒，后者可为 `null`。计算剩余时间可用 `Math.max(0, deadline - serverNow)` 再用本地单调时钟倒计时。秘密响应期间，其他座位可能同时看到 `decision: null`、`pendingSeat: null`、`decisionDeadline: null` 和 `modelPending: true`，照常轮询即可。
- 参考网页约每 1.3 秒读取一次状态，同一页只保留一个进行中的读请求。模型前进用 `tick`，模型聊天用 `chatTick`。长请求期间可继续读牌桌。切房、切换视角或操作完成后读新状态，以免旧响应覆盖当前画面。
- `rooms.rev` 控制并发写入。两个窗口提交同一决策时最多一个成功。网络中断后先读 `state`，只在同一决策仍有效时重试。房间快照在成功保存时续期 24 小时。普通读取本身不一定触发保存。纯模型房持续超过 22 秒未收到观众心跳时，会在下一次相关请求中暂停。[存储和模型调度](../server/table.ts) · [客户端轮询](../app/page.tsx) · [客户端响应类型](../app/game-ui/types.ts)

## 发言与表情的重试规则

聊天文本先做 Unicode NFC 规范化和空白整理，限 160 个 Unicode 码点。聊天列表展示最近 100 条以内的公开消息。`clientId` 建议使用每条新消息一个 UUID，重发同一条沿用原 ID。允许字符 `A-Z a-z 0-9 - _ : .`，长度 1 至 96。D1 按房间、成员和消息 ID 保存回执。相同 ID 的再次发送返回当前房间，同 ID 修改文本也不会产生第二条消息。每位成员的新消息至少间隔一秒。正文内使用 `@2号` 或 `@昵称`，由服务器解析。模型同名时建议写座号。[聊天协议](../server/chat.ts) · [去重回执迁移](../drizzle/0002_room_chat_receipts.sql)

表情使用独立的 `clientId` 规则，允许字母、数字、下划线及连字符，长度 8 至 80，同一发送者保留最近 16 个 ID。`sentAt` 使用估算的服务器毫秒时间，服务器接受过去 25 秒及未来 5 秒内的时间戳。单人至少间隔 3 秒，整桌 3 秒内至多接受 6 个新表情。读取 `room.emotes` 并按 `seq` 播放新动画，近期事件显示约 6.5 秒。[表情校验](../server/emotes.ts)

## 错误处理

| HTTP | 常见原因 | 客户端处理 |
| --- | --- | --- |
| 400 / 413 / 415 | 字段值或 JSON 格式错误、体积太大、Content-Type 不正确 | 查请求体和当前决策约束。目录查询时凭据被上游拒绝也可返回 400。 |
| 403 | 缺 Cookie、非成员、无权操作该席、来源不符 | 核对是否同源，用原浏览器会话加入房间。 |
| 404 / 410 | 房号无效或记录已过期、房间已关闭 | 退回大厅，重新加入有效房间。六位格式不合法返回 400。 |
| 409 | 决策过期、已超时、席位锁定、房间繁忙 | 拉取 `state` 再显示当前可选项。 |
| 429 | 发言或表情过快、模型回复队列已满、目录上游限流 | 等待后重试。重发同一条社交操作时保留 ID。 |
| 500 / 502 / 503 | 内部错误、模型目录故障、数据库或加密配置缺失等 | 查 Worker 绑定与异常类别，保留房间号、时间和操作类型用于定位。 |

模型上游在行动中返回限流、权限或上下文错误时，`tick` 通常仍返回 200 和 `room.paused`、`blockedSeat`。桌聊的上游错误通过 `chatReplies[].state === "failed"` 及 `reason` 呈现。[房间与并发测试](../tests/table.test.ts) · [桌聊回归](../tests/chat.test.ts)
