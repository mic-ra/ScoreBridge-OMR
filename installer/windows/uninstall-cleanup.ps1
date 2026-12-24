<#
.SYNOPSIS
  Beendet laufende lokale ScoreBridge-Desktop-Prozesse und räumt App- sowie Laufzeitverzeichnisse auf.
#>
param(
  [string]$AppDir = (Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR\app'),
  [string]$RuntimeRoot = (Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR')
)

$ErrorActionPreference = 'SilentlyContinue'

try {
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.CommandLine -like '*scorebridge-desktop.mjs*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch {
  # Ignore CIM/WMI fallback issues
}

foreach ($dir in @($AppDir, $RuntimeRoot)) {
  if ($dir -and (Test-Path -LiteralPath $dir)) {
    Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
