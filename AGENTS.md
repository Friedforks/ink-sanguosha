# AGENTS.md — 墨阵三国杀 · Agent 协作契约

本文件是所有角色共同遵守的根契约。所有角色都以 Claude Code 能力运行；生效的合成闭环由本地 CLI 连接到**回环地址**上的模型网关执行。完整协议见 [docs/agentic-workflow.md](docs/agentic-workflow.md)。

## 集中式角色矩阵（谁做什么）

> 合成闭环的生效角色由本地 CLI + `provider.mjs` 执行；下表入口是**交互备用**（人工产品任务/排障）。两者共享角色名，但不是同一条控制流。

| 角色 | 交互备用入口 | 程序路径模型 | 负责范围 | 禁止 |
| --- | --- | --- | --- | --- |
| **main** | 主会话 + `.claude/skills/dispatch/SKILL.md` | `gpt-6.2-astra` | 任务拆解、角色派发、审批闸门、`agent:workflow` 驱动、维护 `docs/agents/PROJECT_LOG.md`（交互） | 直接改产品代码；改动用户默认 provider |
| **code** | `.claude/agents/foundation-developer.md` | `deepseek-v4-pro` | 产品代码：`game/`、`server/`、`backend/`、`worker/`、`db/`、`lib/`、`app/`、`components/`、安全与 AI 对接 | 越权审批、部署、把合成产物当产品代码 |
| **documentation** | `.claude/agents/documentation.md` | `deepseek-flash` | 全部文档（`docs/`、README、AGENTS 系列） | 任何代码 |
| **review** | `.claude/agents/code-review.md` | `deepseek-flash` | 只读评审任意 `agent/*` diff | 修改文件 |
| **tester** | `.claude/agents/tester.md` | `deepseek-flash` | 验证矩阵执行、测试与夹具 | 修改产品代码 |
| **visual** | `.claude/agents/visual-review.md` | `deepseek-flash` | 按需视觉评审（令牌、无障碍、响应式） | 修改文件；业务逻辑 |
| **monitor** | `.claude/agents/monitor.md` | `deepseek-flash` | 按需只读监控（余额、心跳、任务、日志新鲜度） | 修改文件 |
| **maintenance** | `.claude/agents/maintenance.md` | `deepseek-flash` | 按需只读诊断与恢复建议 | 自动重启；读取启动脚本；修改文件 |
| **feedback** | `.claude/agents/feedback.md` | `deepseek-flash` | 按需反馈分诊（归类、去重、建议标签） | 修改代码；代替人类审批 |

- `.claude/agents/*.md` + Agent 工具是**交互备用路径**（人工产品任务/排障），不是合成闭环的生效控制流；同名角色不代表同一执行路径。
- visual / monitor / maintenance / feedback 为**按需角色**，不属于默认管道；未实际运行时不得在报告或日志中写成已运行。

## 模型与网关

- 模型分三路：`gpt-6.2-astra`（main）、`deepseek-v4-pro`（code）、`deepseek-flash`（documentation / review / tester / visual / monitor / maintenance / feedback）。
- **生效的合成闭环 = 本地 CLI 顺序启动独立、禁工具的 Claude Code 子进程**，模型在 `scripts/agent-workflow/provider.mjs` 中显式选择；**不读取 `.claude/agents` frontmatter，也不通过 Agent 工具运行该闭环**。
- `.claude/agents/*.md` + Agent 工具仅作人工交互备用（产品任务/排障）；其 frontmatter 模型声明只影响交互路径。同名角色不等于同一条控制流。
- 子进程连接到**回环地址**上的模型网关（回环 http(s) URL、URL 内不含凭据）；不要声称网关仅监听回环。
- **不得修改用户配置或把默认 model/provider 指向另一供应商**；main 交互会话用 `/model gpt-6.2-astra`（或等价启动参数）选择模型。
- 真实公司仓库、密钥、非合成数据不发送；`run` 的提示词只含硬编码合成任务，不含 Issue 正文、评论或仓库文件。

## 工作流入口

```bash
npm run agent:workflow -- doctor          # 三种去重模型 main/code/review 各发一个合成 marker 的真实调用
npm run agent:workflow -- create          # 固定合成 Issue，输出精确审批字符串
npm run agent:workflow -- status <n>      # 只查 GitHub 审批
npm run agent:workflow -- run <n>         # 已批准则执行合成闭环
npm run agent:workflow -- watch <n>       # 每 30 秒查审批，批准后执行，最多 10 分钟
```

