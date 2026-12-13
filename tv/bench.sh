#!/usr/bin/env bash
# Install the app, run the frame-rate test on the TV, and print each result as it comes. About 2 minutes.
#   tv/bench.sh                 every setting (bench.html?auto)
#   tv/bench.sh 'r=gl&s=0.75'   one setting, for 20 seconds
set -euo pipefail
cd "$(dirname "$0")"
q=${1:-auto}
./install.sh "bench.html?$q"
tv=$(cat build/tv-serial)
end=$((SECONDS + ${BENCH_SECONDS:-180}))
# Read from a separate process, not a pipe: logcat only notices a closed pipe when it next prints, which after the last result is never.
exec 3< <(exec adb -s "$tv" logcat -v brief -s RustToRocket:I)
log=$!
trap 'kill "$log" 2>/dev/null || true' EXIT
while read -r -t 30 line <&3; do
  case "$line" in *BENCH*) echo "$line" | sed 's/^[^B]*BENCH/BENCH/' ;; esac
  case "$line" in *"BENCH DONE"*) break ;; esac
  [ "$SECONDS" -lt "$end" ] || break
done
adb -s "$tv" shell dumpsys gfxinfo app.rusttorocket.tv | sed -n '1,12p' || true
