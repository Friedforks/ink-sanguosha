# 03 · 自托管接入协议

## 建房、会话与命令

浏览器同源请求 `POST /api/table`，Content-Type 为 `application/json`。成功建房或加入会建立名为 `ink_player` 的 HttpOnly Cookie，后续命令和 WebSocket 握手沿用它。Go 从该 Cookie 计算成员 ID，浏览器的房号、昵称和座位号仅描述请求。普通房间操作成功返回 `{"room": ...}`，模型列表和回放沿用原接口各自的响应结构。失败使用 HTTP 状态和 `{"error":"…"}`。独立探活入口为 `GET /api/health`。

```json
{"op":"join","code":"ABCD23","name":"江上客"}
```

| 操作组 | op | 约束 |
| --- | --- | --- |
| 房间生命周期 | create、join、state、start、resume、rematch、close、leave | matchNumber 区分同一房号的不同局；开局、再来一局、关闭有房主检查 |
| 座位与模型 | seat、fillModels、revoke、models | 自定义模型凭据只交给有权的服务端；响应不回传原始 Key |
| 出牌与技能 | act | 带 decisionId、optionId。多选继续使用 cards-batch；观星使用 stargaze-layout。重连后应以当前可见决策为准 |
| 房间活动 | chat、emote、tick、chatTick | 聊天发送可带 clientId 去重；已有 HTTP 客户端继续支持轮询和驱动 |
| 阵亡申请 | requestWatch、answerWatch、leaveWatch | 包含 matchNumber、requestId。申请带 target，答复带 approve、decline 或 revoke；答复和退出使用服务端返回的请求编号 |
| 回放 | replay | 按请求者权限、局号与录像格式读取，保持导出与导入兼容 |

客户端可参考仓库现有处理函数传参。服务器会拒绝无权席位、过期的局次或决策。收到 409 时先取得房间当前投影，按当下合法选项重新操作；不应无条件重放会改变棋局的请求。

## 订阅一间房

完成 HTTP 建房或加入后，连接同源 `/api/table/ws?code=ABCD23`。可附 `viewAs=all` 或十进制座号 `0` 到 `7`。服务器按实际房型、成员和座位重新裁决。客户端通过该连接接收服务端更新；动作仍通过 `POST /api/table` 发送。自托管命令响应带 `X-Ink-Transport: websocket`，原云站可继续使用 HTTP。

第一帧是完整授权投影，下面只节选两个房间字段说明格式。

```json
{"type":"snapshot","seq":0,"room":{"code":"ABCD23","notice":""}}
```

同一连接后续帧对前一份房间投影施加补丁。

```json
{"type":"delta","base":0,"seq":1,"patch":[
  {"op":"set","path":["notice"],"value":"等待响应"},
  {"op":"set","path":["game","players","1","hp"],"value":2}
]}
```

- `path` 为字符串片段数组。对象用字段名，数组用十进制下标。长度变化时可替换整个数组。客户端通过路径片段访问 JSON 数据。
- `set` 写入完整 JSON 值，包括 `null`。`remove` 移除字段。客户端逐项按序应用整帧，再一次性展示结果。
- 只有 `base` 等于当前帧序号且序列连续才应用补丁。连接中断、错误帧或更换成员/视角时丢弃该流基线，重连等待完整快照。
- `seq` 只在这条连接内有意义，与房间数据库版本、公开动作编号及回放时间线无关。录像进度条使用局内帧或事件编号。仅 serverNow 变化时不发送增量；有可见变化时可同时下发新的时钟采样。
- WS 订阅失败时可以用原有 HTTP 状态查询恢复界面。用户决策始终需要服务端确认。

服务端可以发送 `{"type":"error","status":403,"error":"…"}` 后关闭连接，例如订阅期间成员资格失效。握手前校验失败直接返回 HTTP 状态。WebSocket 控制帧承担存活探测，客户端无需定期发送应用层命令。

## 内部调用边界

Go → TS 仅在回环地址用共享 Bearer 令牌调用 `/command` 和 `/view`。前者带服务器解析的 uid 和 data，后者带 uid、code、viewAs，仅获取授权视图。规则桥通过 `/internal/db` 访问 Go 持有的 SQLite；Go 根据提交后的房间变更唤醒订阅。这些路由应由同机进程调用，外部反向代理只开放玩家入口。内部令牌和模型平台的加密主密钥承担不同职责。

