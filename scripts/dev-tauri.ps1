[CmdletBinding()]
param(
    [int]$Port = 0,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$AppArgs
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

if ($Port -le 0) {
    $Port = Get-FreeLoopbackPort
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$tauriCli = Resolve-Path (Join-Path $repoRoot "node_modules\@tauri-apps\cli\tauri.js")
$env:VIEWRIGHT_TAURI_DEV_PORT = [string]$Port

$devUrl = "http://127.0.0.1:$Port"
$beforeDevCommand = "node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port $Port --strictPort"
$devCsp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' viewright-stream: http://viewright-stream.localhost data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' ipc: http://ipc.localhost viewright-stream: http://viewright-stream.localhost http://127.0.0.1:$Port ws://127.0.0.1:$Port; worker-src 'self' blob:; frame-src 'self' viewright-stream: http://viewright-stream.localhost blob: http://localhost:* https://localhost:* http://127.0.0.1:* https://127.0.0.1:* http://[::1]:* https://[::1]:*"

$configOverride = @{
    productName = "ViewRight Dev"
    identifier = "app.viewright.dev"
    build = @{
        devUrl = $devUrl
        beforeDevCommand = $beforeDevCommand
    }
    app = @{
        security = @{
            devCsp = $devCsp
        }
        windows = @(
            @{
                label = "main"
                title = "ViewRight Dev"
            }
        )
    }
} | ConvertTo-Json -Depth 8 -Compress

$cacheDir = Join-Path $repoRoot ".cache\tauri-dev"
New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
$configPath = Join-Path $cacheDir "tauri.dev.$Port.json"
Set-Content -Path $configPath -Value $configOverride -Encoding UTF8

Write-Host "ViewRight dev URL: $devUrl"
Write-Host "Tauri config override: $configPath"

$tauriArgs = @("$tauriCli", "dev", "--config", $configPath)
if ($AppArgs.Count -gt 0) {
    $tauriArgs += @("--", "--")
    $tauriArgs += $AppArgs
}

& node @tauriArgs
exit $LASTEXITCODE
