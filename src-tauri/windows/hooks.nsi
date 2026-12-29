; ViewRight NSIS hooks — names and words for the shared document-preserving hooks, and its file-type icons.
; The Start Menu shortcut is the shared installer template's.

!define RK_MAIN_EXE "viewright.exe"
!define RK_TEXT_PRESERVING "Preserving open ViewRight documents..."
!define RK_TEXT_PRESERVE_FAILED "ViewRight could not preserve its open documents, so setup stopped without replacing the installed app."
!define RK_TEXT_CLOSE_APP "Close ViewRight, then click Retry. Cancel leaves the installed app unchanged."
!define RK_TEXT_FILE_IN_USE "Windows still has ViewRight's program file in use. Wait a moment, then click Retry."
!include "$%RIGHT_PACKAGE_TEMPLATES%\nsis-preserve-documents.nsh"
!include "$%RIGHT_PACKAGE_TEMPLATES%\nsis-file-type-icons.nsh"

!macro RK_APP_POSTINSTALL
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
