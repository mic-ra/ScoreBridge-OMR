<#
.SYNOPSIS
  Gehärteter Windows-Installer für die ScoreBridge OMR Standalone Desktop App (ohne Admin-Rechte).
.DESCRIPTION
  Lädt bei Bedarf portables Node.js (mit offizieller SHASUMS256.txt-Prüfung) über HTTPS,
  installiert die Offline-OCR-Laufzeit (tesseract.js + deu/eng) mit --ignore-scripts,
  setzt benutzerexklusive Windows-ACLs per icacls, erkennt optional MuseScore, schreibt
  runtime-config.json und manifest.sha256 und führt abschließend `node.exe scorebridge-desktop.mjs --check` aus.
#>
param(
  [string]$AppDir = (Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR\app'),
  [string]$RuntimeRoot = (Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR'),
  [string]$NodeVersion = '22.14.0',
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
  & icacls.exe $Directory '/inheritance:r' '/grant:r' "*${currentSid}:(OI)(CI)F" '/grant:r' '*S-1-5-18:(OI)(CI)F' '/Q' | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "icacls konnte Verzeichnisrechte für '$Directory' nicht setzen (Exit $LASTEXITCODE)."
  }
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

function Find-InstalledMuseScore {
  $candidates = @(
    "${env:ProgramFiles}\MuseScore 4\bin\MuseScore4.exe",
    "${env:ProgramFiles}\MuseScore Studio 4\bin\MuseScore4.exe",
    "${env:ProgramFiles(x86)}\MuseScore 4\bin\MuseScore4.exe",
    "${env:ProgramFiles}\MuseScore 3\bin\MuseScore3.exe",
    "${env:ProgramFiles(x86)}\MuseScore 3\bin\MuseScore3.exe",
    (Join-Path $env:LOCALAPPDATA 'Programs\MuseScore 4\bin\MuseScore4.exe')
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) {
      return $c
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

  $dataDir = Join-Path $RuntimeRoot 'data'
  $exportsDir = Join-Path $dataDir 'exports'
  $tessdataDir = Join-Path $AppDir 'tessdata'
  $nodeDir = Join-Path $RuntimeRoot 'node'

  Write-Host (Msg '1/5 Creating private application directories...' '1/5 Erstelle private Programmverzeichnisse...')
  foreach ($d in @($AppDir, $RuntimeRoot, $dataDir, $exportsDir, $tessdataDir)) {
    New-Item -ItemType Directory -Path $d -Force | Out-Null
  }

  $serverBundle = Join-Path $AppDir 'scorebridge-desktop.mjs'
  $distIndex = Join-Path $AppDir 'dist\index.html'
  if (-not (Test-Path -LiteralPath $serverBundle) -or -not (Test-Path -LiteralPath $distIndex)) {
    throw "Desktop-Anwendungsdateien (scorebridge-desktop.mjs / dist\index.html) fehlen in '$AppDir'."
  }

  Write-Host (Msg '2/5 Checking/installing Node.js...' '2/5 Prüfe/installiere Node.js...')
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

  Write-Host (Msg '3/5 Installing OCR runtime & language data (German + English)...' '3/5 Installiere OCR-Laufzeit & Sprachdaten (Deutsch + Englisch)...')
  $npmCmd = Join-Path (Split-Path -Parent $nodeExe) 'npm.cmd'
  if (-not (Test-Path -LiteralPath $npmCmd)) {
    $npmCmdObj = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if ($npmCmdObj) { $npmCmd = $npmCmdObj.Source } else { throw 'npm.cmd wurde nicht gefunden.' }
  }

  $appPkgPath = Join-Path $AppDir 'package.json'
  if (-not (Test-Path -LiteralPath $appPkgPath)) {
    $pkgJson = @{
      name = 'scorebridge-omr-desktop-runtime'
      private = $true
      version = '2.0.0'
      type = 'module'
      dependencies = @{
        'tesseract.js' = '7.0.0'
        '@tesseract.js-data/deu' = '1.0.0'
        '@tesseract.js-data/eng' = '1.0.0'
      }
    } | ConvertTo-Json -Depth 4
    Write-Utf8NoBom -Path $appPkgPath -Content ($pkgJson + "`n")
  }

  Push-Location -LiteralPath $AppDir
  try {
    $lockFile = Join-Path $AppDir 'package-lock.json'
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
    $langSrc = Join-Path $AppDir "node_modules\@tesseract.js-data\$lang\4.0.0_best_int\$lang.traineddata.gz"
    if (-not (Test-Path -LiteralPath $langSrc)) {
      $langSrc = Join-Path $AppDir "node_modules\@tesseract.js-data\$lang\4.0.0\$lang.traineddata.gz"
    }
    if (-not (Test-Path -LiteralPath $langSrc)) {
      throw "Sprachdatei $lang.traineddata.gz fehlt nach der Installation."
    }
    Copy-Item -LiteralPath $langSrc -Destination (Join-Path $tessdataDir "$lang.traineddata.gz") -Force
  }

  Write-Host (Msg '4/5 Writing configuration, manifest & Windows ACLs...' '4/5 Schreibe Konfiguration, Manifest & Windows-Zugriffsrechte...')
  $msExe = Find-InstalledMuseScore
  $runtimeConfig = [ordered]@{
    uiLanguage = $UiLanguage
    tessdataDir = $tessdataDir.Replace('\', '/')
  }
  if ($msExe) {
    $runtimeConfig.musescorePath = $msExe
  }
  $runtimeConfigPath = Join-Path $dataDir 'runtime-config.json'
  Write-Utf8NoBom -Path $runtimeConfigPath -Content (($runtimeConfig | ConvertTo-Json -Depth 3) + "`n")

  $manifestLines = @(
    "# ScoreBridge OMR Standalone Integrity Manifest (SHA-256)"
    "$(Get-FileSha256 $serverBundle)  scorebridge-desktop.mjs"
    "$(Get-FileSha256 $distIndex)  dist/index.html"
  )
  Write-Utf8NoBom -Path (Join-Path $AppDir 'manifest.sha256') -Content (($manifestLines -join "`n") + "`n")

  Set-PrivateUserAcl -Directory $RuntimeRoot

  Write-Host (Msg '5/5 Running self-test...' '5/5 Führe Selbsttest aus...')
  $env:SCOREBRIDGE_APP_DIR = $AppDir
  $env:SCOREBRIDGE_DATA_DIR = $dataDir
  $env:SCOREBRIDGE_TESSDATA_DIR = $tessdataDir
  $checkOut = & $nodeExe $serverBundle '--check'
  Write-Host $checkOut
  if ($LASTEXITCODE -ne 0) {
    throw (Msg 'Self-test (--check) failed!' 'Selbsttest (--check) fehlgeschlagen!')
  }

  Write-Host ""
  Write-Host (Msg "Installation completed! Launch 'ScoreBridge OMR' from the Start Menu or Desktop shortcut." "Installation erfolgreich abgeschlossen! Starte 'ScoreBridge OMR' über das Startmenü oder die Desktop-Verknüpfung.")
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
