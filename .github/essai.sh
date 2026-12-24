# Lit de vraies bandes-annonces dans l'app, et note ce que dit le lecteur.
adb root; sleep 3; adb wait-for-device
adb install -r android/*.apk
adb shell dumpsys package com.google.android.webview com.android.webview | grep -m1 versionName
for v in aqz-KE-bpKQ EXeTwQWrcwY YoHD9XEInc0; do
  adb logcat -c
  adb shell am start -n com.iptvplayer.app/.player.TrailerActivity -e id $v -e title Essai
  sleep 25
  echo "== $v"; adb logcat -d | grep -E "YouTube :|FATAL" | cut -c1-200
  adb exec-out screencap -p > s.png
  echo "IMG $v $(convert s.png -resize 480x -quality 45 jpg:- | base64 -w0)"
  adb shell input keyevent 23; sleep 2
  adb exec-out screencap -p > s.png
  echo "IMG $v-pause $(convert s.png -resize 480x -quality 45 jpg:- | base64 -w0)"
  adb shell input keyevent 4; sleep 2
  adb shell dumpsys window | grep mCurrentFocus
done