- `doctor`：对 `gpt-6.2-astra`（main）、`deepseek-v4-pro`（code）、`deepseek-flash`（review）**三种去重模型各发一个合成 marker 的真实模型调用**（可能计费）；**不查 GitHub 或仓库**。失败即停下报告。
- `create`：在固定仓库（`Friedforks/ink-sanguosha`）创建或复用唯一的固定合成 Issue，输出任务号、URL 与精确审批字符串（`approve <scope>`）。
- `status <n>`：只查询该 Issue 的 GitHub 审批状态；**不读取本地审计**。
- `run <n>`：仅执行**已批准的受限 clamp 百分比合成任务**；未批准时返回 `waiting`（退出码 2），已批准时**顺序执行** main → documentation → code → review → tester → main 的合成闭环，把 `program.json`、`events.jsonl`、`verified.json` 写入 `.agents/workflow/`；**不写真实产品代码、不部署、不常驻**。
- `watch <n>`：**每 30 秒**查询一次审批；批准后执行；**最多等 10 分钟**，超时返回 `waiting`（退出码 2）。它不是单纯观察，也不是后台守护进程。
- `create/status/run/watch` 需要已登录的 `gh` CLI（固定 GitHub host）；`doctor` 不访问 GitHub。
- 不在 `.agents/` 之外产生运行产物；CLI 未提供或 `doctor` 未通过时如实报告，不伪造。

## 审批闸门

- 审批**只限固定仓库的一张固定合成 Issue**（`Friedforks/ink-sanguosha`）；**永不接受 PR**（检测到 PR 即拒绝）。
- 审批 = **repo owner（`Friedforks`）在该 Issue 上以新评论提交 CLI 输出的精确字符串**（`approve <scope>`；`<scope>` 是 CLI 打印的 64 位十六进制串，以 CLI 输出为准，不要手工构造），且 Issue 必须 open、标题正文未被修改。
- 旧的 `agent:approved` 标签只用于分诊，**不构成执行授权**；编辑旧评论也不构成新审批。
- `run` 找不到匹配的新评论时返回 `waiting`，不得执行。
- 审批不替代合入决策：不自动 push / merge / close / approve / deploy。

## 分支与人工流程

- 全部代码工作发生在 `agent/*` 分支；禁止直接提交 main；推送与合 PR 均需人类明确要求。
- 未获授权的真实任务仍走人工流程：人工在 `agent/*` 分支实现、人工填写验证、人工决定合入。**该人工流程未由本工作流验证或自动化**，不得写成已验证。
- `run` 的合成任务不是产品交付，不能替代真实任务的评审与验证。

## 交接与日志

1. 子代理输出 ≤10 行 handoff/报告块：`任务 / 分支 / 改动文件 / 验证命令与结果 / 风险与未决 / 建议下一步`。
2. `.agents/logs/<role>.md`（gitignored）追加本次运行记录；workflow 审计与可验证表达式也在 `.agents/`。
3. `docs/agents/PROJECT_LOG.md`（tracked）按 `agent/*` 分支记录；交互路径由 main 单一写者维护，程序路径的审计由 CLI 写入 `.agents/workflow/`。
4. 禁止写入：密钥、Cookie、`.env` 内容、聊天原文、隐藏身份、任何 `.ink-server/` 内容。

## 秘密禁区（最高优先级）

- **`.ink-server/launch-live.ps1` 含明文 SMTP 密码：永不读取、复制、grep、提交或放进任何 agent 上下文。**
- 同样禁止：`.dev.vars`、`.env*`、`.ink-server/` 全部内容、`room-key`、`account-key`、SQLite 数据库文件。
- 需要验证部署状态时用 `scripts/agent-heartbeat.ps1` 的输出，不要直接读启动脚本。

## Canonical 文档索引

| 文档 | 角色 | 规则 |
| --- | --- | --- |
| `docs/backend/01-features.md` | **功能规格**（产品行为唯一事实源） | 修改需人类批准 |
| `docs/backend/08-roadmap.md` | **人工交付状态日志** | 只有人类在验收后更新 |
| `docs/architecture.md`、`docs/backend/00-09` | 实现依据 | 随代码同分支更新 |
| `docs/development.md` | 环境与命令 | 随工具链变化更新 |
| `CONTRIBUTING.md` | 贡献规则与验证矩阵 | 评审唯一依据 |
| `docs/expansions/` | 武将/牌堆规则依据 | 按 CONTRIBUTING 的扩展索引规则 |

## 质量清单（todo / not-todo）

1. 先查现有实现再写新代码；最大化复用。
2. 统一代码风格、视觉风格（`--mo-*` 令牌）与交互逻辑。
3. 禁止硬编码颜色、魔法数字；一切走设计令牌与命名常量。
4. 修改保持模块边界；不在迭代中留下冗余/遗留代码。
5. 文档与代码同分支更新；不留多份互相矛盾的文档。
6. 优先使用现有开源包，不重复造轮子。
7. 每个新增测试必须有明确失败模式；不为覆盖率写无用测试。

## 验证

- code / tester：`/verify full`（typecheck + npm test + build）、`/verify fast <files>`、`/verify go`（test:go）、`/verify ui <script>`。
- visual（按需）：设计令牌、无障碍与桌面 / 窄屏 / reduced-motion 三件套。
- 报告必须如实：跳过 = 标注跳过，绝不把未跑的命令写成通过；未运行的按需角色不得写成已运行。
