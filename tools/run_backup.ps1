$ErrorActionPreference = 'Stop'
$crmWorkspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $crmWorkspace
& node --import tsx tools/backup.ts scheduled
exit $LASTEXITCODE
