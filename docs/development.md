# 本地开发与部署

从干净克隆启动一桌五人局，日常修改可以直接热更新。运行真人局只需 Node.js、npm 和浏览器。D1 在本地由 Wrangler 模拟。接入真人对局也可以全程使用自己的浏览器会话和本地数据库，无需注册云端账户。

## 第一次打开牌桌

在有写入权限的目录克隆仓库，进入包含 `package.json` 的根目录。在 Windows、macOS 或 Linux 终端运行以下命令。Node 的最低版本见 [package.json](../package.json)，Windows 的完整启动流程已用 Node 22.22.1、npm 10.9.4 验证。

```sh
node --version
npm --version
node scripts/play-local.mjs
```

Windows 也可以双击根目录的「启动本地牌桌.cmd」。PowerShell 如果禁止执行 `npm.ps1`，下文所有 `npm`、`npx` 命令均可分别写作 `npm.cmd`、`npx.cmd`。

[启动脚本](../scripts/play-local.mjs)依次安装锁文件指定的依赖、在缺少 `.dev.vars` 时生成本机随机密钥、构建站点、按文件名顺序应用本地数据库迁移，然后启动服务。首次安装需要网络和开发依赖，包括适用于本机架构的可选原生模块。看到 `Ready on http://127.0.0.1:8787` 后打开该地址，端口以终端实际打印为准。用 `Ctrl+C` 停止服务。

在首页创建五人房。每个独立浏览器配置文件代表一位玩家，向已有房间加入其余四人并入座，房主即可开局。同一浏览器配置文件中的多个标签页共享身份。也可以只开一个浏览器，用下方真实房间测试自动创建五个玩家会话和一个旁观会话。

**公开版表现形式。** 源码默认用牌名、花色、点数和武将名呈现牌桌。首次启动时背景音乐为空，动作提示音由浏览器即时生成。要试听自备的配乐，打开「声音」中的「本地配乐」，分别为大厅和对局选文件。开发者可以直接验证出牌、目标、模型和聊天交互。使用自行设计的立绘或配乐时，请记录所加入媒体的作者和可用授权。

## 日常开发

首次运行已创建数据库。停止上述服务后，在同一目录执行：

```sh
npm run dev
```

打开终端输出的开发地址，默认端口为 5173。热更新适合调试 React 界面、规则和 Worker HTTP 入口。以下命令演示选择本机地址和另一个端口：

```sh
npm run dev -- --hostname 127.0.0.1 --port 5179
```

验证经过构建的实际 Worker 和静态文件时，在开发服务器停止后执行：

```sh
npm run build
npm start -- --port 8787
```

`npm start` 在回环地址启动本地 Wrangler，读取 `dist/server/wrangler.json`，静态资源位于 `dist/client`。同一个克隆内的热更新、构建预览和首次启动共用 `.wrangler/state`。访问不同端口调试时使用相同主机名，`localhost` 与 `127.0.0.1` 的浏览器身份各自独立。需要测试全新身份时，新建浏览器配置文件或使用 Playwright 的独立 context 即可。

依赖更新后执行 `npm ci --include=dev --include=optional` 重新安装，再执行测试。使用 `npm ci` 会按锁文件重建当前目录的 `node_modules`。项目的 [执行配置](../scripts/execution-profile.mjs)对干净检出默认使用 `portable`；本地开发可直接使用上面的 npm 命令。

## 配置与持久化

| 项目 | 用途及维护方式 |
| --- | --- |
| `NEXT_PUBLIC_SOURCE_URL` | 可选的构建时变量。左侧导航「本版本源码」使用此链接。部署修改版时应设为部署方仓库中的实际提交或可下载归档；链接对访客可见。 |
| `DB` | Worker 的 D1 绑定名。房间、模型调用状态、历史记录和聊天请求收据由这个数据库保存。 |
| `ROOM_KEY_ENCRYPTION` | 以 Base64 编码的 32 字节 AES 密钥，用于保存席位的模型凭据。本地由启动脚本写入 `.dev.vars`。同一环境内重启和升级时沿用原密钥。 |
| `.wrangler/state` | 本机 D1 数据。需要保留本地房间以检查重连时，连同 `.dev.vars` 单独备份。 |
| 浏览器 Cookie `ink_player` | 同一玩家重新进入房间的身份凭据。客户端请求发送到同一站点；调试日志只记录操作名、公开座次等必要字段。 |
| 模型服务 API Key | 自备模型的玩家在席位设置中输入。自动化规则与协议测试使用模拟响应。 |

