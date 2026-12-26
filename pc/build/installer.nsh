; Quand on désinstalle l'app pour de bon, Windows ne doit plus chercher à l'ouvrir à l'allumage.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.iptvplayer.pc"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.iptvplayer.pc"
  ${endIf}
!macroend
