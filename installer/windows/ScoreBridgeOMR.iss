; Inno Setup Script für ScoreBridge OMR (Windows, per-user ohne Admin-Rechte)
; Build: iscc installer\windows\ScoreBridgeOMR.iss

#define AppName "ScoreBridge OMR (MuseScore Offline-Plugin)"
#define AppVersion "1.0.1"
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
english.SetupScriptFailed=The component setup script failed (exit code %1).%n%nPlease check the log file:%n%2
german.SetupScriptFailed=Die Komponenten-Installation ist fehlgeschlagen (Exit-Code %1).%n%nBitte prüfe die Protokolldatei:%n%2

[Files]
Source: "..\..\dist-plugin\ScoreBridgeOMR.qml"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\dist-plugin\omr-bridge-cli.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "install-scorebridge.ps1"; DestDir: "{app}\setup"; Flags: ignoreversion
Source: "uninstall-cleanup.ps1"; DestDir: "{app}\setup"; Flags: ignoreversion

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

procedure CurStepChanged(CurStep: TSetupStep);
var
  Params: String;
  ResultCode: Integer;
  LogFile: String;
begin
  if CurStep = ssPostInstall then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('SetupStatusMsg');
    Params := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\setup\install-scorebridge.ps1') +
              '" -SourceDir "' + ExpandConstant('{app}') +
              '" -PluginDir "' + ExpandConstant('{app}') +
              '" -UiLanguage "' + GetUiLanguageCode('') + '"';
    LogFile := ExpandConstant('{localappdata}\ScoreBridgeOMR\install.log');
    if not Exec('powershell.exe', Params, '', SW_SHOW, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
    begin
      MsgBox(FmtMessage(CustomMessage('SetupScriptFailed'), [IntToStr(ResultCode), LogFile]), mbError, MB_OK);
    end;
  end;
end;