## Go 平台 HTTP 接口

同源浏览器携带 Cookie。写入端发送 `Content-Type: application/json`。登录设备使用 HttpOnly access、refresh Cookie，播放器和社交接口按当前身份授权。业务拒绝会返回非 2xx 与 `error` 字段。

| 用途 | 接口与请求 |
| --- | --- |
| 邮箱账号 | `POST /api/auth/register/code` 传 email；`POST /api/auth/register` 传 email、code、handle、password。另有 login、refresh、logout、reset、email、devices、delete。需要验证码的小部件可读取 `GET /api/auth/config` |
| 资料和设置 | `GET/PATCH /api/profile`，`GET/PUT /api/settings`。资料响应为 `{profile: ...}` |
| 房间列表和门禁 | `GET /api/lobby/rooms?mode=identity`；房主 `PUT /api/lobby/rooms/{code}` 传 listed、access 与可选 password。加入仍调用 `POST /api/table` 的 join 操作 |
| 匹配 | `POST /api/match/queue {"queue":"casual:identity5"}`；`GET /api/match/state`；ready 状态提交 `POST /api/match/ready {"id":"…","accept":true}`；playing 状态进入 room 指定的牌桌。取消未组桌票据使用 cancel，进行中离场使用 withdraw |
| 好友及私聊 | `GET/POST /api/social`；request、accept、note、invite、block、message 等操作；读取双方往来用 `GET /api/social/messages/{user}`。发送消息携带 clientID |
| 战绩与回放 | `GET /api/career`；本人参赛回放 `GET /api/career/replay/{id}`；同路径 POST 的 action 支持 favorite、unfavorite、share、unshare。分享令牌经 `GET /api/shared/{token}` 下载 |
| 私有规则日志 | `GET /api/table/journal/{code}/{match}` 下载当前已完赛的局。`GET /api/career/journal/{id}` 按历史战绩 ID 下载。两个入口都要求原参赛者或参赛模型所有者身份。[格式和校验方法](06-security-anticheat.md#已完成牌局的规则重演) |
| 观战 | `GET /api/watch/{code}` 返回已过延迟窗口的公共帧；有效窗口内参与者不能通过此入口查看 |
| 自办赛事 | `GET/POST /api/tournaments`；列表返回 events；详情 `GET /api/tournaments/{id}` 返回 event、standings、boards。报名、签到、开赛通过同路径下的 register、checkin、open-checkin、start 等 POST 操作 |
| 举报与运营 | `POST /api/reports` 包含 code、match、rev、seat、category、detail；`GET /api/sanctions`，`POST /api/appeals`，`GET /api/notices`。受限后台 `/api/admin/review` 要求后台域名、管理员、网络与 TOTP 同时匹配 |

HTTP 的房间 rev、局次 match 和连接 seq 各有用途。举报和回放以房间、局次与已保存的帧 rev 精确定位。客户端在重连后重新取当前状态。

### 运营及附加入口

管理员使用配置的专用 Host 打开 `/?admin=1`，先在同源平台登录管理员账号，再输入 TOTP。通过 `GET /api/admin/status` 读取队列与审核计数，POST 的 action 支持 mail、maintenance、rename、signout、filter。附加敏感词按空白分隔，与启动词表合并为 Aho–Corasick 自动机。举报发生时保存经过信息可见性处理的当时公共帧，管理员使用 `GET /api/admin/reports/{id}/evidence` 复核。维护开关暂停建房与排队，保留正在进行的牌局。

`GET /api/watch` 返回可观看的比赛。观众读取 `GET /api/watch/{code}`、用 POST 写观众席消息。只有已过时间窗的公共帧可以共享缓存，选手无法读取观众席。从观战开始到该场比赛结束，双方不能相互发送站内私聊。排位、赛事延迟 90 秒，休闲、新手延迟 30 秒。终局保留短暂播放窗口，让延迟观众能看到最终结果。

`/?platform=1&desk=community` 进入军团、队伍与成长；`/?practice=1` 支持匿名练习，记入周榜须登录；`/?review={id}` 从已结束的参赛牌谱读取可选采样；`/?balance=1` 提供武将统计。
