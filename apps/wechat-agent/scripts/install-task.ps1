param(
  [string]$TaskName = "WeChatAgent-DailyPublish",
  [string]$At = "07:30",
  [int]$Port = 8901,
  [string]$NodeExe = ""
)

$ErrorActionPreference = "Stop"
$AppRoot = Split-Path -Parent $PSScriptRoot
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$RunDaily = Join-Path $PSScriptRoot "run-daily.ps1"

if (-not (Test-Path $RunDaily)) {
  throw "run-daily.ps1 not found: $RunDaily"
}
try {
  [void][datetime]::ParseExact($At, "HH:mm", [System.Globalization.CultureInfo]::InvariantCulture)
} catch {
  throw "Invalid -At value '$At'. Expected HH:mm, for example 07:30."
}

if (-not $NodeExe) {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) {
    throw "node.exe not found in PATH. Open a terminal with Node in PATH or pass -NodeExe 'C:\path\to\node.exe'."
  }
  $NodeExe = $cmd.Source
}
if (-not (Test-Path $NodeExe)) {
  throw "Node executable not found: $NodeExe"
}

$argument = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -Port {1} -NodeExe "{2}"' -f $RunDaily, $Port, $NodeExe
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $argument -WorkingDirectory $RepoRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "WeChat Agent daily content pipeline (runs run-daily.ps1 at $At local time)" -Force | Out-Null

Write-Output "Registered scheduled task '$TaskName'"
Write-Output "  Trigger : daily at $At (Windows local time; keep system timezone Asia/Shanghai)"
Write-Output "  Action  : powershell.exe $argument"
Write-Output "  WorkDir : $RepoRoot"
Write-Output "  Node    : $NodeExe"
Write-Output "  Logs    : $(Join-Path $AppRoot 'data\logs\daily.log')"
Write-Output "Tip: to run while the user is logged off, register with an elevated PowerShell and a service account."
