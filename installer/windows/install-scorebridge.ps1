<#
.SYNOPSIS
  Gehärteter Windows-Installer für ScoreBridge OMR (lokales MuseScore-Plugin, ohne Admin-Rechte).
.DESCRIPTION
  Lädt bei Bedarf portables Node.js (mit official SHASUMS256.txt-Prüfung), Poppler (pdftoppm.exe)
  sowie die Offline-OCR-Laufzeit (tesseract.js) samt Deutsch- und Englisch-Sprachdaten über HTTPS,
  setzt strenge Benutzer-ACLs per icacls, schreibt runtime-config.json und manifest.sha256 und führt
  abschließend `node.exe omr-bridge-cli.mjs --check` aus.
#>
param(
  [string]$SourceDir = $PSScriptRoot,
  [string]$PluginDir = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'MuseScore4\Plugins\ScoreBridgeOMR'),
  [string]$RuntimeRoot = (Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR'),
  [string]$NodeVersion = '22.14.0',
  [string]$PopplerReleaseTag = 'v24.08.0-0',
  [string]$PopplerSha256 = '',
  [ValidateSet('deu+eng', 'deu', 'eng')]
  [string]$DefaultLyricLang = 'deu+eng',
  [ValidateSet('en', 'de')]
  [string]$UiLanguage = 'en'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Msg {
  param([string]$En, [string]$De)
  if ($UiLanguage -eq 'de') { return $De }
  return $En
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

function Set-PrivateUserAcl {
  param([string]$Directory)
  if (-not (Test-Path -LiteralPath $Directory)) {
    New-Item -ItemType Directory -Path $Directory -Force | Out-Null
  }
  $currentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  # Step 1: Lock down the directory itself ONLY (no /T here: combining /inheritance:r + (OI)(CI) + /T strips ACEs from child files!).
  & icacls.exe $Directory '/inheritance:r' '/grant:r' "*${currentSid}:(OI)(CI)F" '/grant:r' '*S-1-5-18:(OI)(CI)F' '/Q' | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "icacls konnte Verzeichnisrechte für '$Directory' nicht setzen (Exit $LASTEXITCODE)."
  }
  # Step 2: Reset all child items so files and subfolders cleanly inherit Full Control for current user and SYSTEM only.
  $children = Get-ChildItem -LiteralPath $Directory -Force -ErrorAction SilentlyContinue
  foreach ($child in $children) {
    & icacls.exe $child.FullName '/reset' '/T' '/C' '/Q' | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "icacls konnte Dateirechte für '$($child.FullName)' nicht zurücksetzen (Exit $LASTEXITCODE)."
    }
  }
}

function Find-ExistingNode {
  $portable = Join-Path $RuntimeRoot 'node\node.exe'
  if (Test-Path -LiteralPath $portable) { return $portable }
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) {
    try {
      $verRaw = (& $cmd.Source -p "process.versions.node.split('.')[0]").Trim()
      if ([int]$verRaw -ge 20) {
        $norm = $cmd.Source.Replace('\', '/').ToLowerInvariant()
        if ($norm -notmatch '/(downloads|temp|tmp)/') {
          return $cmd.Source
        }
      }
    } catch {
      # Portables Node laden
    }
  }
  return $null
}

