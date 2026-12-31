; ViewRight NSIS hooks — names and words for the shared document-preserving hooks, and its file-type icons.
; The Start Menu shortcut is the shared installer template's.

!define RK_MAIN_EXE "viewright.exe"
!define RK_TEXT_PRESERVING "Preserving open ViewRight documents..."
!define RK_TEXT_PRESERVE_FAILED "ViewRight could not preserve its open documents, so setup stopped without replacing the installed app."
!define RK_TEXT_CLOSE_APP "Close ViewRight, then click Retry. Cancel leaves the installed app unchanged."
!define RK_TEXT_FILE_IN_USE "Windows still has ViewRight's program file in use. Wait a moment, then click Retry."
!include "$%RIGHT_PACKAGE_TEMPLATES%\nsis-preserve-documents.nsh"
!include "$%RIGHT_PACKAGE_TEMPLATES%\nsis-file-type-icons.nsh"

; Setup up to 0.1.170 took over .cmd and .bat, so a double-click opened the script here instead of running it.
; Setup writes per user: put back the choice it saved, or remove its own so Windows' own type applies again.
!macro VR_RELEASE_SCRIPT_TYPE EXT
  Push $R0
  Push $R1
  ReadRegStr $R0 HKCU "Software\Classes\.${EXT}" ""
  ReadRegStr $R1 HKCU "Software\Classes\.${EXT}" "ViewRight Text and Code Document_backup"
  ${If} $R0 == "ViewRight Text and Code Document"
    ${If} $R1 == ""
    ${OrIf} $R1 == $R0
      DeleteRegValue HKCU "Software\Classes\.${EXT}" ""
    ${Else}
      WriteRegStr HKCU "Software\Classes\.${EXT}" "" "$R1"
    ${EndIf}
  ${EndIf}
  DeleteRegValue HKCU "Software\Classes\.${EXT}" "ViewRight Text and Code Document_backup"
  Pop $R1
  Pop $R0
!macroend

!macro RK_APP_POSTINSTALL
  !insertmacro VR_RELEASE_SCRIPT_TYPE "cmd"
  !insertmacro VR_RELEASE_SCRIPT_TYPE "bat"
  !insertmacro RK_FILE_TYPE_ICON "ViewRight Markdown Document" "viewright-markdown.ico"
  !insertmacro RK_FILE_TYPE_ICON "ViewRight MDX Document" "viewright-markdown.ico"
  !insertmacro RK_FILE_TYPE_ICON "ViewRight Text and Code Document" "viewright-text.ico"
  !insertmacro RK_FILE_TYPE_ICON "ViewRight PDF Document" "viewright-pdf.ico"
  !insertmacro RK_FILE_TYPE_ICON "ViewRight Word Document" "viewright-docx.ico"
  !insertmacro RK_FILE_TYPE_ICON "ViewRight HTML Document" "viewright-html.ico"
  !insertmacro RK_FILE_TYPE_ICON "ViewRight Image Document" "viewright-image.ico"
  !insertmacro RK_APPEND_USER_PATH "$INSTDIR"
  !insertmacro RK_BROADCAST_ENVIRONMENT
  !insertmacro RK_REFRESH_SHELL_ICONS
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro RK_REMOVE_USER_PATH_DIR "$INSTDIR"
  !insertmacro RK_BROADCAST_ENVIRONMENT
  !insertmacro RK_REFRESH_SHELL_ICONS
!macroend