上述本机状态文件已由 [Git 排除规则](../.gitignore)覆盖。`.dev.vars` 和浏览器 Cookie 应保存在个人环境中。更换服务器加密密钥会导致已有席位的密文无法用新密钥解开，需要由提供者重新接入模型。

### 数据库改动

1. 对照 [Drizzle 表定义](../db/schema.ts)修改字段、索引或约束。当前业务数据涉及 `rooms`、`match_history` 和 `chat_requests`。
2. 执行 `npm run db:generate`，审查 [drizzle](../drizzle) 中新增的 SQL、快照和迁移日志，连同表定义一起提交。已发布的迁移应保留原文件，后续变更写成新的迁移。
3. 从同一目录再次执行 `node scripts/play-local.mjs`。本地启动脚本使用各迁移自己的 `ink_migration_…` 标志表识别已执行的文件。只运行 `npm run dev` 或 `npm start` 会沿用现有表结构。
4. 同时验证空库与升级路径。空库可在另一个干净克隆中创建；升级验证可对已有本地数据库的独立副本应用迁移。已有房间的序列化状态在 `rooms.payload` 中，修改游戏类型时也要考虑读取旧记录的行为。

## 测试和诊断

测量动画性能时，先启动生产构建的本地服务，然后在仓库根目录运行 `python tests/browser/motion-performance.py http://127.0.0.1:8787`，端口按本地服务替换。脚本使用同一浏览器测试八人局火焰连环，对 1440×900 桌面使用正常 CPU，对 390×844 手机视口使用四倍 CPU 降速。输出大厅脚本 gzip 字节数、动画帧间隔 P95 和同时播放的立绘数。比较两个版本时使用同一台设备与浏览器，并等待后台构建结束。

下表是 2026-12-07 完整素材版仍使用动态立绘时的性能记录。现版武将卡面使用静态原画。测试在同一台设备上对比升级前后的冷启动和链式结算，八席中三席横置，同一次火杀触发三席依次受伤。手机数据来自 Chromium 视口与 CPU 模拟，帧间隔通过 `requestAnimationFrame` 采样。

| 指标 | 升级前 | 升级后 |
| --- | ---: | ---: |
| 大厅首屏脚本，逐文件 gzip 合计 | 195.1 KiB | 163.6 KiB |
| 桌面帧间隔 P95 | 7.8 ms | 7.7 ms |
| 手机模拟帧间隔 P95 | 7.8 ms | 7.7 ms |
| 同时播放立绘峰值，桌面 / 手机 | 8 / 8 | 2 / 1 |

| 目的 | 从仓库根目录运行 |
| --- | --- |
| 静态类型 | `npx --no-install tsc --noEmit` |
| 所有规则及服务测试 | `npm test` |
| 修改技能或卡牌后的快速回归 | `node --import tsx --test game/multi-cards.test.ts`，把路径替换为相应的测试文件 |
| 单个房间协议用例 | `node --import tsx --test --test-name-pattern "两个客户端同时批弃" tests/table.test.ts` |
| 代码风格与 React 规则 | `npm run lint` 可查看全库报告，`npx --no-install eslint game/multi-cards.ts` 可缩到实际改动文件。现有代码有尚待清理的 ESLint 报告，应同时对照基线和改动。 |
| 验证打包 | `npm run build` |

浏览器测试使用 Python Playwright。如果环境要求虚拟环境，可在仓库外创建并激活 Python venv。安装浏览器依赖并保持一个本地服务器运行后，用另一个终端执行：

```sh
python -m pip install playwright
python -m playwright install chromium
python -X utf8 tests/browser/live-table.py http://127.0.0.1:8787
python -X utf8 tests/browser/live-multi-discard.py http://127.0.0.1:8787
python -X utf8 tests/browser/private-role-notes.py http://127.0.0.1:8787
python -X utf8 tests/browser/kingdom-role-notes.py http://127.0.0.1:8787
python -X utf8 tests/browser/rematch.py http://127.0.0.1:8787
```

