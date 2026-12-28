param(
  [string]$TaskName = "WeChatAgent-DailyPublish"
)

$ErrorActionPreference = "Stop"
try {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction Stop
  Write-Output "Removed scheduled task '$TaskName'"
} catch {
  Write-Output "Scheduled task '$TaskName' was not found or could not be removed: $($_.Exception.Message)"
}
