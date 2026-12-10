param(
    [int]$GoPort = 3180,
    [int]$AiPort = 8788
)
# Local server heartbeat for human maintenance.
# Checks the Go table server and the AI inference server, process/ports/disk,
# then appends one compact row to .agents/server-maintenance.md (gitignored).
# NEVER reads .ink-server/launch-live.ps1 or any secret file.
#
# Usage:   powershell -File scripts/agent-heartbeat.ps1 [-GoPort 3180] [-AiPort 8788]
# Schedule: Windows 任务计划程序，每 15 分钟一次（人工配置）。
$ErrorActionPreference = "SilentlyContinue"
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root ".agents"
$logFile = Join-Path $logDir "server-maintenance.md"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Probe($port) {
    $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    return [bool]$c
}
$goUp = Probe $GoPort
$aiUp = Probe $AiPort
$goHttp = ""
if ($goUp) {
    try {
        $h = Invoke-RestMethod -Uri "http://127.0.0.1:$GoPort/api/health" -TimeoutSec 3
        $goHttp = $h.backend
    } catch {}
}
$aiHttp = ""
if ($aiUp) {
    try {
        $h = Invoke-RestMethod -Uri "http://127.0.0.1:$AiPort/health" -TimeoutSec 3
        $aiHttp = $h.status
    } catch {}
}
$disk = Get-PSDrive -Name C
$freeGb = [math]::Round($disk.Free / 1GB, 1)
$gHead = git -C $root rev-parse --short HEAD
$aiHead = ""
$aiRoot = Join-Path (Split-Path -Parent $root) "ink-sanguosha-ai"
if (Test-Path $aiRoot) { $aiHead = git -C $aiRoot rev-parse --short HEAD }

$stamp = Get-Date -Format "yyyy-MM-dd HH:mm"
if ($goUp -and $aiUp -and $goHttp -and $aiHttp) {
    Add-Content -Path $logFile -Value "[$stamp] ok go=$goHttp ai=$aiHttp disk=${freeGb}GB g=$gHead a=$aiHead" -Encoding utf8
} else {
    $detail = @()
    if (-not $goUp) { $detail += "go:$GoPort down" } elseif (-not $goHttp) { $detail += "go:$GoPort no http" }
    if (-not $aiUp) { $detail += "ai:$AiPort down" } elseif (-not $aiHttp) { $detail += "ai:$AiPort no http" }
    Add-Content -Path $logFile -Value "[$stamp] FAIL " + ($detail -join " ") + " disk=${freeGb}GB" -Encoding utf8
    Write-Output "FAIL: " + ($detail -join " ")   # stdout line doubles as the alert
}
