; AYVO Desktop-Installer (Inno Setup 6). Bauen: ISCC desktop\setup.iss  ->  desktop\dist\AYVO-Setup.exe
; Der Installer ist absichtlich dünn: Er legt nur sync.ps1 ab und startet es. Das Skript meldet sich mit Discord an,
; holt die erlaubten Apps vom Server und läuft bei jedem Windows-Start wieder. Neue Apps oder Änderungen brauchen keine neue .exe.
#define Base "https://team.ayvo-home.eu"

[Setup]
AppId={{6B8E2F4A-3C1D-4E7B-9A55-A10D35C70B01}
AppName=AYVO
AppVersion=1.0
AppPublisher=Ayvo
AppPublisherURL=https://ayvo-home.eu
DefaultDirName={localappdata}\AYVO
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
OutputDir=dist
OutputBaseFilename=AYVO-Setup
SetupIconFile=icons\team.ico
UninstallDisplayIcon={app}\team.ico
UninstallDisplayName=AYVO
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Messages]
WelcomeLabel2=Damit bekommst du die Ayvo-Apps für dein Team auf diesen PC: AYVO Team, AYVO Drive im Explorer und, je nach deinen Rechten, AYVO Developers und AYVO Akten.%n%nWährend der Installation öffnet sich der Browser für die Anmeldung mit Discord.
FinishedLabel=Die Ayvo-Apps findest du im Startmenü unter AYVO. Neue Apps und Updates kommen beim Windows-Start automatisch.

[Files]
Source: "sync.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "icons\team.ico"; DestDir: "{app}"; Flags: ignoreversion

[Registry]
; Bei jedem Windows-Start: Apps, Rechte, Schlüssel und das Skript selbst aktualisieren (conhost --headless: ohne Fenster)
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "AYVO"; ValueData: "conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""{app}\sync.ps1"""; Flags: uninsdeletevalue

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\sync.ps1"" -Remove"; Flags: runhidden waituntilterminated; RunOnceId: "AyvoRemove"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
procedure CurStepChanged(CurStep: TSetupStep);
var
  R: Integer;
begin
  if CurStep <> ssPostInstall then Exit;
  // Windows lässt im Netzlaufwerk sonst nur 50 MB pro Datei zu; der Drive erlaubt 2 GB. Braucht einmal Admin-Rechte,
  // wer ablehnt, hat den Drive trotzdem, nur mit dem kleineren Limit.
  WizardForm.StatusLabel.Caption := 'Windows für große Dateien im Drive vorbereiten ...';
  ShellExec('runas', 'powershell.exe',
    '-NoProfile -Command "reg add HKLM\SYSTEM\CurrentControlSet\Services\WebClient\Parameters /v FileSizeLimitInBytes /t REG_DWORD /d 4294967295 /f; sc.exe config WebClient start= auto; Restart-Service WebClient -Force"',
    '', SW_HIDE, ewWaitUntilTerminated, R);
  WizardForm.StatusLabel.Caption := 'Mit Discord anmelden: bitte im Browser bestätigen ...';
  Exec('powershell.exe', '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\sync.ps1') + '" -Setup -Base {#Base}',
    '', SW_HIDE, ewWaitUntilTerminated, R);
end;
