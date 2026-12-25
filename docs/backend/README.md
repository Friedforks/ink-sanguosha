# 墨阵 · Go 后端设计

本目录是墨阵自托管平台的开发和运行手册。账号、准入、票据、计分、归档、审核、持久化与房间调度的入口在 `backend/go/`。牌效、武将与每席可见信息沿用 `game/`、`server/`，通过本机 Node.js 规则桥调用。自托管实例与原 Cloudflare 站分别保存房间。

| 我想了解 | 阅读 |
| --- | --- |
| 谁接受请求、谁裁决游戏、为什么保留规则桥 | [00 架构与取舍](00-overview.md) |
| 好友房、模型席、社交、观战和排位的产品范围 | [01 功能规格](01-features.md) |
| 从一次出牌到所有人看到结果，以及模型卡住时谁推进 | [02 运行时](02-runtime.md) |
| 客户端接入、断线重连、补丁和请求示例 | [03 通信协议](03-protocol.md) |
| SQLite 房间、账号、赛事与归档，及跨机存储设计 | [04 存储](04-data-model.md) |
| 凑桌、身份先验、段位、赛季 | [05 匹配与段位](05-matchmaking-rating.md) |
| 隐藏信息、模型密钥、回放与账号安全 | [06 权限与安全](06-security-anticheat.md) |
| 如何解读本机 A/B，怎样验容量、切流和恢复 | [07 性能与运维](07-capacity-ops.md) |
| 每阶段上线条件和迁移顺序 | [08 交付路线](08-roadmap.md) |
| 1v1 换将、2v2 协作、3v3 主帅调度 | [09 竞技玩法](09-competitive-modes.md) |

## 启动自托管版

### 部署前复核

公开树已包含正式服首轮[墨阵 V16 增量策略](../architecture.md#墨阵-v16)、演武的六份 ONNX 对战网络和原复盘评分器。第二轮策略尚未上线。普通好友房、平台补位、托管与演武默认使用 V16，无需下载训练数据、额外的 RL 仓库或服务端 ONNX 模型。缺图武将会自动显示[姓名和势力印章](../architecture.md#立绘验收)。

安装 Node.js 22.13+ 和 Go 1.26+ 后，在游戏仓库根目录运行以下命令。

```sh
npm ci --include=optional
npm run start:go
```

首轮权重的运行编号为 `ink-v16-frontier-20261224.1`。可直接在游戏仓库中核对[默认策略文件](../../server/inverse/mobile-weights.json)的 SHA-256。正式服原文件使用 CRLF 结尾，摘要以 `aebaecdb` 开头。Git 检出为 LF 结尾时摘要以 `5a51db84` 开头，两者只差末尾换行。

```powershell
$expected = 'aebaecdb79f02c801d98142847bd4024eeaf1997e58defc9458984517514760f', '5a51db84e876bc39bcaaea0eb33c3d5a723fd69bb92cfba03161e962922c6dac'
$file = 'server/inverse/mobile-weights.json'
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file -ErrorAction Stop).Hash -notin $expected) {
    throw 'V16 文件与首轮发布记录不一致'
}
```

### 运行 Docker Compose

只运行游戏和内置 V16 时，可以在仓库根目录用 `docker compose up -d --build --wait` 启动默认服务。游戏镜像中包含浏览器演武资源。要让玩家另选「本地 ONNX（旧版推理服务）」，还需要独立的推理容器和与其匹配的七份服务端网络。公开游戏仓库不附带这套推理包。

准备好有权使用的兼容推理包后，按[打包程序](../../deploy/stage.py)列出的目录结构准备运行代码、模型和词表。以下命令中的两个路径要换成实际位置，输出目录应当尚不存在。

```sh
python3 deploy/stage.py /path/to/new-staging-dir --ai /path/to/compatible-inference-bundle
```

带有 V16 增量权重的源码不会自动回退到旧模型目录。若缺少配套推理包，打包器会停止。新版统率三军的运行代码、`vocab_team3v3.json` 与 `vocab_maps_team3v3.json` 必须配套。打包前后分别核对提供方给出的文件摘要和[各模式路由](../architecture.md#可选-onnx-推理)。启用独立推理后，在部署环境内核对其 `/health` 中的七个 `actors`，另开测试房验证手选 ONNX 与一键补满 V16。

在 Linux 服务器上使用已核验的部署目录。数据库、账号密钥和 SMTP 配置留在原环境。

在部署目录运行 `docker compose --profile ai --profile tunnel up -d --build --wait`
启动完整游戏、ONNX 推理和临时 HTTPS 入口。用 `docker compose logs tunnel`
查看临时网址。若直接使用服务器公网 IP，可在环境变量 `INK_PUBLIC_IP` 中设置该地址，
并用 `docker compose -f compose.yaml -f compose.https.yaml --profile ai up -d --build --wait`
启动带自动续期证书的反向代理。证书验证要求公网能访问 80 和 443 端口。
域名的 DNS 记录指向同一服务器后，可设置
`INK_HTTPS_ALIASES=', https://你的域名'`，让同一反向代理签发域名证书。

数据库和游戏密钥写入 `game-data` 卷。更新容器时保留该卷。
新部署从空数据库开始，使用邮件验证码前需另外配置 SMTP。

本地直接启动时访问 `http://127.0.0.1:3180`。需要 Node.js 22.13+ 和 Go 1.26+；启动器首次构建 UI，Go 同时提供页面与牌桌 API。备份、局域网监听及纯 API 模式见[性能与运维](07-capacity-ops.md)。

## 交付边界

| 阶段 | 玩家可体验的变化 | 技术边界 |
| --- | --- | --- |
| 现有云站 | 通过邀请码加入真人、模型或混合好友房，使用现有观战与回放 | Cloudflare 自有部署与数据库 |
| S0 自托管 | 相同牌桌及技能规则，操作仍可通过原有 HTTP 客户端提交，支持房间 WebSocket 推送 | 单 Go 服务、私有 TS 规则桥、本地 SQLite。按连接重新投影，重连先拿全量 |
| 账号与竞技平台 | 注册、登录、密码与好友房、匹配、准备确认、段位、单挑、2v2、3v3 | Go HTTP 服务和 SQLite 持久票据；比赛由同一规则桥裁决 |
| 生涯与运营 | 终局回放、分享、延迟观战、自办赛事、举报、审核和申诉 | Go 服务保留终局事实与审核记录；容量目标和跨机条件见 07、08 |

产品目标沿用公益竞技、开放武将、外观成长。玩家自带模型凭据用于自定义房。公开排位只安排真人对手，断线托管和休闲补位采用平台策略。10,000 个同时连接是容量验收模型，实际测量条件见第 07 篇。

### 从浏览器试用

打开 `/?platform=1` 可查找牌桌、登录、匹配或报名赛事；打开 `/?practice=1` 可进入练习。首次配置邮箱需指定 SMTP 服务和发信地址。开发机可设置 `INK_MAIL_DIR` 为仅自己可读的独立目录，在该目录查收验证码。验证码始终通过投递渠道取得。已有的游客席位可在同一浏览器注册时绑定账号。

### 验证代码

在项目根目录运行 `npm test`、`npm run test:go`、`npm run build:go-ui`。直接运行 Go 测试可进入 `backend/go` 执行 `go test ./...`。浏览器验收命令见 [交付路线](08-roadmap.md)。启动器检查源码及素材版本，自动重建过期界面。也可在相同的 `INK_DATA_DIR` 下运行 `npm run build:go-ui`。显式指定 `INK_UI_DIR` 时，由部署方维护预构建资源。
