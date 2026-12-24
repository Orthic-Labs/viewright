; ViewRight NSIS hooks — names and words for the shared document-preserving hooks, Start Menu shortcut, file-type icons.

!define RK_MAIN_EXE "viewright.exe"
!define RK_TEXT_PRESERVING "Preserving open ViewRight documents..."
!define RK_TEXT_PRESERVE_FAILED "ViewRight could not preserve its open documents, so setup stopped without replacing the installed app."
!define RK_TEXT_CLOSE_APP "Close ViewRight, then click Retry. Cancel leaves the installed app unchanged."
!define RK_TEXT_FILE_IN_USE "Windows still has ViewRight's program file in use. Wait a moment, then click Retry."
!include "${__FILEDIR__}\..\..\node_modules\@rightkit\release\templates\nsis-preserve-documents.nsh"

; Start Menu shortcut only — this is what Windows Search indexes. No desktop icon.
!macro RK_APP_POSTINSTALL
  Delete "$SMPROGRAMS\ViewRight.lnk"
  CreateShortcut "$SMPROGRAMS\ViewRight.lnk" "$INSTDIR\viewright.exe" "" "$INSTDIR\viewright.exe" 0

  ; Tauri registers every extension in a file-association group under the same
  ; class name. Override each class once so Explorer shows a format marker
  ; instead of reusing the application icon for every ViewRight document.
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Markdown Document\DefaultIcon" "" "$INSTDIR\viewright-markdown.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight MDX Document\DefaultIcon" "" "$INSTDIR\viewright-markdown.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Text and Code Document\DefaultIcon" "" "$INSTDIR\viewright-text.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight PDF Document\DefaultIcon" "" "$INSTDIR\viewright-pdf.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Word Document\DefaultIcon" "" "$INSTDIR\viewright-docx.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight HTML Document\DefaultIcon" "" "$INSTDIR\viewright-html.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Image Document\DefaultIcon" "" "$INSTDIR\viewright-image.ico,0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$SMPROGRAMS\ViewRight.lnk"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
