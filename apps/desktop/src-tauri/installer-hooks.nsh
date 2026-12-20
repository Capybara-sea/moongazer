; SPDX-License-Identifier: MIT
; Copyright (c) 2026 Capybara_sea

; Installer hooks (tauri.conf.json, bundle.windows.nsis.installerHooks).
;
; Auto sync's capture mode is this same exe, running elevated. The installer
; can neither replace the exe under it nor end it, so it waits a moment (an
; update stops auto sync first, and the capture mode takes a moment to exit),
; then stops and says why. The capture mode holds the mutex named below
; while it runs (src/capture/helper.rs). The message follows the installer's
; language. Saved as UTF-8 with a BOM, so NSIS reads the Chinese text right.

; The Chinese pages: Microsoft YaHei UI in place of the language file's
; SimSun, which draws as a bitmap font at 100% scaling, and the app's Chinese
; name in their text. Folders, shortcuts and the uninstall entry keep
; PRODUCTNAME. This file is included before the languages load, which these
; two still take; 2052 is LANG_SIMPCHINESE, not yet defined here.
SetFont /LANG=2052 "Microsoft YaHei UI" 9
LangString ^Name 2052 "望月"

!macro MOONGAZER_CHECK_SYNC
  !define MoongazerId ${__LINE__}
  StrCpy $R8 0
  moongazer_sync_${MoongazerId}:
    ; SYNCHRONIZE. Denied access means it exists all the same.
    System::Call 'kernel32::OpenMutexW(i 0x00100000, i 0, w "Local\${BUNDLEID}.capture") p .R9 ?e'
    Pop $R7
    ${If} $R9 P<> 0
      System::Call 'kernel32::CloseHandle(p R9)'
      StrCpy $R7 5
    ${EndIf}
    ${If} $R7 = 5
      ${If} $R8 < 10
        IntOp $R8 $R8 + 1
        Sleep 500
        Goto moongazer_sync_${MoongazerId}
      ${EndIf}
      ; 2052: Simplified Chinese, the installer's other language is English.
      ${If} $LANGUAGE = 2052
        MessageBox MB_OK|MB_ICONSTOP "望月的同步助手正在运行，无法继续。$\n$\n请先在望月中停止自动同步，或右键单击托盘图标并选择“退出望月”，然后重试。" /SD IDOK
      ${Else}
        MessageBox MB_OK|MB_ICONSTOP "Moongazer's sync helper is still running, so this cannot continue.$\n$\nStop auto sync in Moongazer first, or right-click its tray icon and choose 退出望月 (Quit Moongazer), then try again." /SD IDOK
      ${EndIf}
      Abort
    ${EndIf}
  !undef MoongazerId
!macroend

; The template's next step asks Restart Manager who uses the exe and stops
; with its failedToKillApp message when it cannot end one of them. That list
; includes any process that only has the file open, such as an elevated
; antivirus scanning it. A running exe cannot be deleted, so delete it first:
; if that works, nothing runs it and the check finds no one; if not, the
; check runs as before. The exe is written again (install) or removed anyway
; (uninstall) right after the check.
!macro MOONGAZER_DELETE_EXE
  Delete "$INSTDIR\${MAINBINARYNAME}.exe"
  ClearErrors
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro MOONGAZER_CHECK_SYNC
  !insertmacro MOONGAZER_DELETE_EXE
!macroend

; A sync helper, a game launch or the app allowed to start without the elevation
; prompt left a copy of the exe in Program Files and tasks (src/capture/grant.rs). Only
; an elevated process can remove them, so a real uninstall (not an update)
; asks once; a no leaves them, and the app's settings can still remove them.
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro MOONGAZER_CHECK_SYNC
  ${If} $UpdateMode <> 1
    ${If} ${FileExists} "$PROGRAMFILES64\Moongazer\${BUNDLEID}\*.*"
    ${OrIf} ${FileExists} "$PROGRAMFILES64\Moongazer Launch\${BUNDLEID}\*.*"
    ${OrIf} ${FileExists} "$PROGRAMFILES64\Moongazer App\${BUNDLEID}\*.*"
      ExecShellWait "runas" "$INSTDIR\${MAINBINARYNAME}.exe" "--unauthorize ${BUNDLEID}" SW_HIDE
    ${EndIf}
  ${EndIf}
  !insertmacro MOONGAZER_DELETE_EXE
!macroend

