[CmdletBinding()]
param(
    [string]$Out = ".cache\qa-shots\viewright.png",
    [string]$Route = "/?qa=1",
    [string]$Url = "",
    [string]$QaEnv = "VITE_VIEWRIGHT_BROWSER_QA=1",
    [int]$Width = 1365,
    [int]$Height = 900,
    [int]$Port = 0
)

$ErrorActionPreference = "Stop"

function Get-FreeLoopbackPort {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Parse("127.0.0.1"), 0)
    try {
        $listener.Start()
        return ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    } finally {
        $listener.Stop()
    }
}

function Find-Browsers {
    $candidates = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    )
    $found = @()
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path $candidate)) {
            $found += $candidate
        }
    }
    if ($found.Count -eq 0) {
        throw "No Edge/Chrome executable found for headless screenshot."
    }
    return $found
}

if ($Port -le 0) {
    $Port = Get-FreeLoopbackPort
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$outPath = if ([System.IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path $repoRoot $Out }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $outPath) | Out-Null
Remove-Item -LiteralPath $outPath -Force -ErrorAction SilentlyContinue

$profileDir = Join-Path $repoRoot ".cache\qa-browser-profile-$Port"
Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
$logDir = Join-Path $repoRoot ".cache\qa-shot"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$viteOut = Join-Path $logDir "vite-$Port.out.log"
$viteErr = Join-Path $logDir "vite-$Port.err.log"

$node = (Get-Command node).Source
$vite = Resolve-Path (Join-Path $repoRoot "node_modules\vite\bin\vite.js")
$browserShot = Resolve-Path (Join-Path $repoRoot "scripts\qa-browser-shot.mjs")
$qaEnvParts = $QaEnv.Split("=", 2)
if ($qaEnvParts[0]) {
    $qaEnvName = $qaEnvParts[0]
    $qaEnvValue = if ($qaEnvParts.Count -gt 1) { $qaEnvParts[1] } else { "1" }
    Set-Item -Path "Env:$qaEnvName" -Value $qaEnvValue
}
$viteArgs = @($vite, "--host", "127.0.0.1", "--port", "$Port", "--strictPort")

$viteProcess = $null
if (-not $Url) {
    $viteProcess = Start-Process -FilePath $node -ArgumentList $viteArgs -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $viteOut -RedirectStandardError $viteErr
}
try {
    $url = if ($Url) { $Url } else { "http://127.0.0.1:$Port$Route" }
    & $node --input-type=module -e "import { waitForHttp } from '@rightkit/qa'; await waitForHttp(process.argv[1], { timeoutMs: 45000 });" $url
    if ($LASTEXITCODE -ne 0) {
        throw "Timed out waiting for Vite QA route: $url. Logs: $viteOut $viteErr"
    }
    # Vite can be listening before the React bundle and browser QA mocks are ready to paint.
    # A short real-time settle avoids black/stale first frames from headless one-shot capture.
    Start-Sleep -Seconds 3

    if ($viteProcess -and $viteProcess.HasExited) {
        throw "Vite exited before screenshot capture. Logs: $viteOut $viteErr"
    }

    $browsers = Find-Browsers
    $captured = $false
    $attempt = 0
    foreach ($browser in $browsers) {
        $attempt += 1
        $attemptProfileDir = "$profileDir-$attempt"
        Remove-Item -LiteralPath $attemptProfileDir -Recurse -Force -ErrorAction SilentlyContinue
        New-Item -ItemType Directory -Force -Path $attemptProfileDir | Out-Null
        Remove-Item -LiteralPath $outPath -Force -ErrorAction SilentlyContinue
        & $node $browserShot --browser $browser --url $url --out $outPath --profile $attemptProfileDir --width $Width --height $Height --log-dir $logDir --port "$Port-$attempt"
        if ($LASTEXITCODE -eq 0) {
            $captured = $true
            break
        }
        Write-Warning "Headless browser screenshot attempt failed with $browser. Trying next candidate if available."
    }
    if (-not $captured) {
        throw "Headless browser screenshot failed after trying $($browsers.Count) browser candidate(s). Logs: $logDir"
    }
    if ($viteProcess -and $viteProcess.HasExited) {
        throw "Vite exited during screenshot capture. Logs: $viteOut $viteErr"
    }

    Write-Host "ViewRight QA URL: $url"
    Write-Host "Saved QA screenshot: $outPath"
} finally {
    if ($viteProcess -and -not $viteProcess.HasExited) {
        Stop-Process -Id $viteProcess.Id -Force
    }
}
