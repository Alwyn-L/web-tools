param(
  [int]$Port = 8901,
  [string]$NodeExe = ""
)

$ErrorActionPreference = "Stop"
$AppRoot = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $AppRoot "data\logs"
$LogFile = Join-Path $LogDir "daily.log"
$BaseUrl = "http://127.0.0.1:$Port"

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Write-Log {
  param([string]$Message, [string]$Level = "INFO")
  $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Level, $Message
  Write-Output $line
  Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

function Resolve-NodeExe {
  if ($NodeExe -and (Test-Path $NodeExe)) { return $NodeExe }
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  throw "node.exe not found. Pass -NodeExe with the full path to node.exe."
}

function Test-Health {
  try {
    $res = Invoke-RestMethod -Uri "$BaseUrl/api/health" -Method Get -TimeoutSec 3
    return ($res.ok -eq $true -and $res.data.status -eq "ok")
  } catch {
    return $false
  }
}

try {
  $resolvedNode = Resolve-NodeExe
  if (-not (Test-Health)) {
    $distIndex = Join-Path $AppRoot "dist\index.html"
    if (-not (Test-Path $distIndex)) {
      Write-Log "dist/index.html not found. Run 'npm run build -w @web-tools/wechat-agent' first." "ERROR"
      exit 1
    }
    Write-Log "Service not running on port $Port, starting server/standalone.js"
    Start-Process -FilePath $resolvedNode -ArgumentList @("server/standalone.js") `
      -WorkingDirectory $AppRoot -WindowStyle Hidden | Out-Null
    $ready = $false
    for ($i = 0; $i -lt 20; $i++) {
      Start-Sleep -Milliseconds 750
      if (Test-Health) { $ready = $true; break }
    }
    if (-not $ready) {
      Write-Log "Service did not become healthy on $BaseUrl within 15 seconds" "ERROR"
      exit 1
    }
    Write-Log "Service is healthy at $BaseUrl"
  }

  $body = [System.Text.Encoding]::UTF8.GetBytes("{}")
  $response = Invoke-RestMethod -Uri "$BaseUrl/api/agent/run" -Method Post `
    -ContentType "application/json; charset=utf-8" -Body $body -TimeoutSec 180
  if (-not $response.ok) {
    Write-Log ("Run API returned error: " + ($response.error | ConvertTo-Json -Compress)) "ERROR"
    exit 1
  }
  $run = $response.data.run
  if ($run.status -eq "success") {
    $title = $response.data.draft.title
    Write-Log "Daily run succeeded (runId=$($run.id), draftId=$($run.draftId), title=$title)"
    exit 0
  }
  Write-Log "Daily run failed (runId=$($run.id)): $($run.error)" "ERROR"
  exit 1
} catch {
  Write-Log ("Unhandled error: " + $_.Exception.Message) "ERROR"
  exit 1
}
