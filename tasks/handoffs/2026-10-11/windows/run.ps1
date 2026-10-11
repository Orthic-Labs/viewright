$dir = $PSScriptRoot
Remove-Item (Join-Path $dir 'done.txt') -ErrorAction SilentlyContinue
$env:VIEWRIGHT_QA_BIN = (Get-Content (Join-Path $dir 'app.txt') -Raw).Trim()
Set-Location 'D:\claude\viewright\src-tauri\qa-e2e'
$results = @()
foreach ($t in 'pdf_edit','shell','formats') {
  $f = Join-Path $dir "bin-$t.txt"
  if (-not (Test-Path $f)) { $results += "$t=not-built"; continue }
  $bin = (Get-Content $f -Raw).Trim()
  cmd /c "`"$bin`" --nocapture > `"$dir\out-$t.log`" 2>&1"
  $results += "$t=$LASTEXITCODE"
}
($results -join ' ') | Out-File (Join-Path $dir 'done.txt')
