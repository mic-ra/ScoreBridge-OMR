; Inno Setup Script für ScoreBridge OMR (Windows, per-user ohne Admin-Rechte)
; Build: iscc installer\windows\ScoreBridgeOMR.iss

#define AppName "ScoreBridge OMR (MuseScore Offline-Plugin)"
#define AppVersion "1.0.0"
#define AppPublisher "ScoreBridge OMR"

[Setup]
AppId={{8F6A2E5C-4B19-4C7D-9A3E-71D5C0E2B411}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={userdocs}\MuseScore4\Plugins\ScoreBridgeOMR
DisableProgramGroupPage=yes
ShowLanguageDialog=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\dist-installer
OutputBaseFilename=ScoreBridgeOMR-Setup-v{#AppVersion}-x64
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "german"; MessagesFile: "compiler:Languages\German.isl"

[CustomMessages]
english.SetupStatusMsg=Installing Node.js, Poppler, OCR language data (DE/EN), and user access rights...
german.SetupStatusMsg=Installiere Node.js, Poppler, OCR-Sprachdaten (DE/EN) und Benutzer-Zugriffsrechte...

[Files]
Source: "..\..\dist-plugin\ScoreBridgeOMR.qml"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\dist-plugin\omr-bridge-cli.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "install-scorebridge.ps1"; DestDir: "{app}\setup"; Flags: ignoreversion
Source: "uninstall-cleanup.ps1"; DestDir: "{app}\setup"; Flags: ignoreversion

[Run]
Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\setup\install-scorebridge.ps1"" -SourceDir ""{app}"" -PluginDir ""{app}"" -UiLanguage ""{code:GetUiLanguageCode}"""; \
  StatusMsg: "{cm:SetupStatusMsg}"; \
  Flags: waituntilterminated

[UninstallRun]
Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\setup\uninstall-cleanup.ps1"" -PluginDir ""{app}"""; \
  Flags: runhidden waituntilterminated; RunOnceId: "ScoreBridgeOMRCleanup"

[Code]
function GetUiLanguageCode(Param: String): String;
begin
  if ActiveLanguage() = 'german' then
    Result := 'de'
  else
    Result := 'en';
end;
