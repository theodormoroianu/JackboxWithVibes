#!/usr/bin/env bash
# Download free lounge/jazz music by Kevin MacLeod (incompetech.com),
# licensed CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Files go to sounds/<slot>.mp3 and override the built-in synth music.
set -euo pipefail
DEST="$(cd "$(dirname "$0")/.." && pwd)/sounds"
BASE="https://incompetech.com/music/royalty-free/mp3-royaltyfree"
declare -A TRACKS=(
  [lobby_music]="Lobby Time"
  [think_music]="Sneaky Snitch"
  [reveal_music]="Investigations"
  [results_music]="Hep Cats"
)
mkdir -p "$DEST"
for slot in "${!TRACKS[@]}"; do
  title="${TRACKS[$slot]}"
  if [[ -f "$DEST/$slot.mp3" ]]; then echo "skip $slot (exists)"; continue; fi
  echo "$slot <- \"$title\""
  curl -fsSL -o "$DEST/$slot.mp3" "$BASE/${title// /%20}.mp3"
done
echo 'Music: "Lobby Time", "Sneaky Snitch", "Investigations", "Hep Cats" by Kevin MacLeod (incompetech.com), CC BY 4.0' > "$DEST/CREDITS.txt"
echo "Done."
