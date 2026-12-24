<#
.SYNOPSIS
  Starts the local ScoreBridge OMR Standalone Desktop server (installed or portable)
  and opens the 15-step workbench in a standalone app window.
#>
$ErrorActionPreference = 'Stop'

$appDir = $PSScriptRoot
$portableNode = Join-Path $appDir 'node\node.exe'
$isPortable = Test-Path -LiteralPath $portableNode

if ($isPortable) {
  $nodeExe = $portableNode
  $portableRoot = Split-Path -Parent $appDir
  $dataDir = Join-Path $portableRoot 'data'
} else {
  $runtimeRoot = Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR'
  $nodeExe = Join-Path $runtimeRoot 'node\node.exe'
  $dataDir = Join-Path $runtimeRoot 'data'
}

$serverScript = Join-Path $appDir 'scorebridge-desktop.mjs'

if (-not (Test-Path -LiteralPath $nodeExe)) {
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) {
    $nodeExe = $cmd.Source
  } else {
    throw "Node.js runtime not found at '$nodeExe'."
  }
}

if (-not (Test-Path -LiteralPath $serverScript)) {
  throw "Desktop server bundle missing: '$serverScript'."
}

# Ensure dataDir is writable; fall back to LOCALAPPDATA if portable folder is read-only
try {
  New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
  $probeFile = Join-Path $dataDir ".write-test-$([Guid]::NewGuid().ToString('N'))"
  [System.IO.File]::WriteAllText($probeFile, 'ok')
  Remove-Item -LiteralPath $probeFile -Force -ErrorAction SilentlyContinue
} catch {
  $dataDir = Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR\data'
  New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
}

$sessionFile = Join-Path $dataDir 'desktop-session.json'
$edgeProfileDir = Join-Path $dataDir 'edge-profile'

function Open-DesktopWindow {
  param([string]$TargetUrl)

  $browserCandidates = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "${env:ProgramFiles}\Microsoft\Edge\Application\msedge.exe",
    (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe'),
    "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
  )

  $appBrowser = $browserCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
  if ($appBrowser) {
    New-Item -ItemType Directory -Path $edgeProfileDir -Force | Out-Null
    Start-Process -FilePath $appBrowser -ArgumentList @(
      "--app=$TargetUrl",
      "--user-data-dir=$edgeProfileDir",
      "--window-size=1440,940",
      "--no-first-run"
    )
    return
  }

  Start-Process -FilePath $TargetUrl
}

# Reuse existing live instance if still healthy
if (Test-Path -LiteralPath $sessionFile) {
  try {
    $existing = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
    if ($existing -and $existing.url -and ($existing.url -match '^http://127\.0\.0\.1:\d+$')) {
      $health = Invoke-RestMethod -Uri "$($existing.url)/api/health" -TimeoutSec 1 -UseBasicParsing
      if ($health -and $health.ok) {
        Open-DesktopWindow -TargetUrl $existing.url
        exit 0
      }
    }
  } catch {
    Remove-Item -LiteralPath $sessionFile -Force -ErrorAction SilentlyContinue
  }
}

$env:NODE_ENV = 'production'
$env:SCOREBRIDGE_APP_DIR = $appDir
$env:SCOREBRIDGE_DATA_DIR = $dataDir
$env:SCOREBRIDGE_TESSDATA_DIR = (Join-Path $appDir 'tessdata')

Start-Process -FilePath $nodeExe -ArgumentList @($serverScript, '--desktop', '--port=0', '--auto-exit') -WorkingDirectory $appDir -WindowStyle Hidden

$targetUrl = $null
for ($i = 0; $i -lt 100; $i++) {
  Start-Sleep -Milliseconds 150
  if (Test-Path -LiteralPath $sessionFile) {
    try {
      $session = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
      if ($session -and $session.url -and ($session.url -match '^http://127\.0\.0\.1:\d+$')) {
        $targetUrl = [string]$session.url
        break
      }
    } catch {
      # File still flushing
    }
  }
}

if (-not $targetUrl) {
  throw 'ScoreBridge OMR Desktop server did not become ready in time.'
}

Open-DesktopWindow -TargetUrl $targetUrl
exit 0
