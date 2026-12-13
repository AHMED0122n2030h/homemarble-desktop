Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
; defines passed on the command line: ARCH (x64|ia32), SRC (unpacked dir), OUT (file), VER
Name "Home Marble"
OutFile "${OUT}"
RequestExecutionLevel admin
SetCompressor /SOLID zlib
!if "${ARCH}" == "x64"
  InstallDir "$PROGRAMFILES64\Home Marble"
!else
  InstallDir "$PROGRAMFILES32\Home Marble"
!endif
InstallDirRegKey HKLM "Software\HomeMarble\Desktop" "InstallDir"
VIProductVersion "${VER}.0"
VIAddVersionKey "ProductName" "Home Marble"
VIAddVersionKey "CompanyName" "Home Marble"
VIAddVersionKey "FileDescription" "Home Marble Setup (${ARCH})"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "ProductVersion" "${VER}"
!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\HomeMarble.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Run Home Marble"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "English"

Function .onInit
!if "${ARCH}" == "x64"
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "This installer is for 64-bit Windows. Use the 32-bit (ia32) installer on this PC."
    Abort
  ${EndIf}
  SetRegView 64
!endif
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  File "build\icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Home Marble"
  CreateShortCut "$SMPROGRAMS\Home Marble\Home Marble.lnk" "$INSTDIR\HomeMarble.exe" "" "$INSTDIR\HomeMarble.exe" 0
  CreateShortCut "$SMPROGRAMS\Home Marble\Uninstall.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\Home Marble.lnk" "$INSTDIR\HomeMarble.exe" "" "$INSTDIR\HomeMarble.exe" 0
  WriteRegStr HKLM "Software\HomeMarble\Desktop" "InstallDir" "$INSTDIR"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "DisplayName" "Home Marble"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "DisplayVersion" "${VER}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "Publisher" "Home Marble"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "DisplayIcon" "$INSTDIR\HomeMarble.exe"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "NoModify" 1
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop" "NoRepair" 1
SectionEnd

Function un.onInit
!if "${ARCH}" == "x64"
  SetRegView 64
!endif
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\Home Marble.lnk"
  RMDir /r "$SMPROGRAMS\Home Marble"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\HomeMarbleDesktop"
  DeleteRegKey HKLM "Software\HomeMarble"
SectionEnd
