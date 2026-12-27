; Recut's extra installer pages: voice model and AI tools. Skipped on silent (/S) updates.
!ifndef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  Var VoiceModel
  Var VoiceTiny
  Var VoiceBase
  Var VoiceSmall
  Var VoiceLarge
  Var WantClaude
  Var WantCodex
  Var WantOpenCode
  Var WantOllama
  Var BoxClaude
  Var BoxCodex
  Var BoxOpenCode
  Var BoxOllama
!endif

!macro customWelcomePage
  !insertMacro MUI_PAGE_WELCOME
!macroend

; A checkbox for one tool, greyed out when it is already on this computer.
!macro ToolBox VAR COMMAND LABEL Y
  nsExec::ExecToStack 'cmd /c where ${COMMAND}'
  Pop $0
  Pop $1
  ${If} $0 == 0
    ${NSD_CreateCheckbox} 0 ${Y} 100% 12u "${LABEL} (already installed)"
    Pop ${VAR}
    EnableWindow ${VAR} 0
  ${Else}
    ${NSD_CreateCheckbox} 0 ${Y} 100% 12u "${LABEL}"
    Pop ${VAR}
  ${EndIf}
!macroend

!macro customPageAfterChangeDir
  Page custom VoicePage VoiceLeave
  Page custom ToolsPage ToolsLeave

  Function VoicePage
    !insertmacro MUI_HEADER_TEXT "Voice model (Whisper)" "Used for captions on this PC. Downloaded once from huggingface.co."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateRadioButton} 0 0u 100% 12u "Tiny, 40 MB: fastest, less accurate"
    Pop $VoiceTiny
    ${NSD_CreateRadioButton} 0 18u 100% 12u "Base, 80 MB: recommended"
    Pop $VoiceBase
    ${NSD_CreateRadioButton} 0 36u 100% 12u "Small, 250 MB: better for Hindi, slower"
    Pop $VoiceSmall
    ${NSD_CreateRadioButton} 0 54u 100% 12u "Large v3 Turbo, 760 MB: most accurate, needs a good PC"
    Pop $VoiceLarge
    ${NSD_CreateRadioButton} 0 72u 100% 12u "Skip: download later in Settings (more models there)"
    Pop $1
    ${NSD_Check} $VoiceBase
    nsDialogs::Show
  FunctionEnd

  Function VoiceLeave
    StrCpy $VoiceModel ""
    ${NSD_GetState} $VoiceTiny $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $VoiceModel "tiny"
    ${EndIf}
    ${NSD_GetState} $VoiceBase $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $VoiceModel "base"
    ${EndIf}
    ${NSD_GetState} $VoiceSmall $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $VoiceModel "small"
    ${EndIf}
    ${NSD_GetState} $VoiceLarge $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $VoiceModel "large-v3-turbo"
    ${EndIf}
  FunctionEnd

  Function ToolsPage
    !insertmacro MUI_HEADER_TEXT "AI tools (optional)" "Claude, Codex and OpenCode need Node.js. You sign in to each one yourself."
    nsDialogs::Create 1018
    Pop $0
    !insertmacro ToolBox $BoxClaude claude "Claude Code: needs your own account" 0u
    !insertmacro ToolBox $BoxCodex codex "Codex CLI: needs your own account" 18u
    !insertmacro ToolBox $BoxOpenCode opencode "OpenCode: free models available" 36u
    !insertmacro ToolBox $BoxOllama ollama "Ollama: local AI (opens its download page)" 54u
    nsDialogs::Show
  FunctionEnd

  Function ToolsLeave
    ${NSD_GetState} $BoxClaude $WantClaude
    ${NSD_GetState} $BoxCodex $WantCodex
    ${NSD_GetState} $BoxOpenCode $WantOpenCode
    ${NSD_GetState} $BoxOllama $WantOllama
  FunctionEnd
!macroend

; A failed tool never fails the setup.
!macro NpmTool WANT PACKAGE
  ${If} ${WANT} == ${BST_CHECKED}
    DetailPrint "Installing ${PACKAGE}..."
    nsExec::ExecToLog 'cmd /c npm install -g ${PACKAGE}'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "${PACKAGE} could not be installed. Check that Node.js (nodejs.org) is installed. Recut itself is fine."
    ${EndIf}
  ${EndIf}
!macroend

!macro customInstall
  !insertmacro NpmTool $WantClaude "@anthropic-ai/claude-code"
  !insertmacro NpmTool $WantCodex "@openai/codex"
  !insertmacro NpmTool $WantOpenCode "opencode-ai"
  ${If} $WantOllama == ${BST_CHECKED}
    ExecShell "open" "https://ollama.com/download"
  ${EndIf}
  ${If} $VoiceModel != ""
    DetailPrint "Downloading the voice model..."
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --setup-model=$VoiceModel' $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "The voice model was not downloaded. You can get it later in Settings."
    ${EndIf}
  ${EndIf}
!macroend
