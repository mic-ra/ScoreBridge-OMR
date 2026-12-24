<#
.SYNOPSIS
  Erstellt ein portables Windows-x64-ZIP-Paket der ScoreBridge OMR Standalone Desktop App
  (ohne Installation und ohne Admin-Rechte direkt entpackbar und startbar).
.DESCRIPTION
  Bündelt Node.js 22 (HTTPS-Download mit zwingender SHASUMS256.txt-Prüfung),
  die gebaute Frontend-Oberfläche (`dist/`), `scorebridge-desktop.mjs`,
  `Launch-ScoreBridgeOMR.ps1`, die Offline-OCR-Laufzeit (`tesseract.js` + `deu`/`eng`
  per `npm install --omit=dev --ignore-scripts`), `tessdata/`, Starter (`ScoreBridgeOMR.vbs`
  und `Start-ScoreBridgeOMR.cmd`), `manifest.sha256` sowie eine saubere Standard-Konfiguration
  (`data/runtime-config.json` ohne Build-Pfade), führt `--check` aus und erzeugt
  `dist-installer\ScoreBridgeOMR-Portable-v<Version>-win-x64.zip` samt `.sha256`.
#>
param(
  [string]$AppVersion = '2.0.0',
  [string]$NodeVersion = '22.14.0',
  [string]$RepoRoot = '',
  [string]$OutDir = ''
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if ([string]::IsNullOrWhiteSpace($RepoRoot)) {
  $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}
if ([string]::IsNullOrWhiteSpace($OutDir)) {
  $OutDir = Join-Path $RepoRoot 'dist-installer'
}

function Assert-HttpsUrl {
  param([string]$Url)
  $uri = [Uri]$Url
  if ($uri.Scheme -ne 'https') {
    throw "Unsichere Download-URL abgelehnt (nur HTTPS erlaubt): $Url"
  }
}

function Get-FileSha256 {
  param([string]$Path)
  return (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash.ToLowerInvariant()
}

function Assert-Sha256 {
  param([string]$Path, [string]$ExpectedHex, [string]$Label)
  if ([string]::IsNullOrWhiteSpace($ExpectedHex) -or $ExpectedHex -notmatch '^[a-fA-F0-9]{64}$') {
    throw "Fehlende oder ungültige SHA-256-Prüfsumme für $Label."
  }
  $actual = Get-FileSha256 -Path $Path
  $expected = $ExpectedHex.ToLowerInvariant()
  if ($actual -ne $expected) {
    Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    throw "SHA-256-Prüfung fehlgeschlagen für $Label (erwartet: $expected, erhalten: $actual)."
  }
  Write-Host "  [OK] SHA-256 bestätigt: $Label"
}

function Write-Utf8NoBom {
  param([string]$Path, [string]$Content)
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8NoBom)
}

$distSource = Join-Path $RepoRoot 'dist'
$distIndexSource = Join-Path $distSource 'index.html'
$serverBundleSource = Join-Path $RepoRoot 'dist-desktop\scorebridge-desktop.mjs'
$launcherPsSource = Join-Path $RepoRoot 'installer\windows\Launch-ScoreBridgeOMR.ps1'

if (-not (Test-Path -LiteralPath $distIndexSource)) {
  throw "Frontend-Build fehlt: '$distIndexSource'. Bitte zuerst 'npm run build:desktop' ausführen."
}
if (-not (Test-Path -LiteralPath $serverBundleSource)) {
  throw "Desktop-Server-Bundle fehlt: '$serverBundleSource'. Bitte zuerst 'npm run build:desktop' ausführen."
}
if (-not (Test-Path -LiteralPath $launcherPsSource)) {
  throw "Launcher-Skript fehlt: '$launcherPsSource'."
}

$stagingRoot = Join-Path $RepoRoot 'dist-portable'
$portableRoot = Join-Path $stagingRoot 'ScoreBridgeOMR'
$portableAppDir = Join-Path $portableRoot 'app'
$portableDataDir = Join-Path $portableRoot 'data'
$portableDistDir = Join-Path $portableAppDir 'dist'
$portableNodeDir = Join-Path $portableAppDir 'node'
$portableTessdataDir = Join-Path $portableAppDir 'tessdata'
$downloadTemp = Join-Path ([System.IO.Path]::GetTempPath()) ("scorebridge-portable-" + [Guid]::NewGuid().ToString('N'))

$prevAppDirEnv = $env:SCOREBRIDGE_APP_DIR
$prevDataDirEnv = $env:SCOREBRIDGE_DATA_DIR
$prevTessDirEnv = $env:SCOREBRIDGE_TESSDATA_DIR

try {
  if (Test-Path -LiteralPath $stagingRoot) {
    Remove-Item -LiteralPath $stagingRoot -Recurse -Force
  }
  New-Item -ItemType Directory -Path $downloadTemp -Force | Out-Null
  New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
  foreach ($d in @($portableRoot, $portableAppDir, $portableDataDir, $portableDistDir, $portableTessdataDir)) {
    New-Item -ItemType Directory -Path $d -Force | Out-Null
  }

  Write-Host '1/6 Copying desktop bundle and frontend assets...'
  Copy-Item -Path (Join-Path $distSource '*') -Destination $portableDistDir -Recurse -Force
  Copy-Item -LiteralPath $serverBundleSource -Destination (Join-Path $portableAppDir 'scorebridge-desktop.mjs') -Force
  Copy-Item -LiteralPath $launcherPsSource -Destination (Join-Path $portableAppDir 'Launch-ScoreBridgeOMR.ps1') -Force

  Write-Host '2/6 Creating portable launchers (ScoreBridgeOMR.vbs & Start-ScoreBridgeOMR.cmd)...'
  $vbsLines = @(
    'Set shell = CreateObject("WScript.Shell")'
    'Set fso = CreateObject("Scripting.FileSystemObject")'
    'rootDir = fso.GetParentFolderName(WScript.ScriptFullName)'
    'appDir = fso.BuildPath(rootDir, "app")'
    'psScript = fso.BuildPath(appDir, "Launch-ScoreBridgeOMR.ps1")'
    'cmd = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & psScript & """"'
    'shell.Run cmd, 0, False'
  )
  Write-Utf8NoBom -Path (Join-Path $portableRoot 'ScoreBridgeOMR.vbs') -Content (($vbsLines -join "`r`n") + "`r`n")

  $cmdLines = @(
    '@echo off'
    'setlocal'
    'set "APP_DIR=%~dp0app"'
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%\Launch-ScoreBridgeOMR.ps1"'
    'if errorlevel 1 ('
    '  echo.'
    '  echo ScoreBridge OMR could not be started. See error message above.'
    '  pause'
    ')'
  )
  Write-Utf8NoBom -Path (Join-Path $portableRoot 'Start-ScoreBridgeOMR.cmd') -Content (($cmdLines -join "`r`n") + "`r`n")

  Write-Host "3/6 Downloading portable Node.js v$NodeVersion (HTTPS + SHA-256 verification)..."
  $nodeZipName = "node-v$NodeVersion-win-x64.zip"
  $nodeZipUrl = "https://nodejs.org/dist/v$NodeVersion/$nodeZipName"
  $sumsUrl = "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt"
  Assert-HttpsUrl $nodeZipUrl
  Assert-HttpsUrl $sumsUrl

  $sumsFile = Join-Path $downloadTemp 'SHASUMS256.txt'
  $nodeZipPath = Join-Path $downloadTemp $nodeZipName
  Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsFile -UseBasicParsing
  Invoke-WebRequest -Uri $nodeZipUrl -OutFile $nodeZipPath -UseBasicParsing

  $matchLine = Get-Content -LiteralPath $sumsFile | Where-Object { $_ -match "\s+\*?$([Regex]::Escape($nodeZipName))$" } | Select-Object -First 1
  if (-not $matchLine) {
    throw "Kein SHA-256-Eintrag für $nodeZipName in SHASUMS256.txt gefunden."
  }
  $expectedNodeSha = ($matchLine -split '\s+')[0]
  Assert-Sha256 -Path $nodeZipPath -ExpectedHex $expectedNodeSha -Label $nodeZipName

  $nodeExtract = Join-Path $downloadTemp 'node-extract'
  Expand-Archive -LiteralPath $nodeZipPath -DestinationPath $nodeExtract -Force
  $innerNode = Get-ChildItem -LiteralPath $nodeExtract -Directory | Select-Object -First 1
  if (-not $innerNode) {
    throw 'Entpacktes Node.js-Archiv ist leer.'
  }
  Move-Item -LiteralPath $innerNode.FullName -Destination $portableNodeDir -Force
  $portableNodeExe = Join-Path $portableNodeDir 'node.exe'
  $portableNpmCmd = Join-Path $portableNodeDir 'npm.cmd'
  if (-not (Test-Path -LiteralPath $portableNodeExe) -or -not (Test-Path -LiteralPath $portableNpmCmd)) {
    throw 'Portables Node.js (node.exe / npm.cmd) fehlt nach dem Entpacken.'
  }

  Write-Host '4/6 Installing offline OCR runtime (tesseract.js + deu/eng)...'
  $pkgJson = @{
    name = 'scorebridge-omr-portable-runtime'
    private = $true
    version = $AppVersion
    type = 'module'
    dependencies = @{
      'tesseract.js' = '7.0.0'
      '@tesseract.js-data/deu' = '1.0.0'
      '@tesseract.js-data/eng' = '1.0.0'
    }
  } | ConvertTo-Json -Depth 4
  Write-Utf8NoBom -Path (Join-Path $portableAppDir 'package.json') -Content ($pkgJson + "`n")

  Push-Location -LiteralPath $portableAppDir
  try {
    & $portableNpmCmd install --omit=dev --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
      throw "npm install der OCR-Komponenten fehlgeschlagen (Exit $LASTEXITCODE)."
    }
  } finally {
    Pop-Location
  }

  foreach ($lang in @('deu', 'eng')) {
    $langSrc = Join-Path $portableAppDir "node_modules\@tesseract.js-data\$lang\4.0.0_best_int\$lang.traineddata.gz"
    if (-not (Test-Path -LiteralPath $langSrc)) {
      $langSrc = Join-Path $portableAppDir "node_modules\@tesseract.js-data\$lang\4.0.0\$lang.traineddata.gz"
    }
    if (-not (Test-Path -LiteralPath $langSrc)) {
      throw "Sprachdatei $lang.traineddata.gz fehlt nach der Installation."
    }
    Copy-Item -LiteralPath $langSrc -Destination (Join-Path $portableTessdataDir "$lang.traineddata.gz") -Force
  }

  Write-Host '5/6 Writing portable configuration, manifest.sha256, and running self-test...'
  $runtimeConfig = [ordered]@{
    uiLanguage = 'en'
  }
  Write-Utf8NoBom -Path (Join-Path $portableDataDir 'runtime-config.json') -Content (($runtimeConfig | ConvertTo-Json -Depth 2) + "`n")

  $portableBundle = Join-Path $portableAppDir 'scorebridge-desktop.mjs'
  $portableIndex = Join-Path $portableDistDir 'index.html'
  $manifestLines = @(
    '# ScoreBridge OMR Portable Integrity Manifest (SHA-256)'
    "$(Get-FileSha256 $portableBundle)  scorebridge-desktop.mjs"
    "$(Get-FileSha256 $portableIndex)  dist/index.html"
  )
  Write-Utf8NoBom -Path (Join-Path $portableAppDir 'manifest.sha256') -Content (($manifestLines -join "`n") + "`n")

  $env:SCOREBRIDGE_APP_DIR = $portableAppDir
  $env:SCOREBRIDGE_DATA_DIR = $portableDataDir
  $env:SCOREBRIDGE_TESSDATA_DIR = $portableTessdataDir
  $checkRaw = (& $portableNodeExe $portableBundle '--check' | Out-String).Trim()
  Write-Host "  [--check] $checkRaw"
  if ($LASTEXITCODE -ne 0) {
    throw "Portabler Selbsttest (--check) fehlgeschlagen (Exit $LASTEXITCODE)."
  }
  $checkJson = $checkRaw | ConvertFrom-Json
  if (-not ($checkJson.ok -and $checkJson.distReady -and $checkJson.tessdata.deu -and $checkJson.tessdata.eng -and $checkJson.integrity.ok)) {
    throw 'Portabler Selbsttest (--check) meldet fehlende Komponenten oder Integritätsfehler.'
  }

  $zipName = "ScoreBridgeOMR-Portable-v$AppVersion-win-x64.zip"
  $zipPath = Join-Path $OutDir $zipName
  $shaPath = "$zipPath.sha256"
  if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
  if (Test-Path -LiteralPath $shaPath) { Remove-Item -LiteralPath $shaPath -Force }

  Write-Host "6/6 Creating portable archive $zipName..."
  Compress-Archive -LiteralPath $portableRoot -DestinationPath $zipPath -CompressionLevel Optimal -Force
  $zipHash = Get-FileSha256 -Path $zipPath
  Write-Utf8NoBom -Path $shaPath -Content "$zipHash  $zipName`n"
  Write-Host "  [OK] Created: $zipPath"
  Write-Host "  [OK] SHA-256: $zipHash  $zipName"
} finally {
  $env:SCOREBRIDGE_APP_DIR = $prevAppDirEnv
  $env:SCOREBRIDGE_DATA_DIR = $prevDataDirEnv
  $env:SCOREBRIDGE_TESSDATA_DIR = $prevTessDirEnv
  if (Test-Path -LiteralPath $downloadTemp) {
    Remove-Item -LiteralPath $downloadTemp -Recurse -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $stagingRoot) {
    Remove-Item -LiteralPath $stagingRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}
