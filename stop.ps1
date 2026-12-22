# RMFOOD One-Click Stop Script
# Usage: .\stop.ps1

$ProjectRoot = $PSScriptRoot

function Get-PortPids {
    param([int]$Port)
    $pids = @()
    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($conns) { $pids += $conns.OwningProcess | Select-Object -Unique }
    } catch {}
    # Fallback: netstat -ano 解析
    if (-not $pids) {
        $output = & netstat -ano
        foreach ($line in $output) {
            if ($line -match [regex]::Escape(":$Port") + '\s+.*LISTENING\s+(\d+)') {
                $pids += [int]$Matches[1]
            }
        }
    }
    return $pids
}

# 收集某 PID 的整棵进程树（子进程 → 孙进程 ...）
function Get-ProcessTree {
    param([int]$RootPid)
    $tree = @()
    $queue = @([int]$RootPid)
    while ($queue.Count -gt 0) {
        $cur = $queue[0]; $queue = @($queue | Select-Object -Skip 1)
        $tree += $cur
        $children = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($cur)" -ErrorAction SilentlyContinue
        foreach ($c in $children) { if ($c.ProcessId -ne 0) { $queue += [int]$c.ProcessId } }
    }
    return $tree | Select-Object -Unique
}

# 查找本项目服务进程：
# - 后端 python：命令行含 app.main:app；或（含本项目 backend\venv 且含 uvicorn）。
#   不单独按 venv 路径匹配，避免误杀同一 venv 里的 pytest / 调试脚本；
#   uv base interpreter 子进程本身不含 backend\venv，但它是 launcher 的后代，由 Get-ProcessTree 覆盖。
# - 前端 node：命令行含本项目 frontend 目录且含 vite 令牌（\bvite\b，不会命中 vitest）；或 npx 启动器（vite + --port 3000）。
#   不单独按 frontend 目录匹配，避免误杀 vitest / 构建 watcher。
# - 前端 cmd/npx：vite + --port 3000 的启动器链
function Get-ProjectServicePids {
    $found = @()
    $procs = Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe' OR Name='node.exe' OR Name='cmd.exe' OR Name='npx.cmd'" -ErrorAction SilentlyContinue
    $backendVenv = Join-Path $ProjectRoot "backend\venv"
    $frontendDir = Join-Path $ProjectRoot "frontend"
    foreach ($p in $procs) {
        $procId = [int]$p.ProcessId
        if ($procId -eq $PID) { continue }
        $cmd = [string]$p.CommandLine
        if ([string]::IsNullOrEmpty($cmd)) { continue }
        $name = [string]$p.Name
        $matched = $false
        if ($name -match '^pythonw?\.exe$') {
            if ($cmd -match [regex]::Escape('app.main:app')) {
                $matched = $true
            } elseif ($cmd -match [regex]::Escape($backendVenv) -and $cmd -match 'uvicorn') {
                # venv 里运行的 uvicorn launcher（不含 app.main:app 的调试/测试进程不匹配）
                $matched = $true
            }
        } elseif ($name -eq 'node.exe') {
            if ($cmd -match [regex]::Escape($frontendDir) -and $cmd -match '\bvite\b') {
                # 本项目 frontend 目录下的 vite（vitest / 构建 watcher 不匹配）
                $matched = $true
            } elseif ($cmd -match '\bvite\b' -and $cmd -match '--port\s+3000') {
                $matched = $true
            }
        } elseif ($name -eq 'cmd.exe' -or $name -eq 'npx.cmd') {
            if ($cmd -match '\bvite\b' -and $cmd -match '--port\s+3000') {
                $matched = $true
            }
        }
        if ($matched) { $found += $procId }
    }
    return $found
}

