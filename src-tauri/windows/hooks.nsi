; ViewRight NSIS installer hooks — ensure Start Menu + Desktop shortcuts exist.
; Tauri 2.11's currentUser NSIS install did not create a Start Menu entry; create it explicitly.

; Start Menu shortcut only — this is what Windows Search indexes so ViewRight
; shows up when you search "ViewRight" in Start. No desktop icon.

!macro NSIS_HOOK_POSTINSTALL
  CreateShortcut "$SMPROGRAMS\ViewRight.lnk" "$INSTDIR\viewright.exe" "" "$INSTDIR\viewright.exe" 0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$SMPROGRAMS\ViewRight.lnk"
!macroend
