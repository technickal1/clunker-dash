#!/usr/bin/env bash
# Install the app, run the frame-rate test on the TV, and print each result as it comes. About 2 minutes.
#   tv/bench.sh                 every setting (bench.html?auto)
#   tv/bench.sh 'r=gl&s=0.75'   one setting, for 20 seconds
#   tv/bench.sh split            the split-screen test in the real game (split-bench.js): every road, 1, 2 and 4
#                                players, lanes and quadrants, with and without cuts. About 8 minutes
#   tv/bench.sh three           Three.js looks in the real game (three-bench.js), Meadow and Desert. About 2 minutes
#   tv/bench.sh 'three=auto&aa=1'   the same with smooth edges
#   tv/bench.sh 'split=quads&n=4&reach=.6&shade=0&road=1'   one split-screen setting
set -euo pipefail
cd "$(dirname "$0")"
q=${1:-auto}
case "$q" in
  split) page="index.html?split=auto"; : "${BENCH_SECONDS:=600}" ;;
  split=*) page="index.html?$q" ;;
  three) page="index.html?three=auto"; : "${BENCH_SECONDS:=300}" ;;
  three=*|three\&*) page="index.html?$q" ;;
  *) page="bench.html?$q" ;;
esac
./install.sh "$page"
tv=$(cat build/tv-serial)
end=$((SECONDS + ${BENCH_SECONDS:-180}))
# Read from a separate process, not a pipe: logcat only notices a closed pipe when it next prints, which after the last result is never.
exec 3< <(exec adb -s "$tv" logcat -v brief -s ClunkerDash:I)
log=$!
trap 'kill "$log" 2>/dev/null || true' EXIT
while read -r -t 30 line <&3; do
  case "$line" in *BENCH*) echo "$line" | sed 's/^[^B]*BENCH/BENCH/' ;; esac
  case "$line" in *"BENCH DONE"*) break ;; esac
  [ "$SECONDS" -lt "$end" ] || break
done
adb -s "$tv" shell dumpsys gfxinfo app.rusttorocket.tv | sed -n '1,12p' || true
