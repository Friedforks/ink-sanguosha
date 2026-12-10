---
description: 墨阵底层验证矩阵（typecheck / npm test / build / test:go / 定向测试 / Playwright）
argument-hint: "[full|fast <test-files>|go|ui <script>|build]"
allowed-tools: Bash(npm run typecheck), Bash(npm test), Bash(npm run build), Bash(npm run test:go), Bash(npm run lint *), Bash(node --import tsx --test *), Bash(python *), Bash(git status *), Bash(git diff *)
---

# 墨阵验证矩阵

按改动范围选择模式；**跳过 = 标注跳过**，绝不把未跑的命令写成通过。

## 模式

- `full`：`npm run typecheck`、`npm test`、`npm run build` 依次执行，逐项报告退出码。
- `fast <files...>`：typecheck + 指定的 `tests/*.test.ts` / `game/*.test.ts` 定向测试。
- `go`：`npm run test:go`（Go 单测 + 自托管集成测试，含真实重启与规则进程接管）。
- `build`：`npm run build`（vinext 构建）。
- `ui <script>`：需本地服务已启动，运行 `python tests/browser/<script>.py http://127.0.0.1:<port>`；服务未起则标注跳过并说明。

## 规则

- 逐项报告：命令、退出码、关键输出首行。
- 既有失败与新引入失败分开报告；无法判定时如实写「无法判定」。
- `npm ci` 只在 lockfile 或依赖变更后跑，并注明原因。
- 输出格式（≤10 行）：

```markdown
模式 / 命令与退出码 / 失败详情（如有）/ 结论 / 建议下一步
```