# 向上收集启动器父进程（npx.cmd / cmd.exe / npm 等），只匹配已知启动器命令行，避免误杀普通 shell
function Get-AncestorPids {
    param([int[]]$Pids)
    $ancestors = @()
    foreach ($procId in $Pids) {
        $current = [int]$procId
        $depth = 0
        while ($depth -lt 3) {
            $proc = Get-CimInstance Win32_Process -Filter ("ProcessId = " + $current) -ErrorAction SilentlyContinue
            if (-not $proc) { break }
            $parentId = [int]$proc.ParentProcessId
            if ($parentId -le 4) { break }
            $parent = Get-CimInstance Win32_Process -Filter ("ProcessId = " + $parentId) -ErrorAction SilentlyContinue
            if (-not $parent) { break }
            $parentCmd = [string]$parent.CommandLine
            if ([string]::IsNullOrEmpty($parentCmd)) { break }
            if ($parentCmd -match 'vite|uvicorn|app\.main:app|npx') {
                $ancestors += $parentId
                $current = $parentId
                $depth++
            } else {
                break
            }
        }
    }
    return $ancestors | Select-Object -Unique
}

function Kill-ByPort {
    param([int[]]$Ports, [switch]$Quiet)
    # 收集端口监听者 + 本项目服务进程 + 启动器父进程，连同整棵进程树一起清理，
    # 确保 venv launcher / uv base interpreter / npx/vite 启动链都被终止（否则会自动重生）
    $targets = @()
    foreach ($port in $Ports) {
        foreach ($procId in (Get-PortPids -Port $port)) {
            if ($procId -eq 0 -or $procId -eq 4) { continue }  # 跳过 System/空闲占位
            $targets += Get-ProcessTree -RootPid $procId
        }
    }
    $servicePids = @(Get-ProjectServicePids)
    foreach ($svcPid in $servicePids) {
        $targets += Get-ProcessTree -RootPid $svcPid
    }
    $targets += @(Get-AncestorPids -Pids (@($targets) + $servicePids))
    $targets = @($targets | Where-Object { $_ -ne 0 -and $_ -ne 4 -and $_ -ne $PID } | Select-Object -Unique)

    if ($targets.Count -eq 0) {
        if (-not $Quiet) {
            Write-Host "  No RMFOOD service processes found." -ForegroundColor DarkGray
        }
        return 0
    }

    # 子进程优先（反转 root-first 的树），避免父进程先退出导致子进程成为孤儿
    $ordered = @($targets)
    [array]::Reverse($ordered)
    $killed = 0
    foreach ($procId in $ordered) {
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if ($null -eq $proc) { continue }
        $name = "?"
        try { $name = $proc.ProcessName } catch {}
        $cmd = ""
        try {
            $cim = Get-CimInstance Win32_Process -Filter ("ProcessId = " + $procId) -ErrorAction SilentlyContinue
            if ($cim) { $cmd = [string]$cim.CommandLine }
        } catch {}
        try {
            Stop-Process -Id $procId -Force -ErrorAction Stop
            $killed++
            $shortCmd = $cmd
            if ($shortCmd.Length -gt 100) { $shortCmd = $shortCmd.Substring(0, 100) + "..." }
            Write-Host ("  - PID " + $procId + " " + $name + " killed  " + $shortCmd) -ForegroundColor Gray
        } catch {
            Write-Host ("  - PID " + $procId + " " + $name + " kill failed: " + $_.Exception.Message) -ForegroundColor DarkYellow
        }
    }
    return $killed
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  RMFOOD - Stopping all services" -ForegroundColor Cyan
Write-Host "========================================"
Write-Host ""

Write-Host "Stopping services..." -ForegroundColor Yellow
$total = Kill-ByPort -Ports @(3000, 8000)
Start-Sleep -Seconds 2
$retry = Kill-ByPort -Ports @(3000, 8000) -Quiet

Write-Host ""
Write-Host "Checking ports..." -ForegroundColor Yellow
$stillListening = @()
foreach ($port in @(3000, 8000)) {
    foreach ($procId in (Get-PortPids -Port $port)) {
        if ($procId -eq 0 -or $procId -eq 4) { continue }
        $stillListening += ("port " + $port + " -> PID " + $procId)
    }
}
if ($stillListening.Count -eq 0) {
    Write-Host "  Ports 3000/8000 released." -ForegroundColor Green
} else {
    Write-Host ("  WARNING: still listening: " + ($stillListening -join ", ")) -ForegroundColor Red
}

Write-Host "  Done. ($($total + $retry) processes stopped)" -ForegroundColor Green
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Services stopped" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  To start: run .\start.ps1" -ForegroundColor Gray
Write-Host ""
