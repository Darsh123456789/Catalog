#!/bin/bash
adb reverse tcp:3120 tcp:3120; adb reverse tcp:54321 tcp:54321
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.catabooklog.catalogs/.MainActivity
sleep 20; adb exec-out screencap -p > 0-open.png
mkdir -p shots; (cd shots && timeout 700 maestro test ../try/flow.yaml > ../flow.log 2>&1)
adb logcat -d | grep -iE "capacitor|chromium|AndroidRuntime" | tail -150 > device.log
true
