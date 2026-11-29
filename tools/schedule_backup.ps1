$ErrorActionPreference = 'Stop'
$crmWorkspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$crmNode = (Get-Command node).Source
$crmRunner = Join-Path $PSScriptRoot 'run_backup.ps1'
$crmAction = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$crmRunner`"" -WorkingDirectory $crmWorkspace
# This machine uses UTC+08:00, matching Asia/Makassar; the worker also checks workspace time.
$crmTrigger = New-ScheduledTaskTrigger -Once -At ((Get-Date).Date) -RepetitionInterval (New-TimeSpan -Hours 1)
$crmSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew
$crmIdentity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$crmPrincipal = New-ScheduledTaskPrincipal -UserId $crmIdentity -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'CRM-Sales-LH-DailyBackup' -Action $crmAction -Trigger $crmTrigger -Settings $crmSettings -Principal $crmPrincipal -Description 'Daily AES-256-GCM CRM database backup to the configured Google Drive folder; credentials remain in the external server environment.' -Force | Select-Object TaskName,State
