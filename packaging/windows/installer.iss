; Inno Setup script for the Gather Bible Windows installer.
; Installs for the current user only (no administrator rights needed).
#ifndef AppVersion
  #define AppVersion "2.20.0"
#endif

[Setup]
AppId={{8C5B6B2E-4E1B-4B5E-9C8E-6E1B2F4A7D31}
AppName=Gather Bible
AppVersion={#AppVersion}
AppPublisher=Friend Family Ministries
DefaultDirName={localappdata}\Programs\Gather Bible
DefaultGroupName=Gather Bible
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\dist
OutputBaseFilename=NAS-Bible-Reader-Windows-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\Gather Bible.exe
CloseApplications=force
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "..\..\dist\Gather Bible\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
; Before 2.20.0 the app was called NAS Bible Reader: an update over it removes the old program and shortcuts.
; (The same AppId means it upgrades in place, in the folder it was installed to.)
Type: files; Name: "{app}\NAS Bible Reader.exe"
Type: files; Name: "{group}\NAS Bible Reader.lnk"
Type: files; Name: "{userprograms}\NAS Bible Reader.lnk"
Type: files; Name: "{userprograms}\NAS Bible Reader\NAS Bible Reader.lnk"
Type: dirifempty; Name: "{userprograms}\NAS Bible Reader"
Type: files; Name: "{userdesktop}\NAS Bible Reader.lnk"

[Icons]
Name: "{group}\Gather Bible"; Filename: "{app}\Gather Bible.exe"
Name: "{userdesktop}\Gather Bible"; Filename: "{app}\Gather Bible.exe"; Tasks: desktopicon

[Run]
; Not skipped in silent mode, so the app reopens itself after an in-app update.
Filename: "{app}\Gather Bible.exe"; Description: "Open Gather Bible"; Flags: nowait postinstall

; Study data in %APPDATA%\NAS Bible Reader (its folder from before the rename) is kept when uninstalling.
