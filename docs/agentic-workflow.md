# 墨阵三国杀 · Agentic Workflow

本文档描述集中式 Agent 工作流：所有角色都以 Claude Code 能力运行；**生效的合成闭环由本地 CLI 连接回环地址上的模型网关执行**，`.claude/agents` + Agent 工具仅作交互备用。根契约见 [AGENTS.md](../AGENTS.md)；历史工具入口（Gemini / Codex）只保留迁移说明，见 [docs/ace/](ace/)。

## 1. 项目布局

```
ink-sanguosha/
├── app/            前端页面与 game-ui（code 角色范围）
├── components/     UI 组件（code 角色范围）
├── game/           规则引擎（code 角色范围）
├── server/         房间/模型/回放服务端（code 角色范围）
├── backend/        Go 网关 + 启动器 + TS 规则桥（code 角色范围）
├── worker/ db/     Cloudflare 遗留路径（冻结）与 D1 迁移（code 角色范围）
├── lib/            模型连接器与通用库（code 角色范围）
├── scripts/        工具与脚本
├── tests/          Node 测试与 Playwright 浏览器测试（code/tester 角色）
├── docs/           文档；backend/01-features.md 为功能规格（documentation 角色）
├── .agents/        本机运行日志、workflow 审计与可验证表达式（gitignored）
└── .github/        CI、Issue 模板与审批评论
```

AI 引擎在兄弟仓库 `ink-sanguosha-ai`（Python 训练 + ONNX 推理），接口契约见 `docs/models-and-chat.md` 与 `docs/api.md`。

## 2. 技术栈

Next 16 / React 19 / Vite 8 + vinext、Tailwind 4；Go 1.26（`net/http` + `coder/websocket` + SQLite）；TS 规则进程池；Drizzle 迁移。详见 `docs/architecture.md`、`docs/backend/README.md`、`package.json` 与 `backend/go/go.mod`。

## 3. 功能

- **产品功能规格 = `docs/backend/01-features.md`**（含验收路径表），是行为判定的唯一事实源。
- 人工交付状态 = `docs/backend/08-roadmap.md`（S0–P5 阶段表），只有人类在验收后更新。
- 玩法与牌堆依据 = `docs/expansions/`。
- AI 功能与训练 = 兄弟仓库 README。

## 4. 工作量预估（人类填写）

