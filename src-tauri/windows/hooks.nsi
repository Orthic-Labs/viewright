; ReadRight NSIS installer hooks — ensure Start Menu + Desktop shortcuts exist.
; Tauri 2.11's currentUser NSIS install did not create a Start Menu entry; create it explicitly.

; Start Menu shortcut only — this is what Windows Search indexes so ReadRight
; shows up when you search "ReadRight" in Start. No desktop icon.

!macro NSIS_HOOK_POSTINSTALL
  CreateShortcut "$SMPROGRAMS\ReadRight.lnk" "$INSTDIR\readright.exe" "" "$INSTDIR\readright.exe" 0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$SMPROGRAMS\ReadRight.lnk"
!macroend
