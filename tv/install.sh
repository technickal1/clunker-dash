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
cp -r ../fonts ../icons ../thumbs ../sfx "$assets/"
rm -f "$assets/sw.js"
cp update-notes.txt "$assets/update.txt" 2>/dev/null || true   # the update screen's list (top three changes)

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

# If the game is open, it shows "Updating…" with this update's top changes for a few seconds first, so it doesn't just vanish.
notes=$(grep -v '^#' update-notes.txt 2>/dev/null | sed '/^[[:space:]]*$/d' | head -3 | tr -d "'\"\\\\" | paste -sd'|' -)
if [ -n "$notes" ] && [ -z "$page" ] && adb -s "$tv" shell pidof app.rusttorocket.tv >/dev/null 2>&1; then
  adb -s "$tv" shell am start -n app.rusttorocket.tv/.MainActivity --es updating "'$notes'" >/dev/null || true
  sleep 5
else
  adb -s "$tv" shell input keyevent KEYCODE_HOME   # so no other game (House Horde) comes to the front and plays music behind ours
fi
adb -s "$tv" install -r -g app/build/outputs/apk/debug/app-debug.apk
adb -s "$tv" shell am force-stop app.rusttorocket.tv
adb -s "$tv" logcat -c || true
adb -s "$tv" shell am start -n app.rusttorocket.tv/.MainActivity --es page "'${page:-index.html?updated}'"
