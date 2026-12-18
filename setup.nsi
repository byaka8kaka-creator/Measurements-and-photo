Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
Name "Замеры и фото 1.0"
OutFile "dist/Measurements-1.0-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\MeasurementsAndPhoto"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "Замеры и фото"
VIAddVersionKey "FileVersion" "1.0.0"
VIAddVersionKey "FileDescription" "Установка приложения Замеры и фото"
VIAddVersionKey "LegalCopyright" "Measurements and Photo"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Measurements.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MeasurementsAndPhoto"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "Для работы требуется 64-разрядная Windows."
    Abort
  ${EndIf}
FunctionEnd
Section
  SetOutPath "$INSTDIR"
  File "build/Measurements.exe"
  File "Example.xlsx"
  File "README.md"
  File "build/Notices.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Замеры и фото"
  CreateShortcut "$SMPROGRAMS\Замеры и фото\Замеры и фото.lnk" "$INSTDIR\Measurements.exe"
  CreateShortcut "$SMPROGRAMS\Замеры и фото\Выбрать рабочую папку.lnk" "$INSTDIR\Measurements.exe" "-choose"
  CreateShortcut "$DESKTOP\Замеры и фото.lnk" "$INSTDIR\Measurements.exe"
  WriteRegStr HKCU "${APPKEY}" "DisplayName" "Замеры и фото"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\Measurements.exe"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  Delete "$SMPROGRAMS\Замеры и фото\Замеры и фото.lnk"
  Delete "$SMPROGRAMS\Замеры и фото\Выбрать рабочую папку.lnk"
  RMDir "$SMPROGRAMS\Замеры и фото"
  Delete "$DESKTOP\Замеры и фото.lnk"
  Delete "$INSTDIR\Measurements.exe"
  Delete "$INSTDIR\Notices.txt"
  Delete "$INSTDIR\Example.xlsx"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${APPKEY}"
SectionEnd
