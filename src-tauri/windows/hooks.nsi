; ViewRight NSIS hooks — automatic dirty-state recovery, executable rollback, Start Menu shortcut.

Var ViewRightSetupResume

Function ViewRightRestoreInstallerBackup
  IfFileExists "$INSTDIR\viewright.exe.install-backup" 0 viewright_restore_done
  Delete "$INSTDIR\viewright.exe"
  Rename "$INSTDIR\viewright.exe.install-backup" "$INSTDIR\viewright.exe"
viewright_restore_done:
FunctionEnd

Function ViewRightResumeAfterSetup
  StrCmp $ViewRightSetupResume "1" 0 viewright_resume_done
  StrCpy $ViewRightSetupResume "0"
  IfFileExists "$INSTDIR\viewright.exe" 0 viewright_resume_done
  Exec '"$INSTDIR\viewright.exe" --restore-setup'
viewright_resume_done:
FunctionEnd

Function .onInstFailed
  Call ViewRightRestoreInstallerBackup
  Call ViewRightResumeAfterSetup
FunctionEnd

!define MUI_CUSTOMFUNCTION_ABORT ViewRightOnUserAbort
Function ViewRightOnUserAbort
  Call ViewRightRestoreInstallerBackup
  Call ViewRightResumeAfterSetup
FunctionEnd

!macroundef CheckIfAppIsRunning
!macro CheckIfAppIsRunning executableName productName
  !define ViewRightSetupGateId ${__LINE__}

  viewright_process_check_${ViewRightSetupGateId}:
    !if "${INSTALLMODE}" == "currentUser"
      nsis_tauri_utils::FindProcessCurrentUser "${executableName}"
    !else
      nsis_tauri_utils::FindProcess "${executableName}"
    !endif
    Pop $R0
    StrCmp $R0 "0" viewright_process_running_${ViewRightSetupGateId} viewright_lock_check_${ViewRightSetupGateId}

  viewright_process_running_${ViewRightSetupGateId}:
    ; Uninstall is deliberately not an update: never snapshot-and-relaunch an app being removed.
    !ifdef __UNINSTALL__
      Goto viewright_uninstall_wait_${ViewRightSetupGateId}
    !else
      IfSilent viewright_setup_cancel_${ViewRightSetupGateId} 0
      StrCpy $ViewRightSetupResume "1"
      DetailPrint "Preserving open ViewRight documents..."
      Exec '"$INSTDIR\${executableName}" --prepare-setup'
      StrCpy $R2 0
    !endif

  viewright_process_wait_${ViewRightSetupGateId}:
    Sleep 250
    !if "${INSTALLMODE}" == "currentUser"
      nsis_tauri_utils::FindProcessCurrentUser "${executableName}"
    !else
      nsis_tauri_utils::FindProcess "${executableName}"
    !endif
    Pop $R0
    StrCmp $R0 "0" 0 viewright_lock_check_${ViewRightSetupGateId}
    IntOp $R2 $R2 + 1
    IntCmp $R2 240 viewright_prepare_timeout_${ViewRightSetupGateId} viewright_process_wait_${ViewRightSetupGateId} viewright_prepare_timeout_${ViewRightSetupGateId}

  viewright_prepare_timeout_${ViewRightSetupGateId}:
    IfSilent viewright_setup_cancel_${ViewRightSetupGateId} 0
    MessageBox MB_OK|MB_ICONSTOP \
      "${productName} could not preserve its open documents, so setup stopped without replacing the installed app."
    Goto viewright_setup_cancel_${ViewRightSetupGateId}

  viewright_uninstall_wait_${ViewRightSetupGateId}:
    IfSilent viewright_setup_cancel_${ViewRightSetupGateId} 0
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION \
      "Close ${productName}, then click Retry. Cancel leaves the installed app unchanged." \
      IDRETRY viewright_process_check_${ViewRightSetupGateId} IDCANCEL viewright_setup_cancel_${ViewRightSetupGateId}

  ; The app is gone but antivirus or Explorer can briefly retain the executable. Probe the exact
  ; write access NSIS needs before moving the known-good executable aside.
  viewright_lock_check_${ViewRightSetupGateId}:
    IfFileExists "$INSTDIR\${executableName}" 0 viewright_setup_done_${ViewRightSetupGateId}
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\${executableName}", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r0'
    StrCmp $R0 "-1" viewright_file_locked_${ViewRightSetupGateId} 0
    System::Call 'kernel32::CloseHandle(p r0)'
    Goto viewright_setup_done_${ViewRightSetupGateId}

  viewright_file_locked_${ViewRightSetupGateId}:
    IfSilent viewright_setup_cancel_${ViewRightSetupGateId} 0
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION \
      "Windows still has ${productName}'s program file in use. Wait a moment, then click Retry." \
      IDRETRY viewright_lock_check_${ViewRightSetupGateId} IDCANCEL viewright_setup_cancel_${ViewRightSetupGateId}

  viewright_setup_cancel_${ViewRightSetupGateId}:
    ; This macro is emitted into both installer and uninstaller sections, so the recovery relaunch
    ; must stay inline here (NSIS forbids calling an installer function from an uninstall section).
    StrCmp $ViewRightSetupResume "1" 0 viewright_setup_quit_${ViewRightSetupGateId}
    StrCpy $ViewRightSetupResume "0"
    IfFileExists "$INSTDIR\viewright.exe" 0 viewright_setup_quit_${ViewRightSetupGateId}
    Exec '"$INSTDIR\viewright.exe" --restore-setup'
  viewright_setup_quit_${ViewRightSetupGateId}:
    SetErrorLevel 32
    Quit

  viewright_setup_done_${ViewRightSetupGateId}:
    ; Recover a stale backup from a prior hard interruption, then move the current executable aside.
    ; On abort/failure it is restored; POSTINSTALL deletes it only after the new copy succeeds.
    !ifdef __UNINSTALL__
      Goto viewright_setup_ready_${ViewRightSetupGateId}
    !else
      IfFileExists "$INSTDIR\viewright.exe.install-backup" 0 viewright_backup_current_${ViewRightSetupGateId}
      Delete "$INSTDIR\viewright.exe"
      Rename "$INSTDIR\viewright.exe.install-backup" "$INSTDIR\viewright.exe"
    viewright_backup_current_${ViewRightSetupGateId}:
      IfFileExists "$INSTDIR\${executableName}" 0 viewright_setup_ready_${ViewRightSetupGateId}
      ClearErrors
      Rename "$INSTDIR\${executableName}" "$INSTDIR\viewright.exe.install-backup"
      IfErrors viewright_file_locked_${ViewRightSetupGateId} viewright_setup_ready_${ViewRightSetupGateId}
    !endif
  viewright_setup_ready_${ViewRightSetupGateId}:
  !undef ViewRightSetupGateId
