; ViewRight NSIS installer hooks — ensure Start Menu + Desktop shortcuts exist.
; Tauri 2.11's currentUser NSIS install did not create a Start Menu entry; create it explicitly.

; Start Menu shortcut only — this is what Windows Search indexes so ViewRight
; shows up when you search "ViewRight" in Start. No desktop icon.

!macro NSIS_HOOK_POSTINSTALL
  Delete "$SMPROGRAMS\ViewRight.lnk"
  CreateShortcut "$SMPROGRAMS\ViewRight.lnk" "$INSTDIR\viewright.exe" "" "$INSTDIR\viewright.exe" 0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$SMPROGRAMS\ViewRight.lnk"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
