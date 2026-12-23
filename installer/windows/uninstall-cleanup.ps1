<#
.SYNOPSIS
  Räumt private Laufzeit- und Temp-Dateien von ScoreBridge OMR bei der Deinstallation auf.
#>
param(
  [string]$PluginDir = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'MuseScore4\Plugins\ScoreBridgeOMR'),
  [string]$RuntimeRoot = (Join-Path $env:LOCALAPPDATA 'ScoreBridgeOMR')
)

$ErrorActionPreference = 'SilentlyContinue'

foreach ($dir in @($RuntimeRoot, $PluginDir)) {
  if ($dir -and (Test-Path -LiteralPath $dir)) {
    Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