!macroend

; Start Menu shortcut only — this is what Windows Search indexes. No desktop icon.
!macro NSIS_HOOK_POSTINSTALL
  Delete "$INSTDIR\viewright.exe.install-backup"
  Delete "$SMPROGRAMS\ViewRight.lnk"
  CreateShortcut "$SMPROGRAMS\ViewRight.lnk" "$INSTDIR\viewright.exe" "" "$INSTDIR\viewright.exe" 0

  ; Tauri registers every extension in a file-association group under the same
  ; class name. Override each class once so Explorer shows a format marker
  ; instead of reusing the application icon for every ViewRight document.
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Markdown Document\DefaultIcon" "" "$INSTDIR\viewright-markdown.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Text and Code Document\DefaultIcon" "" "$INSTDIR\viewright-text.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight PDF Document\DefaultIcon" "" "$INSTDIR\viewright-pdf.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Word Document\DefaultIcon" "" "$INSTDIR\viewright-docx.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight HTML Document\DefaultIcon" "" "$INSTDIR\viewright-html.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\ViewRight Image Document\DefaultIcon" "" "$INSTDIR\viewright-image.ico,0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  Call ViewRightResumeAfterSetup

  ; Reliable auto-relaunch after an in-app update. In the updater flow ($UpdateMode = 1, set by the
  ; template from the /UPDATE flag) Tauri kills the running app via std::process::exit(0) before this
  ; installer runs, so the app's own JS relaunch() never executes — the ONLY relaunch is the
  ; template's .onInstSuccess `nsis_tauri_utils::RunAsUser`, which is intermittently unreliable and has
  ; no fallback (hence "update installed but the app didn't reopen"). Launch it ourselves here too.
  ; Guarded to the update path so a manual install is unaffected. The single-instance plugin dedups:
  ; if the app is already coming up (RunAsUser won the race, or ViewRightResumeAfterSetup launched a
  ; deferred --restore-setup window), this second launch routes through on_second_instance and simply
  ; reveals/focuses the existing window instead of opening a second one.
  ${If} $UpdateMode = 1
    IfFileExists "$INSTDIR\viewright.exe" 0 +2
      Exec '"$INSTDIR\viewright.exe"'
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$SMPROGRAMS\ViewRight.lnk"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
