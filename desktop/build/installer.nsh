; SAS Office installer — branded welcome page (Arabic & English)
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "مكتب SAS  ·  SAS Office"
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !define MUI_WELCOMEPAGE_TEXT "أهلًا بك. سيتم تثبيت برنامج مكتب SAS — المكتب وبوابة موظفي أكاديمية سلام الرياضية.$\r$\nالبرنامج يتحدّث تلقائيًا ولا يحتاج إعادة تحميل.$\r$\n$\r$\nWelcome. This will install SAS Office — the office and staff portal of Salam Academy Sports. The app keeps itself up to date.$\r$\n$\r$\nاضغط «التالي» للمتابعة  ·  Click Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

; remove the "start with the computer" entry when the app is uninstalled
!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SAS Office"
!macroend
