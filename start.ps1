# RMFOOD One-Click Startup Script
# Usage: .\start.ps1

$ProjectRoot = $PSScriptRoot
$BackendDir = Join-Path $ProjectRoot "backend"
$FrontendDir = Join-Path $ProjectRoot "frontend"
$PythonExe = Join-Path $BackendDir "venv\Scripts\python.exe"
$BackendLog = Join-Path $ProjectRoot "logs\backend-start.log"
$BackendErr = Join-Path $ProjectRoot "logs\backend-start.err.log"

# 开发环境固定密钥（避免后端每次启动提示 SECRET_KEY 缺失；生产环境请通过系统环境变量覆盖）
$env:SECRET_KEY = "rmfood-development-secret-key-change-in-production-with-random-32-char-string"
$env:ENV = "development"
# 关键：Start-Process 重定向 stdout 后 Python 默认块缓冲，日志会长期 0 字节；
# 这里强制无缓冲，并在启动参数中加 -u，确保 logs\backend-start.log 实时可见 uvicorn 启动进度。
$env:PYTHONUNBUFFERED = "1"

function Get-PortPids {
    param([int]$Port)
    $pids = @()
    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($conns) { $pids += $conns.OwningProcess | Select-Object -Unique }
    } catch {}
    # Fallback: netstat -ano 解析（兼容未启用 WinRM 的环境）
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

# 查找残留的本项目后端服务进程（含 uvicorn --reload 的 reloader 父进程，其不占端口、杀端口后会自动重生）
function Get-ServicePids {
    $found = @()
    $procs = Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe'" -ErrorAction SilentlyContinue
    foreach ($p in $procs) {
        $cmd = [string]$p.CommandLine
        if ([string]::IsNullOrEmpty($cmd)) { continue }
        # 后端 uvicorn reloader：venv python -m uvicorn app.main:app
        if ($cmd -match [regex]::Escape('app.main:app')) {
            $found += [int]$p.ProcessId
        }
    }
    return $found
}

function Kill-ByPort {
    param([int[]]$Ports)
    # 收集端口监听者 + 已知服务进程，连同整棵进程树一起清理
    $targets = @()
    foreach ($port in $Ports) {
        foreach ($procId in (Get-PortPids -Port $port)) {
            if ($procId -eq 0 -or $procId -eq 4) { continue }  # 跳过空闲地址占位(System/4)
            $targets += Get-ProcessTree -RootPid $procId
        }
    }
    foreach ($svcPid in (Get-ServicePids)) {
        $targets += Get-ProcessTree -RootPid $svcPid
    }
    foreach ($procId in ($targets | Select-Object -Unique)) {
        if ($procId -eq 0 -or $procId -eq 4) { continue }
        try {
            Stop-Process -Id $procId -Force -ErrorAction Stop
        } catch {
            # 进程可能已退出或属于系统，忽略
        }
    }
}

# 容错读取日志尾部：服务进程写日志时 Get-Content 可能因共享冲突失败，
# 此时回退到 FileShare.ReadWrite 只读打开，保证诊断本身不会因为读日志而失败。
function Read-LogTail {
    param([string]$Path, [int]$Tail = 40)
    $result = [pscustomobject]@{
        Path = $Path
        Exists = $false
        Size = 0
        Lines = @()
        Note = ""
    }
    if (-not (Test-Path -LiteralPath $Path)) {
        $result.Note = "文件不存在"
        return $result
    }
    $result.Exists = $true
    try { $result.Size = (Get-Item -LiteralPath $Path -ErrorAction Stop).Length } catch { $result.Size = 0 }

    $readOk = $false
    $lines = @()
    try {
        $lines = @(Get-Content -LiteralPath $Path -Tail $Tail -ErrorAction Stop)
        $readOk = $true
    } catch {
        # 共享冲突兜底：允许其他进程同时读写，只读打开
        try {
            $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
            try {
                $reader = New-Object System.IO.StreamReader($fs)
                try {
                    $text = $reader.ReadToEnd()
                } finally {
                    $reader.Dispose()
                }
                if ($null -ne $text -and $text.Length -gt 0) {
                    $all = @($text -split "`r?`n")
                    if ($all.Count -gt $Tail) {
                        $lines = @($all[($all.Count - $Tail)..($all.Count - 1)])
                    } else {
                        $lines = $all
                    }
                }
                $readOk = $true
            } finally {
                $fs.Dispose()
            }
        } catch {
            $result.Note = "读取失败（可能被独占）: " + $_.Exception.Message
        }
    }
    if ($readOk) {
        $result.Lines = @($lines)
        if ($result.Size -eq 0 -and $result.Lines.Count -eq 0) {
            $result.Note = "文件为 0 字节（进程尚未输出）"
        }
    }
    return $result
}

