; Zusatz für den Installer (electron-builder, NSIS).
; Installieren: die alte Fassung mit Edge-Verknüpfungen (Inno Setup, %LOCALAPPDATA%\AYVO) still entfernen.
; Deinstallieren: Laufwerk „AYVO Drive“, gespeicherte Anmeldung und Autostart entfernen (nicht bei einem Update).
!macro customInstall
  IfFileExists "$LOCALAPPDATA\AYVO\unins000.exe" 0 +2
    ExecWait '"$LOCALAPPDATA\AYVO\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\AYVO.exe" --cleanup'
  ${endIf}
!macroend
