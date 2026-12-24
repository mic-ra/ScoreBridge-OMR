; Inno Setup Script für ScoreBridge OMR Standalone Desktop App (Windows, per-user ohne Admin-Rechte)
; Build: iscc installer\windows\ScoreBridgeOMR.iss

#define AppName "ScoreBridge OMR"
#define AppVersion "2.0.0"
#define AppPublisher "ScoreBridge OMR"

[Setup]
AppId={{8F6A2E5C-4B19-4C7D-9A3E-71D5C0E2B411}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={localappdata}\ScoreBridgeOMR\app
DefaultGroupName={#AppName}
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

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[CustomMessages]
english.SetupStatusMsg=Installing Node.js, OCR language data (DE/EN), and user access rights...
german.SetupStatusMsg=Installiere Node.js, OCR-Sprachdaten (DE/EN) und Benutzer-Zugriffsrechte...
english.SetupScriptFailed=The component setup script failed (exit code %1).%n%nPlease check the log file:%n%2
german.SetupScriptFailed=Die Komponenten-Installation ist fehlgeschlagen (Exit-Code %1).%n%nBitte prüfe die Protokolldatei:%n%2
english.LaunchAppNow=Launch ScoreBridge OMR
german.LaunchAppNow=ScoreBridge OMR starten

[Files]
Source: "..\..\dist\*"; DestDir: "{app}\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\dist-desktop\scorebridge-desktop.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "Launch-ScoreBridgeOMR.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "Launch-ScoreBridgeOMR.vbs"; DestDir: "{app}"; Flags: ignoreversion
Source: "install-scorebridge.ps1"; DestDir: "{app}\setup"; Flags: ignoreversion
Source: "uninstall-cleanup.ps1"; DestDir: "{app}\setup"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "wscript.exe"; Parameters: """{app}\Launch-ScoreBridgeOMR.vbs"""; WorkingDir: "{app}"
Name: "{userdesktop}\{#AppName}"; Filename: "wscript.exe"; Parameters: """{app}\Launch-ScoreBridgeOMR.vbs"""; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "wscript.exe"; Parameters: """{app}\Launch-ScoreBridgeOMR.vbs"""; WorkingDir: "{app}"; Description: "{cm:LaunchAppNow}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\setup\uninstall-cleanup.ps1"" -AppDir ""{app}"""; \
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
              '" -AppDir "' + ExpandConstant('{app}') +
              '" -UiLanguage "' + GetUiLanguageCode('') + '"';
    LogFile := ExpandConstant('{localappdata}\ScoreBridgeOMR\install.log');
    if not Exec('powershell.exe', Params, '', SW_SHOW, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
    begin
      MsgBox(FmtMessage(CustomMessage('SetupScriptFailed'), [IntToStr(ResultCode), LogFile]), mbError, MB_OK);
    end;
  end;
end;
