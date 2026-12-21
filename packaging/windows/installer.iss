; Inno Setup script for the NAS Bible Reader Windows installer.
; Installs for the current user only (no administrator rights needed).
#ifndef AppVersion
  #define AppVersion "2.17.0"
#endif

[Setup]
AppId={{8C5B6B2E-4E1B-4B5E-9C8E-6E1B2F4A7D31}
AppName=NAS Bible Reader
AppVersion={#AppVersion}
AppPublisher=NAS Bible Reader contributors
DefaultDirName={localappdata}\Programs\NAS Bible Reader
DefaultGroupName=NAS Bible Reader
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\dist
OutputBaseFilename=NAS-Bible-Reader-Windows-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\NAS Bible Reader.exe
CloseApplications=force
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "..\..\dist\NAS Bible Reader\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\NAS Bible Reader"; Filename: "{app}\NAS Bible Reader.exe"
Name: "{userdesktop}\NAS Bible Reader"; Filename: "{app}\NAS Bible Reader.exe"; Tasks: desktopicon

[Run]
; Not skipped in silent mode, so the app reopens itself after an in-app update.
Filename: "{app}\NAS Bible Reader.exe"; Description: "Open NAS Bible Reader"; Flags: nowait postinstall

; Study data in %APPDATA%\NAS Bible Reader is kept when uninstalling.