# 启动失败/超时时输出完整诊断：stdout+stderr 日志、launcher/子进程状态、8000 端口监听状态。
# 替代原先只看 stderr 尾部 25 行的 Show-BackendErrTail，避免"看不到任何原因"。
function Show-BackendLogs {
    param([int]$Tail = 40, [int]$ElapsedSec = -1, [System.Diagnostics.Process]$Proc = $null)

    Write-Host ""
    Write-Host "  ===== 后端启动诊断 =====" -ForegroundColor Yellow
    if ($ElapsedSec -ge 0) {
        Write-Host ("  已等待: " + $ElapsedSec + " 秒") -ForegroundColor Yellow
    }

    # 1) stdout / stderr 两份日志分别打印尾部（stdout 才是 uvicorn 启动进度的主要来源）
    foreach ($logPath in @($BackendLog, $BackendErr)) {
        $tailInfo = Read-LogTail -Path $logPath -Tail $Tail
        Write-Host ("  --- " + $logPath + " (最后 " + $Tail + " 行) ---") -ForegroundColor Yellow
        if (-not $tailInfo.Exists) {
            Write-Host "    文件不存在（服务可能从未启动或被清理）" -ForegroundColor DarkYellow
            continue
        }
        if ($tailInfo.Lines.Count -eq 0) {
            if ([string]::IsNullOrEmpty($tailInfo.Note)) {
                Write-Host "    无输出" -ForegroundColor DarkYellow
            } else {
                Write-Host ("    " + $tailInfo.Note) -ForegroundColor DarkYellow
            }
            continue
        }
        foreach ($line in $tailInfo.Lines) {
            Write-Host ("    " + $line) -ForegroundColor Yellow
        }
        if (-not [string]::IsNullOrEmpty($tailInfo.Note)) {
            Write-Host ("    [读取提示] " + $tailInfo.Note) -ForegroundColor DarkYellow
        }
    }

    # 2) launcher 与真实解释器子进程状态
    #    本机 backend\venv\Scripts\python.exe 是 uv trampoline，真正解释器是它的 python.exe 子进程；
    #    launcher 存活 ≠ 服务存活，所以两者都要打印。
    $launcherAlive = $false
    $pyChildSeen = $false
    $pyChildAlive = $false
    if ($null -eq $Proc) {
        Write-Host "  launcher 进程: 未提供进程对象" -ForegroundColor DarkYellow
    } else {
        $launcherId = $Proc.Id
        $exitCode = $null
        try {
            $Proc.Refresh()
            $launcherAlive = -not $Proc.HasExited
            if (-not $launcherAlive) { $exitCode = $Proc.ExitCode }
        } catch {
            $launcherAlive = $false
        }
        if ($launcherAlive) {
            $cpu = "n/a"
            $ws = "n/a"
            try { $cpu = [math]::Round($Proc.CPU, 2) } catch {}
            try { $ws = [math]::Round($Proc.WorkingSet64 / 1MB, 1) } catch {}
            Write-Host ("  launcher PID " + $launcherId + ": 存活 (CPU " + $cpu + "s, WorkingSet " + $ws + " MB)") -ForegroundColor Gray
        } else {
            if ($null -ne $exitCode) {
                Write-Host ("  launcher PID " + $launcherId + ": 已退出 (ExitCode " + $exitCode + ")") -ForegroundColor Red
            } else {
                Write-Host ("  launcher PID " + $launcherId + ": 已退出") -ForegroundColor Red
            }
        }

        $children = @()
        try {
            $children = @(Get-CimInstance Win32_Process -Filter ("ParentProcessId = " + $launcherId) -ErrorAction SilentlyContinue)
        } catch {}
        # 只统计 python 解释器子进程（排除 conhost.exe 等辅助进程）
        $pyChildren = @($children | Where-Object { $_.Name -match '^pythonw?\.exe$' })
        $pyChildSeen = ($pyChildren.Count -gt 0)
        if ($pyChildren.Count -eq 0) {
            Write-Host "  子进程: 无 python 解释器子进程" -ForegroundColor DarkYellow
        } else {
            foreach ($child in $pyChildren) {
                $childId = [int]$child.ProcessId
                $childProc = Get-Process -Id $childId -ErrorAction SilentlyContinue
                if ($null -eq $childProc) {
                    Write-Host ("  子进程 PID " + $childId + " (" + $child.Name + "): 已退出") -ForegroundColor Red
                } else {
                    $pyChildAlive = $true
                    $ccpu = "n/a"
                    $cws = "n/a"
                    try { $ccpu = [math]::Round($childProc.CPU, 2) } catch {}
                    try { $cws = [math]::Round($childProc.WorkingSet64 / 1MB, 1) } catch {}
                    Write-Host ("  子进程 PID " + $childId + " (" + $child.Name + "): 存活 (CPU " + $ccpu + "s, WorkingSet " + $cws + " MB)") -ForegroundColor Gray
                }
            }
        }
    }

    # 3) 8000 端口监听状态 —— 未监听时直接给出卡点结论
    $portPids = @(Get-PortPids -Port 8000)
    if ($portPids.Count -gt 0) {
        Write-Host ("  端口 8000: 已监听 (PID: " + ($portPids -join ", ") + ")") -ForegroundColor Green
    } else {
        Write-Host "  端口 8000: 未监听" -ForegroundColor Red
        if ($launcherAlive -and $pyChildSeen -and -not $pyChildAlive) {
            Write-Host "  结论: launcher 活着但 python 解释器子进程已全部退出 → 服务进程已死（trampoline 未回收）" -ForegroundColor Yellow
        } elseif ($launcherAlive -and $pyChildAlive) {
            Write-Host "  结论: 进程活着但端口未绑定 → 卡在 app 导入 / lifespan 启动阶段" -ForegroundColor Yellow
            Write-Host "        重点看 stderr 中最后一个 import / lifespan 日志行及 traceback" -ForegroundColor DarkYellow
        } elseif ($launcherAlive) {
            Write-Host "  结论: launcher 活着但未拉起 python 解释器子进程 → trampoline 启动失败" -ForegroundColor Yellow
        } else {
            Write-Host "  结论: 进程已退出 → 看上面日志中的 traceback（通常是 import 期异常）" -ForegroundColor Yellow
        }
    }

    Write-Host ("  完整日志: " + $BackendLog) -ForegroundColor DarkYellow
    Write-Host ("            " + $BackendErr) -ForegroundColor DarkYellow
    Write-Host ""
}

