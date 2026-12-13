#!/usr/bin/env bash
# Build the TV app from this repository's website files and install it on the family room TV.
#   tv/install.sh                      install and open the game
#   tv/install.sh 'bench.html?auto'    install and open another page
set -euo pipefail
cd "$(dirname "$0")"
TV_ID=adb-18051HFDD324DB   # Family room TV; only this device is ever installed to
page=${1:-}

# The app plays the same files as the website, from its own storage. The service worker isn't needed there.
assets=app/src/main/assets
rm -rf "$assets"; mkdir -p "$assets"
for f in ../*.html ../*.js ../*.webmanifest ../*.mp3 ../*.txt; do [ -e "$f" ] && cp "$f" "$assets/"; done
cp -r ../fonts ../icons "$assets/"
rm -f "$assets/sw.js"

if command -v polite >/dev/null; then polite ./gradlew --no-daemon -q :app:assembleDebug; else nice ./gradlew --no-daemon -q :app:assembleDebug; fi

find_tv() { adb devices | awk -v id="$TV_ID" 'index($1, id) == 1 && $2 == "device" {print $1; exit}'; }
tv=$(find_tv)
for _ in 1 2 3 4 5; do
  [ -n "$tv" ] && break
  addr=$(adb mdns services | awk -v id="$TV_ID" 'index($1, id) == 1 && /_adb-tls-connect/ {print $NF; exit}')
  [ -n "$addr" ] && adb connect "$addr" >/dev/null && tv=$addr && break
  sleep 2
done
[ -n "$tv" ] || { echo "TV not found. Is it on, with wireless debugging enabled?" >&2; exit 1; }
echo "$tv" > build/tv-serial

adb -s "$tv" shell input keyevent KEYCODE_HOME   # so no other game (House Horde) comes to the front and plays music behind ours
adb -s "$tv" install -r -g app/build/outputs/apk/debug/app-debug.apk
adb -s "$tv" shell am force-stop app.rusttorocket.tv
adb -s "$tv" logcat -c || true
adb -s "$tv" shell am start -n app.rusttorocket.tv/.MainActivity ${page:+--es page "'$page'"}