; Register the callback per user, not as an administrator. The fixed argument
; and the independently quoted executable/URL keep protocol launches separate
; from other CLI modes. Do not displace an unrelated handler.
!define MOONGAZER_PROTOCOL_KEY "Software\Classes\moongazer"
!define MOONGAZER_PROTOCOL_COMMAND '"$INSTDIR\${MAINBINARYNAME}.exe" --oauth-callback "%1"'

!macro NSIS_HOOK_POSTINSTALL
  ; Where this identifier is installed, for the app to find its data
  ; (src/data_location.rs). The template's default value of this key is shared
  ; by builds with other identifiers; it deletes the key with the app's data.
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "${BUNDLEID}" "$INSTDIR"
  ; The app runs an update elevated when it runs elevated itself, and then this
  ; copies the new exe for its grant, if this user has one (src/elevation.rs),
  ; so that the next start does not ask again. Not elevated, the exe exits at
  ; once.
  ${If} $UpdateMode = 1
  ${AndIf} ${FileExists} "$PROGRAMFILES64\Moongazer App\${BUNDLEID}\*.*"
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --refresh-app ${BUNDLEID}'
  ${EndIf}
  ; RegOpenKeyEx distinguishes a missing class from an unreadable key. ReadRegStr
  ; alone also reports missing/overlong commands as errors: neither is ownership.
  System::Call 'advapi32::RegOpenKeyExW(p 0x80000000, w "moongazer", i 0, i 0x20019, *p .R9) i .R7'
  ${If} $R7 = 0
    System::Call 'advapi32::RegCloseKey(p R9)'
    StrCpy $R7 0
    ClearErrors
    ReadRegStr $R8 HKCR "moongazer\shell\open\command" ""
    ${IfNot} ${Errors}
    ${AndIf} $R8 == '${MOONGAZER_PROTOCOL_COMMAND}'
      StrCpy $R7 1
    ${EndIf}
  ${ElseIf} $R7 = 2
    ; Recheck ownership if another per-user registration appeared after the lookup.
    System::Call 'advapi32::RegCreateKeyExW(p 0x80000001, w "${MOONGAZER_PROTOCOL_KEY}", i 0, p 0, i 0, i 0x20006, p 0, *p .R9, *i .R8) i .R7'
    ${If} $R7 = 0
      System::Call 'advapi32::RegCloseKey(p R9)'
      StrCpy $R7 $R8
    ${Else}
      StrCpy $R7 0
    ${EndIf}
  ${Else}
    StrCpy $R7 0
  ${EndIf}
  ${If} $R7 = 1
    WriteRegStr HKCU "${MOONGAZER_PROTOCOL_KEY}" "MoongazerManagedProtocol" "moongazer-v1"
    WriteRegStr HKCU "${MOONGAZER_PROTOCOL_KEY}" "" "URL:Moongazer Protocol"
    WriteRegStr HKCU "${MOONGAZER_PROTOCOL_KEY}\shell\open\command" "" '${MOONGAZER_PROTOCOL_COMMAND}'
    WriteRegStr HKCU "${MOONGAZER_PROTOCOL_KEY}" "URL Protocol" ""
  ${EndIf}
  ClearErrors
!macroend

; Starting with Windows (src/startup.rs), unless another copy took it over.
!define MOONGAZER_RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define MOONGAZER_APPROVED_KEY "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    ReadRegStr $R8 HKCU "${MOONGAZER_RUN_KEY}" "${BUNDLEID}"
    ${If} $R8 == '"$INSTDIR\${MAINBINARYNAME}.exe" --autostart'
    ${OrIf} $R8 == '"$INSTDIR\${MAINBINARYNAME}.exe"'
      DeleteRegValue HKCU "${MOONGAZER_RUN_KEY}" "${BUNDLEID}"
      DeleteRegValue HKCU "${MOONGAZER_APPROVED_KEY}" "${BUNDLEID}"
    ${EndIf}
    ClearErrors
    ReadRegStr $R8 HKCU "${MOONGAZER_PROTOCOL_KEY}\shell\open\command" ""
    ${IfNot} ${Errors}
    ${AndIf} $R8 == '${MOONGAZER_PROTOCOL_COMMAND}'
      DeleteRegKey HKCU "${MOONGAZER_PROTOCOL_KEY}"
    ${EndIf}
    ; The data's default folder (src/data_location.rs); the template deletes
    ; only the local and roaming data folders. Unticked, it stays, and so
    ; does the install folder.
    ${If} $DeleteAppDataCheckboxState = 1
      RMDir /r "$INSTDIR\app-data"
      RMDir "$INSTDIR"
    ${EndIf}
  ${EndIf}
!macroend
