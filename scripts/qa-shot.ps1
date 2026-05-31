[CmdletBinding()]
param(
    [string]$Out = ".cache\qa-shots\viewright.png",
    [string]$Route = "/?qa=1",
    [int]$Width = 1365,
    [int]$Height = 900,
    [int]$Port = 0
)

$ErrorActionPreference = "Stop"

function Get-FreeLoopbackPort {
    param([int]$StartAt = 1422)

    for ($candidate = $StartAt; $candidate -lt ($StartAt + 100); $candidate++) {
        $inUse = Get-NetTCPConnection -LocalPort $candidate -ErrorAction SilentlyContinue
        if (-not $inUse) {
            return $candidate
        }
    }
    throw "No free loopback port found from $StartAt to $($StartAt + 99)."
}

function Find-Browser {
    $candidates = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    )
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path $candidate)) {
            return $candidate
        }
    }
    throw "No Edge/Chrome executable found for headless screenshot."
}

if ($Port -le 0) {
    $Port = Get-FreeLoopbackPort
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$outPath = if ([System.IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path $repoRoot $Out }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $outPath) | Out-Null

$profileDir = Join-Path $repoRoot ".cache\qa-browser-profile-$Port"
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null

$node = (Get-Command node).Source
$vite = Resolve-Path (Join-Path $repoRoot "node_modules\vite\bin\vite.js")
$env:VITE_VIEWRIGHT_BROWSER_QA = "1"
$viteArgs = @($vite, "--host", "127.0.0.1", "--port", "$Port", "--strictPort")

$viteProcess = Start-Process -FilePath $node -ArgumentList $viteArgs -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru
try {
    $url = "http://127.0.0.1:$Port$Route"
    $deadline = (Get-Date).AddSeconds(25)
    do {
        $listening = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($listening) {
            break
        }
        Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $deadline)

    if ((Get-Date) -ge $deadline) {
        throw "Timed out waiting for Vite on port $Port."
    }

    $browser = Find-Browser
    $browserArgs = @(
        "--headless=new",
        "--disable-gpu",
        "--disable-background-networking",
        "--disable-component-extensions-with-background-pages",
        "--disable-extensions",
        "--disable-sync",
        "--hide-scrollbars",
        "--no-default-browser-check",
        "--no-first-run",
        "--run-all-compositor-stages-before-draw",
        "--timeout=15000",
        "--force-device-scale-factor=1",
        "--virtual-time-budget=1000",
        "--user-data-dir=$profileDir",
        "--window-size=$Width,$Height",
        "--screenshot=$outPath",
        $url
    )
    $shotStartedAt = Get-Date
    $shot = Start-Process -FilePath $browser -ArgumentList $browserArgs -WindowStyle Hidden -PassThru
    $timedOut = $false
    if (-not $shot.WaitForExit(45000)) {
        $timedOut = $true
        Stop-Process -Id $shot.Id -Force -ErrorAction SilentlyContinue
        $existingShot = Get-Item $outPath -ErrorAction SilentlyContinue
        if (-not $existingShot -or $existingShot.LastWriteTime -lt $shotStartedAt) {
            throw "Timed out waiting for headless browser screenshot."
        }
    }

    if (-not $timedOut -and $shot.ExitCode -ne 0) {
        $existingShot = Get-Item $outPath -ErrorAction SilentlyContinue
        if (-not $existingShot -or $existingShot.LastWriteTime -lt $shotStartedAt) {
            throw "Headless browser screenshot failed with exit code $($shot.ExitCode)."
        }
    }
    if (-not (Test-Path $outPath)) {
        throw "Headless browser finished but did not create a screenshot."
    }

    Write-Host "ViewRight QA URL: $url"
    Write-Host "Saved QA screenshot: $outPath"
} finally {
    if ($viteProcess -and -not $viteProcess.HasExited) {
        Stop-Process -Id $viteProcess.Id -Force
    }
}
