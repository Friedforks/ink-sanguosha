// 共享夹具：把监控脚本复制到隔离的临时目录，再用隔离的 env 启动子进程。
// 脚本按自身位置计算 .agents/ 日志根目录，所以临时副本的写入不会碰仓库。
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

export const workflowRepoRoot = fileURLToPath(new URL('..', import.meta.url))

export function workflowWorkspace(files: string[]) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ink-workflow-'))
  for (const file of files) {
    const target = path.join(dir, file)
    mkdirSync(path.dirname(target), {recursive: true})
    cpSync(path.join(workflowRepoRoot, file), target)
  }
  return {
    dir,
    at: (file: string) => path.join(dir, file),
    cleanup: () => rmSync(dir, {recursive: true, force: true}),
  }
}

// 只放行运行 Node/PowerShell 必需的系统变量；真实凭据和测试专用环境变量不会泄漏进子进程。
export function isolatedProcessEnv(extra: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = {}
  for (const name of ['SystemRoot', 'windir', 'TEMP', 'TMP', 'PATH', 'PATHEXT']) {
    const value = process.env[name]
    if (value !== undefined) env[name] = value
  }
  for (const [name, value] of Object.entries(extra)) {
    if (value === undefined) delete env[name]
    else env[name] = value
  }
  return env as NodeJS.ProcessEnv
}

export function nonEmptyLines(file: string): string[] {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .trimStart()
    .split(/\r?\n/)
    .filter(Boolean)
}