function Wait-ForService {
    param([string]$Url, [string]$Name, [int]$TimeoutSec = 90, [System.Diagnostics.Process]$Proc = $null)
    Write-Host ("  Waiting for " + $Name + "...") -NoNewline
    $start = Get-Date
    $attempt = 0
    $seenChild = $false
    while ((Get-Date) -lt $start.AddSeconds($TimeoutSec)) {
        $attempt++
        $elapsed = [int]((Get-Date) - $start).TotalSeconds

        if ($null -ne $Proc) {
            # 进程已退出 → 启动即失败（如 app 导入期抛异常），无需空等超时，快速失败并直接看日志
            $launcherAlive = $true
            try {
                $Proc.Refresh()
                $launcherAlive = -not $Proc.HasExited
            } catch {
                $launcherAlive = $false
            }
            if (-not $launcherAlive) {
                $codeText = ""
                try { $codeText = ", exit code " + $Proc.ExitCode } catch {}
                Write-Host (" FAILED (process exited" + $codeText + ", waited " + $elapsed + "s)") -ForegroundColor Red
                if ($Name -eq "Backend") {
                    Show-BackendLogs -Tail 40 -ElapsedSec $elapsed -Proc $Proc
                }
                return $false
            }

            # venv 的 python.exe 是 uv trampoline：launcher 存活 ≠ 服务存活。
            # 若曾观察到服务子进程、现在子进程全部消失 → 立即判定失败，不再空等超时。
            $childrenKnown = $false
            $children = @()
            try {
                $children = @(Get-CimInstance Win32_Process -Filter ("ParentProcessId = " + $Proc.Id) -ErrorAction SilentlyContinue)
                $childrenKnown = $true
            } catch {
                $childrenKnown = $false
            }
            if ($childrenKnown) {
                $serviceChildren = @($children | Where-Object { $_.Name -match '^(pythonw?|node)\.exe$' })
                if ($serviceChildren.Count -gt 0) {
                    $seenChild = $true
                } elseif ($seenChild) {
                    Write-Host (" FAILED (launcher alive but service child exited, waited " + $elapsed + "s)") -ForegroundColor Red
                    if ($Name -eq "Backend") {
                        Show-BackendLogs -Tail 40 -ElapsedSec $elapsed -Proc $Proc
                    } else {
                        Write-Host "  Frontend 子进程已退出，检查 npx/vite 的终端输出" -ForegroundColor Yellow
                    }
                    return $false
                }
            }
        }

        Start-Sleep -Seconds 1
        $ok = $false
        $info = ""
        # 首选 Invoke-WebRequest（PS5.1 默认可用；不传 -NoProxy/-HttpVersion 以免参数绑定异常）
        try {
            $r = Invoke-WebRequest -Uri $Url -TimeoutSec 5 -UseBasicParsing -MaximumRedirection 3
            $code = [int]$r.StatusCode
            $ok = ($code -eq 200 -or $code -lt 500)
            $info = ("http " + $code)
        } catch {
            # 捕获 HTTP 错误（如 4xx）——说明服务已响应
            if ($_.Exception.Response) {
                $code = [int]$_.Exception.Response.StatusCode
                $ok = ($code -lt 500)
                $info = ("http " + $code)
            }
        }
        # 兜底：纯 TCP 连接测试（Invoke-WebRequest 被代理/SSL 干扰时仍可能误判）
        if (-not $ok) {
            try {
                $parts = [System.Uri]::Parse($Url)
                $port = if ($parts.Port) { $parts.Port } else { if ($parts.Scheme -eq "https") { 443 } else { 80 } }
                $tcp = New-Object System.Net.Sockets.TcpClient
                $null = $tcp.Connect($parts.DnsHost, $port)
                $tcp.Close()
                if ($tcp.Connected) { $ok = $true; $info = "tcp" }
            } catch {}
        }
        if ($ok) {
            Write-Host (" OK (attempt " + $attempt + ", " + $info + ")") -ForegroundColor Green
            return $true
        }
        if ($attempt % 10 -eq 0) {
            Write-Host "." -NoNewline
        }
    }
    $elapsed = [int]((Get-Date) - $start).TotalSeconds
    Write-Host (" TIMEOUT (waited " + $elapsed + "s)") -ForegroundColor Red
    if ($Name -eq "Backend") {
        Show-BackendLogs -Tail 40 -ElapsedSec $elapsed -Proc $Proc
    } else {
        Write-Host "  Frontend 未在超时内响应，检查 npx/vite 的终端输出" -ForegroundColor Yellow
    }
    return $false
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  RMFOOD Platform - One Click Start" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Step 1: Clean up
Write-Host "[1/4] Cleaning up..." -ForegroundColor Yellow
Kill-ByPort -Ports @(3000, 8000)
Start-Sleep -Seconds 2
Kill-ByPort -Ports @(3000, 8000)
Write-Host "  Done." -ForegroundColor Green

# Step 2: Check dependencies
Write-Host "[2/4] Checking dependencies..." -ForegroundColor Yellow
if (-not (Test-Path $PythonExe)) {
    Write-Host "  ERROR: Python venv not found" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "  Installing npm dependencies..." -ForegroundColor Yellow
    Push-Location $FrontendDir
    npm install --legacy-peer-deps 2>&1 | Out-Null
    Pop-Location
}
Write-Host "  Done." -ForegroundColor Green

# Step 3: Start services
Write-Host "[3/4] Starting services..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path (Split-Path $BackendLog) | Out-Null
# ⚠ 不要加 --reload（2026-11-29 实测结论）：
# 1) backend/venv 未安装 watchfiles，uvicorn --reload 会退化为 StatReload（每 250ms 全量 stat）。
#    未给 --reload-dir 时递归 stat backend/ 整棵树（含 venv 数万文件）→ reloader 常年烧 ~54% 单核；
#    即使收敛到 --reload-dir app，本机实测重启后仍出现整机不可用（/docs 超时、PG 连接全部 ClientRead）。
# 2) 本机为 4 逻辑核、系统常年高负载，热重载收益远小于其 CPU/稳定性代价。
# 如需热重载，先 `pip install watchfiles`，再手动加 `--reload --reload-dir app`，并单独评估稳定性。
# -u 必须放在 -m 之前：python -u -m uvicorn ...（关闭 stdout/stderr 缓冲，日志实时落盘）
$bproc = Start-Process -FilePath $PythonExe `
    -ArgumentList "-u","-m","uvicorn","app.main:app","--host","0.0.0.0","--port","8000" `
    -WorkingDirectory $BackendDir -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $BackendLog -RedirectStandardError $BackendErr
$fproc = Start-Process -FilePath "npx.cmd" `
    -ArgumentList "vite","--port","3000","--host","0.0.0.0","--mode","development" `
    -WorkingDirectory $FrontendDir -WindowStyle Hidden -PassThru
Write-Host ("  Backend  PID: " + $bproc.Id) -ForegroundColor Gray
Write-Host ("  Frontend PID: " + $fproc.Id) -ForegroundColor Gray

# Step 4: Wait and verify
Write-Host "[4/4] Verifying services..." -ForegroundColor Yellow
# 后端启动需完成建表/种子数据/AI 服务初始化，耗时较长，超时上限放宽到 5 分钟
# 验证时给后端更充裕的启动时间（含建表/种子/AI 初始化），前端 180s
$bOk = Wait-ForService -Url "http://127.0.0.1:8000/api/v1/health" -Name "Backend" -TimeoutSec 480 -Proc $bproc
$fOk = Wait-ForService -Url "http://127.0.0.1:3000" -Name "Frontend" -TimeoutSec 120 -Proc $fproc

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
if ($bOk -and $fOk) {
    Write-Host "  STARTED SUCCESSFULLY!" -ForegroundColor Green
} elseif ($bOk -or $fOk) {
    Write-Host "  PARTIAL - check logs" -ForegroundColor Yellow
} else {
    Write-Host "  START FAILED" -ForegroundColor Red
}
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  App:    http://localhost:3000" -ForegroundColor White
Write-Host "  API:    http://localhost:8000/api/v1" -ForegroundColor White
Write-Host "  Docs:   http://localhost:8000/docs" -ForegroundColor White
Write-Host ""
Write-Host "  Stop:   .\stop.ps1" -ForegroundColor Gray
Write-Host ""
