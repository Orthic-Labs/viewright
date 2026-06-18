param(
  [Parameter(Mandatory = $true)]
  [string]$ArtifactPath
)

$required = @(
  "AZURE_TENANT_ID",
  "AZURE_CLIENT_ID",
  "AZURE_CLIENT_SECRET",
  "AZURE_ENDPOINT",
  "AZURE_ACCOUNT",
  "AZURE_PROFILE"
)

$missing = $required | Where-Object { -not [Environment]::GetEnvironmentVariable($_, "Process") }
if ($missing.Count -gt 0) {
  Write-Host "Trusted Signing credentials not configured; leaving artifact unsigned: $ArtifactPath"
  exit 0
}

$cli = Get-Command trusted-signing-cli -ErrorAction SilentlyContinue
if (-not $cli) {
  Write-Error "trusted-signing-cli is required when Azure signing credentials are present."
  exit 1
}

& $cli.Source -e $env:AZURE_ENDPOINT -a $env:AZURE_ACCOUNT -c $env:AZURE_PROFILE $ArtifactPath
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
