Set-Location D:\claude\viewright
$dir = Join-Path $env:TEMP 'viewright-qa-once'
Get-Process viewright,pdf_edit*,shell-*,formats-* -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
$o = rightkit cargo build --manifest-path src-tauri/Cargo.toml --features qa-native --message-format=json 2>&1
"app build exit=$LASTEXITCODE"
$line = $o | Where-Object { $_ -match '"executable":"[^"]*viewright\.exe"' } | Select-Object -Last 1
if ($line) {
  $null = "$line" -match '"executable":"([^"]*viewright\.exe)"'
  $p = $Matches[1] -replace '\\\\','\'
  "APP=$p"; Set-Content (Join-Path $dir 'app.txt') $p
} else { $o | Select-Object -Last 15 }
foreach ($t in 'pdf_edit','shell','formats') {
  $r = rightkit cargo test --manifest-path src-tauri/qa-e2e/Cargo.toml --test $t --no-run 2>&1
  "test $t build exit=$LASTEXITCODE"
  $m = $r | Where-Object { "$_" -match 'Executable .*\((.*)\)\s*$' } | Select-Object -Last 1
  if ($m) { $null = "$m" -match 'Executable .*\((.*)\)\s*$'; $b = $Matches[1]; "BIN $t=$b"; Set-Content (Join-Path $dir "bin-$t.txt") $b }
  else { $r | Select-Object -Last 12 }
}