$stagingDir = Join-Path ([System.IO.Path]::GetTempPath()) ("scorebridge-setup-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stagingDir -Force | Out-Null
New-Item -ItemType Directory -Path $RuntimeRoot -Force | Out-Null
$logPath = Join-Path $RuntimeRoot 'install.log'
$transcriptStarted = $false
$exitCode = 0

try {
  try {
    Start-Transcript -LiteralPath $logPath -Append -Force | Out-Null
    $transcriptStarted = $true
  } catch {
    # Continue even if transcript cannot be opened
  }
  $tempRoot = Join-Path $RuntimeRoot 'tmp'
  $tessdataDir = Join-Path $PluginDir 'tessdata'
  $nodeDir = Join-Path $RuntimeRoot 'node'
  $popplerDir = Join-Path $RuntimeRoot 'poppler'

  Write-Host (Msg '1/6 Creating private directories...' '1/6 Erstelle private Verzeichnisse...')
  foreach ($d in @($PluginDir, $RuntimeRoot, $tempRoot, $tessdataDir)) {
    New-Item -ItemType Directory -Path $d -Force | Out-Null
  }

  Write-Host (Msg '2/6 Copying plugin files...' '2/6 Kopiere Plugin-Dateien...')
  $qmlSrc = Join-Path $SourceDir 'ScoreBridgeOMR.qml'
  $cliSrc = Join-Path $SourceDir 'omr-bridge-cli.mjs'
  $qmlDst = Join-Path $PluginDir 'ScoreBridgeOMR.qml'
  $cliDst = Join-Path $PluginDir 'omr-bridge-cli.mjs'
  if (-not (Test-Path -LiteralPath $qmlSrc) -or -not (Test-Path -LiteralPath $cliSrc)) {
    throw "ScoreBridgeOMR.qml oder omr-bridge-cli.mjs fehlt in '$SourceDir'."
  }
  if ([System.IO.Path]::GetFullPath($qmlSrc) -ne [System.IO.Path]::GetFullPath($qmlDst)) {
    Copy-Item -LiteralPath $qmlSrc -Destination $qmlDst -Force
  }
  if ([System.IO.Path]::GetFullPath($cliSrc) -ne [System.IO.Path]::GetFullPath($cliDst)) {
    Copy-Item -LiteralPath $cliSrc -Destination $cliDst -Force
  }

  Write-Host (Msg '3/6 Checking/installing Node.js...' '3/6 Prüfe/installiere Node.js...')
  $nodeExe = Find-ExistingNode
  if (-not $nodeExe) {
    $nodeZipName = "node-v$NodeVersion-win-x64.zip"
    $nodeZipUrl = "https://nodejs.org/dist/v$NodeVersion/$nodeZipName"
    $sumsUrl = "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt"
    Assert-HttpsUrl $nodeZipUrl
    Assert-HttpsUrl $sumsUrl

    $sumsFile = Join-Path $stagingDir 'SHASUMS256.txt'
    $nodeZipPath = Join-Path $stagingDir $nodeZipName
    Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsFile -UseBasicParsing
    Invoke-WebRequest -Uri $nodeZipUrl -OutFile $nodeZipPath -UseBasicParsing

    $matchLine = Get-Content -LiteralPath $sumsFile | Where-Object { $_ -match "\s+\*?$([Regex]::Escape($nodeZipName))$" } | Select-Object -First 1
    if (-not $matchLine) {
      throw "Kein SHA-256-Eintrag für $nodeZipName in SHASUMS256.txt gefunden."
    }
    $expectedNodeSha = ($matchLine -split '\s+')[0]
    Assert-Sha256 -Path $nodeZipPath -ExpectedHex $expectedNodeSha -Label $nodeZipName

    $nodeExtract = Join-Path $stagingDir 'node-extract'
    Expand-Archive -LiteralPath $nodeZipPath -DestinationPath $nodeExtract -Force
    $innerNode = Get-ChildItem -LiteralPath $nodeExtract -Directory | Select-Object -First 1
    if (-not $innerNode) { throw 'Entpacktes Node.js-Archiv ist leer.' }
    if (Test-Path -LiteralPath $nodeDir) { Remove-Item -LiteralPath $nodeDir -Recurse -Force }
    Move-Item -LiteralPath $innerNode.FullName -Destination $nodeDir -Force
    $nodeExe = Join-Path $nodeDir 'node.exe'
  }
  Write-Host "  [OK] Node.js: $nodeExe"

  Write-Host (Msg '4/6 Checking/installing Poppler (pdftoppm.exe)...' '4/6 Prüfe/installiere Poppler (pdftoppm.exe)...')
  $popplerExe = Get-ChildItem -LiteralPath $popplerDir -Recurse -Filter 'pdftoppm.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $popplerExe) {
    $apiUrl = "https://api.github.com/repos/oschwartz10612/poppler-windows/releases/tags/$PopplerReleaseTag"
    Assert-HttpsUrl $apiUrl
    $release = Invoke-RestMethod -Uri $apiUrl -Headers @{ 'User-Agent' = 'ScoreBridgeOMR-Installer' } -UseBasicParsing
    $asset = $release.assets | Where-Object { $_.name -like 'Release-*.zip' } | Select-Object -First 1
    if (-not $asset) {
      throw "Kein Windows-ZIP-Asset in Poppler-Release $PopplerReleaseTag gefunden."
    }

    $expectedPopplerSha = $PopplerSha256
    if ([string]::IsNullOrWhiteSpace($expectedPopplerSha) -and $asset.PSObject.Properties['digest'] -and $asset.digest -match '^sha256:([a-fA-F0-9]{64})$') {
      $expectedPopplerSha = $Matches[1]
    }
    if ([string]::IsNullOrWhiteSpace($expectedPopplerSha)) {
      # Older release tags (e.g. 2024) predate GitHub asset digests; fall back to latest release over HTTPS (still requires verified SHA-256 digest).
      Write-Host (Msg "  No SHA-256 digest on $PopplerReleaseTag; checking latest release..." "  Keine SHA-256-Prüfsumme bei $PopplerReleaseTag hinterlegt; prüfe neuestes Release...")
      $latestApiUrl = 'https://api.github.com/repos/oschwartz10612/poppler-windows/releases/latest'
      Assert-HttpsUrl $latestApiUrl
      $latestRelease = Invoke-RestMethod -Uri $latestApiUrl -Headers @{ 'User-Agent' = 'ScoreBridgeOMR-Installer' } -UseBasicParsing
      $latestAsset = $latestRelease.assets | Where-Object { $_.name -like 'Release-*.zip' } | Select-Object -First 1
      if ($latestAsset -and $latestAsset.PSObject.Properties['digest'] -and $latestAsset.digest -match '^sha256:([a-fA-F0-9]{64})$') {
        $asset = $latestAsset
        $expectedPopplerSha = $Matches[1]
      }
    }
    if ([string]::IsNullOrWhiteSpace($expectedPopplerSha)) {
      throw (Msg "No SHA-256 checksum available for $($asset.name). Pass -PopplerSha256 explicitly." "Keine SHA-256-Prüfsumme für $($asset.name) verfügbar. Bitte -PopplerSha256 angeben.")
    }

    Assert-HttpsUrl $asset.browser_download_url
    $popplerZipPath = Join-Path $stagingDir $asset.name
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $popplerZipPath -UseBasicParsing
    Assert-Sha256 -Path $popplerZipPath -ExpectedHex $expectedPopplerSha -Label $asset.name

    if (Test-Path -LiteralPath $popplerDir) { Remove-Item -LiteralPath $popplerDir -Recurse -Force }
    Expand-Archive -LiteralPath $popplerZipPath -DestinationPath $popplerDir -Force
    $popplerExe = Get-ChildItem -LiteralPath $popplerDir -Recurse -Filter 'pdftoppm.exe' | Select-Object -First 1
  }
  if (-not $popplerExe) {
    throw 'pdftoppm.exe wurde nach dem Entpacken von Poppler nicht gefunden.'
  }
  $popplerExePath = if ($popplerExe -is [string]) { $popplerExe } else { $popplerExe.FullName }
  Write-Host "  [OK] Poppler: $popplerExePath"

  Write-Host (Msg '5/6 Installing OCR runtime & language data (German + English)...' '5/6 Installiere OCR-Laufzeit & Sprachdaten (Deutsch + Englisch)...')
  $npmCmd = Join-Path (Split-Path -Parent $nodeExe) 'npm.cmd'
  if (-not (Test-Path -LiteralPath $npmCmd)) {
    $npmCmdObj = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if ($npmCmdObj) { $npmCmd = $npmCmdObj.Source } else { throw 'npm.cmd wurde nicht gefunden.' }
  }

  $pluginPkgPath = Join-Path $PluginDir 'package.json'
  if (-not (Test-Path -LiteralPath $pluginPkgPath)) {
    $pkgJson = @{
      name = 'scorebridge-omr-plugin-runtime'
      private = $true
      version = '1.0.1'
      type = 'module'
      dependencies = @{
        'tesseract.js' = '7.0.0'
        '@tesseract.js-data/deu' = '1.0.0'
        '@tesseract.js-data/eng' = '1.0.0'
      }
    } | ConvertTo-Json -Depth 4
    Write-Utf8NoBom -Path $pluginPkgPath -Content ($pkgJson + "`n")
  }

  Push-Location -LiteralPath $PluginDir
  try {
    $lockFile = Join-Path $PluginDir 'package-lock.json'
    if (Test-Path -LiteralPath $lockFile) {
      & $npmCmd ci --omit=dev --ignore-scripts --no-audit --no-fund
    } else {
      & $npmCmd install --omit=dev --ignore-scripts --no-audit --no-fund
    }
    if ($LASTEXITCODE -ne 0) {
      throw "npm-Installation der OCR-Komponenten fehlgeschlagen (Exit $LASTEXITCODE)."
    }
  } finally {
    Pop-Location
  }

  foreach ($lang in @('deu', 'eng')) {
    $langSrc = Join-Path $PluginDir "node_modules\@tesseract.js-data\$lang\4.0.0_best_int\$lang.traineddata.gz"
    if (-not (Test-Path -LiteralPath $langSrc)) {
      $langSrc = Join-Path $PluginDir "node_modules\@tesseract.js-data\$lang\4.0.0\$lang.traineddata.gz"
    }
    if (-not (Test-Path -LiteralPath $langSrc)) {
      throw "Sprachdatei $lang.traineddata.gz fehlt nach der Installation."
    }
    Copy-Item -LiteralPath $langSrc -Destination (Join-Path $tessdataDir "$lang.traineddata.gz") -Force
  }

  Write-Host (Msg '6/6 Writing runtime-config.json, manifest.sha256 & applying Windows user ACLs...' '6/6 Schreibe runtime-config.json, manifest.sha256 & setze Windows-Benutzer-ACLs...')
  $runtimeConfig = [ordered]@{
    nodePath = $nodeExe.Replace('\', '/')
    popplerPath = $popplerExePath.Replace('\', '/')
    tessdataDir = $tessdataDir.Replace('\', '/')
    tempRoot = $tempRoot.Replace('\', '/')
    defaultLyricLang = $DefaultLyricLang
    uiLanguage = $UiLanguage
  }
  $runtimeConfigPath = Join-Path $PluginDir 'runtime-config.json'
  Write-Utf8NoBom -Path $runtimeConfigPath -Content (($runtimeConfig | ConvertTo-Json -Depth 3) + "`n")

  # Note: runtime-config.json is user-editable (e.g. UI language in Settings), so only immutable code files are hashed.
  $manifestLines = @(
    "# ScoreBridge OMR Integrity Manifest (SHA-256)"
    "$(Get-FileSha256 (Join-Path $PluginDir 'ScoreBridgeOMR.qml'))  ScoreBridgeOMR.qml"
    "$(Get-FileSha256 (Join-Path $PluginDir 'omr-bridge-cli.mjs'))  omr-bridge-cli.mjs"
  )
  Write-Utf8NoBom -Path (Join-Path $PluginDir 'manifest.sha256') -Content (($manifestLines -join "`n") + "`n")

  Set-PrivateUserAcl -Directory $PluginDir
  Set-PrivateUserAcl -Directory $RuntimeRoot
  Set-PrivateUserAcl -Directory $tempRoot

  Write-Host (Msg 'Running self-test...' 'Führe Selbsttest aus...')
  $checkOut = & $nodeExe (Join-Path $PluginDir 'omr-bridge-cli.mjs') '--check'
  Write-Host $checkOut
  if ($LASTEXITCODE -ne 0) {
    throw (Msg 'Self-test (--check) failed!' 'Selbsttest (--check) fehlgeschlagen!')
  }

  Write-Host ""
  Write-Host (Msg "Installation completed! Enable 'ScoreBridge OMR (Offline)' in MuseScore -> Plugins -> Plugin Manager." "Installation erfolgreich abgeschlossen! Aktiviere 'ScoreBridge OMR (Offline)' in MuseScore -> Plugins -> Plugin-Verwaltung.")
} catch {
  $exitCode = 1
  Write-Host ""
  Write-Host ((Msg 'ERROR: ' 'FEHLER: ') + $_.Exception.Message) -ForegroundColor Red
  Write-Host ((Msg 'Log file: ' 'Protokolldatei: ') + $logPath) -ForegroundColor Yellow
} finally {
  if ($transcriptStarted) {
    try { Stop-Transcript | Out-Null } catch { }
  }
  if (Test-Path -LiteralPath $stagingDir) {
    Remove-Item -LiteralPath $stagingDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
exit $exitCode