| 尺寸 | 人类时间 | Token 预算（参考） | 检查点 |
| --- | --- | --- | --- |
| S（单文件小改） | <1h | <50k | 定向测试 + handoff |
| M（一个 agent/* 分支） | 半天 | <300k | 评审 + 测试 + PROJECT_LOG |
| L（跨角色多分支） | ≥1 天 | ≥1M | main 拆分排期，逐分支验收 |

实际消耗由 `docs/agents/PROJECT_LOG.md` 回填；agent 不得自行编造预估。

## 5. 角色、模型与工作流入口

| 角色 | 交互备用入口 | 程序路径模型（`provider.mjs`） | 用途 |
| --- | --- | --- | --- |
| **main** | 主会话 + `.claude/skills/dispatch/SKILL.md` | `gpt-6.2-astra` | 调度、审批闸门、总览、CLI |
| **code** | `.claude/agents/foundation-developer.md` | `deepseek-v4-pro` | 产品代码实现 |
| **documentation** | `.claude/agents/documentation.md` | `deepseek-flash` | 文档维护 |
| **review** | `.claude/agents/code-review.md` | `deepseek-flash` | 只读评审 |
| **tester** | `.claude/agents/tester.md` | `deepseek-flash` | 验证与测试 |
| **visual** | `.claude/agents/visual-review.md` | `deepseek-flash` | 视觉评审（按需） |
| **monitor** | `.claude/agents/monitor.md` | `deepseek-flash` | 监控（按需） |
| **maintenance** | `.claude/agents/maintenance.md` | `deepseek-flash` | 维护诊断（按需） |
| **feedback** | `.claude/agents/feedback.md` | `deepseek-flash` | 反馈分诊（按需） |

- 模型分三路：`gpt-6.2-astra`（main）、`deepseek-v4-pro`（code）、`deepseek-flash`（其余）。
- **生效的合成闭环**：本地 CLI **顺序启动独立、禁工具的 Claude Code 子进程**，模型在 `scripts/agent-workflow/provider.mjs` 中显式选择；**不读取 `.claude/agents` frontmatter，也不通过 Agent 工具运行**。
- `.claude/agents/*.md` + Agent 工具仅作人工交互备用（产品任务/排障），frontmatter 模型声明只影响该交互路径；同名角色不等于同一条控制流。
- 子进程连接到**回环地址**上的模型网关（回环 http(s) URL、URL 内不含凭据；凭据只来自本进程环境）；不要声称网关仅监听回环。
- **不修改用户默认 model/provider 指向另一供应商**；main 交互会话用 `/model gpt-6.2-astra`（或等价启动参数）选择模型。
- 真实公司仓库、密钥或非合成数据不发送；`run` 的提示词只含硬编码合成任务，不含 Issue 正文、评论或仓库文件。

### 5.1 工作流命令

```bash
npm run agent:workflow -- doctor          # 三种去重模型 main/code/review 各发一个合成 marker 的真实调用
npm run agent:workflow -- create          # 固定合成 Issue，输出精确审批字符串
npm run agent:workflow -- status <n>      # 只查 GitHub 审批
npm run agent:workflow -- run <n>         # 已批准则执行合成闭环
npm run agent:workflow -- watch <n>       # 每 30 秒查审批，批准后执行，最多 10 分钟
```

| 命令 | 行为 | 边界 |
| --- | --- | --- |
| `doctor` | 对 `gpt-6.2-astra`（main）、`deepseek-v4-pro`（code）、`deepseek-flash`（review）三种去重模型各发一个合成 marker 的真实模型调用 | 可能计费；不查 GitHub 或仓库；失败即停 |
| `create` | 创建/复用固定仓库中的唯一固定合成 Issue | 只含硬编码合成任务；打印 `approve <scope>` |
| `status <n>` | 只查询该 Issue 的 GitHub 审批状态 | 不读取本地审计 |
| `run <n>` | 未批准返回 `waiting`（退出码 2）；已批准则顺序执行合成闭环，写 `.agents/workflow/` | 不写真实产品代码、不部署、不常驻 |
| `watch <n>` | 每 30 秒查审批；批准后执行；最多 10 分钟 | 超时返回 `waiting`（退出码 2）；不是单纯观察，也不是后台守护 |

- **仅合成样例**；真实公司仓库不发送。
- `run` 仅执行**已批准的受限 clamp 百分比合成任务**；闭环顺序：main → documentation → code → review → tester → main；产物为 `program.json`、`events.jsonl`、`verified.json`。
- 审批**只限固定仓库的一张固定合成 Issue**（`Friedforks/ink-sanguosha`），**永不接受 PR**；repo owner 以**新评论**写精确字符串 `approve <scope>`（`<scope>` 为 CLI 打印的 64 位十六进制串，以 CLI 输出为准），Issue 必须 open 且未被修改。旧 `agent:approved` 标签与编辑旧评论都不算。
- `create/status/run/watch` 需要已登录的 `gh` CLI（固定 GitHub host）；`doctor` 不访问 GitHub。
- 无自动部署；`run` 产物不是产品交付。
- 命令尚未提供或 `doctor` 未通过时如实报告，不伪造运行结果。

- 余额监控：仅使用 `DEEPSEEK_API_KEY`，缺少专用密钥时不发请求。`node scripts/agent-api-monitor.mjs --quiet` 用于预检（退出码 0 正常、2 告警、3 停止或出错）；查看余额时省略 `--quiet`。默认告警 / 停止阈值为 `AGENT_BALANCE_WARN_CNY=20` / `AGENT_BALANCE_STOP_CNY=5`。
- DeepSeek 没有用量历史端点，监控按余额近似；低于 warn 阈值时 main 停止派发长任务。
- 手动换挡：main 用 `/model`；子代理修改 frontmatter。不做自动切换，也不改全局默认 provider。

## 6. 集中式编排

**生效控制流（合成闭环）**：`npm run agent:workflow` → 本地 CLI → 顺序启动独立、禁工具的 Claude Code 子进程（模型由 `provider.mjs` 显式指定）→ 产物落 `.agents/workflow/`。**它不读取 agent frontmatter，也不用 Agent 工具。**

```mermaid
flowchart TD
    H["人类 / repo owner"] -->|"新评论：精确审批字符串"| GH["固定仓库的固定合成 Issue"]
    GH -->|"审批校验"| CLI["npm run agent:workflow<br/>doctor / create / status / run / watch"]
    CLI -->|"顺序启动独立、禁工具子进程"| P1["main（gpt-6.2-astra）"]
    P1 --> P2["documentation → code → review → tester<br/>code 用 deepseek-v4-pro，其余 deepseek-flash"]
    P2 --> P3["main 汇总"]
    P3 -->|"program / events / verified"| AG[".agents/workflow/"]
    MA["交互备用：main 会话 + Agent 工具"] -.->|"人工产品任务/排障"| RO["同名角色（frontmatter 模型）"]
    MA -->|"写"| PL["docs/agents/PROJECT_LOG.md"]
```

**角色与模型**：

| 角色 | 程序路径模型（provider.mjs） | 交互备用入口 |
| --- | --- | --- |
| main | `gpt-6.2-astra` | 主会话 + `.claude/skills/dispatch/SKILL.md` |
| code | `deepseek-v4-pro` | `.claude/agents/foundation-developer.md` |
| documentation | `deepseek-flash` | `.claude/agents/documentation.md` |
| review | `deepseek-flash` | `.claude/agents/code-review.md` |
| tester | `deepseek-flash` | `.claude/agents/tester.md` |
| visual | `deepseek-flash` | `.claude/agents/visual-review.md`（按需） |
| monitor | `deepseek-flash` | `.claude/agents/monitor.md`（按需） |
| maintenance | `deepseek-flash` | `.claude/agents/maintenance.md`（按需） |
| feedback | `deepseek-flash` | `.claude/agents/feedback.md`（按需） |

- 程序路径与交互路径共享角色名，但**不是同一条控制流**：合成闭环只走 CLI；交互角色只用于人工产品任务/排障。
- 子进程相互独立、按顺序启动、禁用工具；不继承 `GITHUB_TOKEN`/`GH_TOKEN` 等令牌。
- 与历史设计的关系：Gemini 主代理与 Codex 开发/视觉入口已停用，`docs/ace/` 中相应文件只作迁移指引。
- 按需角色（visual / monitor / maintenance / feedback）不进入默认管道；未实际调用不得写成已运行。

## 7. 开发环境

- Windows 11 Pro 单机；Node 22.22.1、npm、Go 1.26、Python 3.12；无 Docker。
- 端口：Go 自托管 3180（生产 3188）、AI 推理 8788、Vite dev 5173、构建预览 8787。
- 生产启动脚本是 `.ink-server/launch-live.ps1`：**包含明文 SMTP 密码，任何 agent 禁止读取/复制/grep/提交**；部署状态一律用 `scripts/agent-heartbeat.ps1`。
- 心跳检查 Go 的 `/api/ready`（数据库、规则桥）与 AI 的 `/health`。每次运行向 `.agents/server-maintenance.md` 追加一行；服务未就绪或无法写日志时命令返回非零。
- 日志：服务端只有控制台输出；agent 日志在 `.agents/logs/`（gitignored）。

## 8. 人类反馈去向

GitHub Issues（[ink-sanguosha issues](https://github.com/Friedforks/ink-sanguosha/issues)）：

1. 用户按反馈模板提 issue → 自动带 `feedback` + `needs-triage`。
2. feedback 角色按需分诊（只归类、去重、建议标签；不改代码）。
3. main 汇总；反馈内容不进入合成闭环——`create` 只创建/复用固定仓库中硬编码的 clamp 百分比合成 Issue。
4. 审批只发生在一张**固定仓库的固定合成 Issue** 上；repo owner 以**新评论**提交 CLI 的精确字符串（`approve <scope>`）→ 审批；永不接受 PR，旧 `agent:approved` 标签不够。
5. `run <n>` 只执行已批准的合成任务；`watch <n>` 每 30 秒查一次审批并在批准后执行，最多 10 分钟。真实产品修复仍走人工 `agent/*` 分支流程，该流程**未由本工作流验证**。
6. 安全报告不经过 Issues，转 [SECURITY.md](../SECURITY.md) 的私密通告渠道。

## 9. 视觉纲要

- 品牌：**暗金水墨** 统一外壳；颜色一律取 `app/globals.css` 的 `--mo-*` 设计令牌，禁止硬编码色值。
- 无障碍（CONTRIBUTING.md 前端与无障碍节）：状态不得仅靠颜色传达；键盘可聚焦可操作；弹层焦点还原；桌面 + 窄屏 + reduced-motion 三件套验证。

## 明确不自动化（本环境的诚实边界）

- 无 24/7 常驻 dispatcher、无云端 issue 分诊 Action、无 dashboard、无 Docker 编排。
- 无自动 push / merge / close / approve / deploy；审批只限固定仓库的一张固定合成 Issue，永不接受 PR。
- `run` 只在 `.agents/` 产生合成表达式与审计，不是产品代码，也不是部署。
- `doctor` 会发真实合成 marker 调用（可能计费），但不查 GitHub 或仓库。
- 真实公司仓库不发送；仅合成样例。
- 模型网关是**连接到的回环地址**，不能据此声称网关仅监听回环。
- visual / monitor / maintenance / feedback 按需；未运行不得写成已运行。
- 未授权真实任务保留人工流程，但未被本工作流验证。
- DeepSeek 无用量历史端点，余额阈值是近似监控。