Windows 的这两个脚本会优先检测本机 Edge。也可将环境变量 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 设为兼容浏览器的可执行文件绝对路径。macOS/Linux 只有 `python3` 命令时，可用它替换 `python`。五人房脚本走真实 HTTP、Cookie、数据库及规则结算，在退出时关闭自己创建的测试房。交互回归还可按功能选择 [目标与判定](../tests/browser/targeting.py)、[多牌选择](../tests/browser/multi-cards.py)和[装备弹窗](../tests/browser/zone-dialog.py)；这些脚本使用固定牌局，接受本地地址。

| 现象 | 首先检查 |
| --- | --- |
| 首页正常，建房时报数据库错误 | 当前克隆是否已通过首次启动脚本初始化 D1。检查服务端绑定名、运行目录和 `.wrangler/state`。 |
| 更新代码后刷新，界面仍像旧版本 | `npm start` 使用最近一次构建。检查浏览器端口，重新构建并重启预览，或改用正在运行的热更新地址。 |
| 本地第二个标签页总回同一席 | 使用另一浏览器配置文件或独立 Playwright context。私密窗口之间也可能共享同一临时会话。 |
| 纯模型桌停止行动 | 查看房间暂停原因、模型调用上限、接口权限及是否还有可见观众页面。检查后台任务时记录 HTTP 状态和席位号即可。 |
| 原生模块丢失或提示平台架构不符 | 核对当前 Node 版本和架构，在该系统本地执行带 `--include=optional` 的 `npm ci`。不同操作系统的 `node_modules` 不能互换。 |

## 在自己的 Cloudflare 账户部署

托管单位是一个 Worker、一套静态资源和一个 D1 数据库。浏览器首页和 `/api/table` 应通过同一站点提供服务。独立部署的账户需要自己的 D1、Worker 名称及生产密钥。[Cloudflare D1 入门](https://developers.cloudflare.com/d1/get-started/)

1. 安装依赖、运行 `npm test` 和 `npm run build`。在本机使用 `npx wrangler login` 连接目标账户，执行 `npx wrangler d1 create ink-sanguosha-db`，记下返回的数据库名称和 UUID。
2. 从 `dist/server/wrangler.json` 复制一份到**同一目录**，命名为 `wrangler.self.json`。保留构建生成的 Worker 入口、模块规则、兼容标志和静态资源相对路径。把顶层 `name` 改成自己选择的 Worker 名称，并用下列结构替换 `d1_databases` 字段（将示例数据库名和 UUID 换成目标库）。本地默认数据库 ID 是占位值。正式部署配置可由 CI 在每次构建后生成，或保存在自己的部署配置目录再复制到此处。

   ```json
   {
     "d1_databases": [
       {
         "binding": "DB",
         "database_name": "ink-sanguosha-db",
         "database_id": "<D1 创建时返回的 UUID>",
         "migrations_dir": "../../drizzle"
       }
     ]
   }
   ```

3. 在上传前进行打包演练。下面第一条只在独立的本地数据库应用迁移，第二条校验 Worker 与静态文件的部署包：

   ```sh
   npx wrangler d1 migrations apply DB --config dist/server/wrangler.self.json --local --persist-to .wrangler/deploy-test
   npx wrangler deploy --config dist/server/wrangler.self.json --dry-run
   ```

4. 确认配置指向预期账户及数据库，再将迁移应用至自己的云端数据库，发布构建并写入密钥。第一条更改云端数据，第二条使站点可访问；第三条通过交互提示接收密钥。用密码管理器生成并保存 32 字节安全随机数据的 Base64 编码，每次滚动发布使用同一环境的已有密钥。[D1 迁移追踪](https://developers.cloudflare.com/d1/reference/migrations/) · [Workers 密钥管理](https://developers.cloudflare.com/workers/configuration/secrets/)

   ```sh
   npx wrangler d1 migrations apply DB --config dist/server/wrangler.self.json --remote
   npx wrangler deploy --config dist/server/wrangler.self.json
   npx wrangler secret put ROOM_KEY_ENCRYPTION --config dist/server/wrangler.self.json
   ```

5. 用自己的 HTTPS 域名跑一次 `live-table.py`，确认可以建房、入座、出牌并关闭房间。涉及模型服务的验收用自己的测试席位和调用额度。后续升级先核对新增迁移与配置，再进行部署。

本地启动脚本和 Wrangler 托管迁移使用不同的迁移登记方式。对同一数据库固定使用一种方式，避免重复执行建表 SQL。Cloudflare 的迁移目录相对于 `wrangler.self.json`，而 Git 中保存的 SQL 位于仓库根目录的 `drizzle/`。
