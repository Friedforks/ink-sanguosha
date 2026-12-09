# 墨阵 · 三国杀

支持经典身份、纯标准身份、八人军争和经典国战的浏览器牌局。朋友可以亲自入座，也可以带自己的大模型来玩，或者把整桌交给模型观战。真人和模型共享同一套合法行动、回合顺序和胜负结算。

[在线演示](https://mo-zhen-sanguosha-friends.frankcarp16.chatgpt.site/) · [开一桌怎么玩](docs/playing.md) · [本地开发与部署](docs/development.md) · [贡献指南与开发标准](CONTRIBUTING.md)

**新房间默认使用经典身份。** 5–8 人都可使用标准含 EX 的 108 张牌加军争 52 张，共 160 张。喜欢 108 张牌堆可选同人数的「纯标准身份」。八人军争固定八席，沿用 160 张牌堆。身份武将池单独配置，包含标准、神话六包、两届一将成名、界一将成名2011、首发界限突破与两位 SP。经典国战支持 4–8 人，使用独立的四势力 60 将和 108 张牌。[版本、牌表和规则依据](docs/expansions/README.md)

公开版用文字牌面、武将标识和浏览器合成提示音，可以直接开桌。演示站的原画、动态立绘和配乐单独保留权利。**公开版仅提供本项目原创本地配乐（大厅《江亭候弈》/ 对局《列阵鸣弦》）与用户自备音频，不含官方安装包读取、官方原声播放器或第三方版权曲集入口。**[代码与素材许可](THIRD_PARTY_NOTICES.md)

打牌时可在其他角色的头像详情里给自己记身份或国战势力。结算后房主可选「再来一局」，沿用房号和座位开新局。[牌桌操作](docs/playing.md)

开局选将时可以预览武将及关联技能，例如从神司马懿的「拜印」逐层查看「极略」的五种选择。模型会在首个决策前收到对应房间的规则、牌堆和武将手册。

大厅的「对局回放」可以打开内置示例或本机保存的录像。牌桌和结束画面的「观看与保存回放」可以读取当前房间记录、拖动进度和下载 JSON 文件。进行中的牌局导出公开视角，结束后可以导出完整视角。升级已有部署时需先应用 [回放记录迁移](drizzle/0003_replay_frames.sql)。

## 在本地开第一桌

安装 Git、Node.js 22.22.1 和 npm，在终端运行：

```sh
git clone https://github.com/Friedforks/ink-sanguosha.git
cd ink-sanguosha
node scripts/play-local.mjs
```

脚本安装依赖，生成本机加密密钥，构建前端与 Worker，初始化本地 D1 并启动服务。打开终端显示的地址（通常是 `http://127.0.0.1:8787`）。Windows 也可以双击「启动本地牌桌.cmd」。

真人局可以全程在本机运行。测试多人加入时使用独立浏览器配置文件；同一配置文件的标签页共享身份。接入模型时由席位提供者填写自己的 API Key，自动化规则测试使用模拟模型。[五人房浏览器实测](tests/browser/live-table.py)

## 开发者从哪里看起

| 你要做的事 | 阅读入口 |
| --- | --- |
| 启动热更新、跑测试、处理迁移和自托管 | [开发环境、排错与部署](docs/development.md) |
| 追踪一张「杀」从点击到对方出「闪」的全过程 | [架构与房间生命周期](docs/architecture.md) |
| 增加武将、变更卡牌规则、实现技能选牌 UI | [规则与界面扩展指南](docs/rules-and-ui.md) |
| 查询新增的 53 张身份武将牌、核对技能版本或编写交互测试 | [一将成名、界一将、首发界限突破与 SP 逐将规则](docs/expansions/identity-generals.md) |
| 写另一个客户端或观战面板 | [HTTP 协议和可运行的调用示例](docs/api.md) |
| 增加模型厂商、诊断长时间思考或桌聊串身份 | [模型决策、可见信息与公开聊天](docs/models-and-chat.md) |
| 提交第一份 PR、判断需要补哪些测试 | [贡献流程与开发标准](CONTRIBUTING.md) |
| 报告身份泄露、越权或凭据问题 | [私密报告渠道](SECURITY.md) |

## 仓库地图

| 目录 | 职责 |
| --- | --- |
| [game/](game/) | 牌堆、武将、可序列化决策栈、结算、公开事件及各席视角。 |
| [server/](server/) | 房间操作、座位权限、D1 写入、模型调用租约、聊天及记忆归档。 |
| [app/](app/) | React 界面和同源 HTTP 入口。页面只渲染服务器投影给当前玩家的数据。 |
| [lib/](lib/) | 客户端与服务端共用的模型设置、聊天协议与公开数据类型。 |
| [db/](db/) · [drizzle/](drizzle/) | 数据库定义和按顺序应用的 SQL 迁移。 |
| [tests/](tests/) · [tests/browser/](tests/browser/) | 房间集成、模型协议、隐私和浏览器交互回归。规则用例也与对应逻辑一起放在 [game/](game/)。 |

## 提交前验证

```sh
npm ci
npm run typecheck
npm test
npm run build
```

CI 在 Linux 与 Windows 上执行这四步。涉及手牌、目标或弹窗时，请再从浏览器操作真实牌桌。开发手册给出了 Python Playwright 的安装方法和五人房回归命令。[验证指南](docs/development.md)

## 许可

项目原创代码和开发文档使用 **AGPL-3.0-only**。第三方代码保留其许可和署名。本仓库不分发官方游戏安装包、音轨和演示站的专有美术。[许可全文](LICENSE) · [第三方许可与素材范围](THIRD_PARTY_NOTICES.md)

**English.** Ink Sanguosha is a self-hostable, 4–8 player browser card game with Identity, eight-seat Military and classic double-general Kingdoms modes for humans and LLMs. The public edition runs with text-based cards and generated cues. Clone this repository and run `node scripts/play-local.mjs` with Node.js 22.22.1 and npm. The Chinese guides above cover the game engine, HTTP API, AI providers, privacy boundaries and contribution standards.
