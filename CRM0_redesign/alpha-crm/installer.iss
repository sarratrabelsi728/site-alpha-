; Inno Setup 6 script  -  https://jrsoftware.org/isinfo.php
; Build with build.bat (or open this file in Inno Setup and press Compile)

#define AppName    "Alpha CRM"
#define AppExe     "AlphaCRM.exe"
#define AppVersion "1.0.0"

[Setup]
; Keep this GUID the same in every version: it lets a new installer upgrade the old one in place.
AppId={{E375019E-27D8-4749-B486-B3BDE4160B7D}
AppName={#AppName}
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\AlphaCRM
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=installer_output
OutputBaseFilename=AlphaCRM-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\{#AppExe}

[Languages]
Name: "french";  MessagesFile: "compiler:Languages\French.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "dist\AlphaCRM\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
; Desktop icon: opens Alpha CRM (starts it first if it is not running)
Name: "{userdesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon
; Starts the server silently every time the customer logs in to Windows
Name: "{userstartup}\{#AppName}"; Filename: "{app}\{#AppExe}"; Parameters: "--no-browser"

[Run]
Filename: "{app}\{#AppExe}"; Description: "{#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM {#AppExe}"; Flags: runhidden; RunOnceId: "StopAlphaCRM"

[Code]
// Stop a running copy before installing/upgrading so its files can be replaced.
// The customer's DATA (in %APPDATA%\AlphaCRM) is never touched by install, upgrade or uninstall.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM {#AppExe}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := '';
end;
