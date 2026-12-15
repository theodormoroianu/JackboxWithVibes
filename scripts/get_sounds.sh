#!/usr/bin/env bash
# Download free sound effects (CC0 / CC-BY, from opengameart.org) and turn
# them into the game's sound slots: sounds/<slot>.mp3. Re-run safely.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PACKS="$ROOT/sounds/.packs"
OUT="$ROOT/sounds"
BASE="https://opengameart.org/sites/default/files"
mkdir -p "$PACKS"
cd "$PACKS"
for f in kenney_interfaceSounds.zip jingleSounds_Kenney.zip fanfare_3.ogg whoosh2_0.wav \
         applause.wav gregor_quendel_-_free_crowd_cheering_sounds_-_mp3.zip; do
  [[ -f "$f" ]] || { echo "downloading $f"; curl -fsSL -o "$f" "$BASE/$f"; }
  if [[ "$f" == *.zip && ! -d "${f%.zip}" ]]; then unzip -qo "$f" -d "${f%.zip}"; fi
done
UI="kenney_interfaceSounds/Audio"
JINGLE="jingleSounds_Kenney/OGG"
CHEER="$(find gregor_quendel_-_free_crowd_cheering_sounds_-_mp3 -name '*04 - Strong cheering - II - Short.mp3' | head -1)"

# slot | source | max seconds (0 = whole file)
while IFS='|' read -r slot src max; do
  [[ -z "$slot" || "$slot" == \#* ]] && continue
  filters="loudnorm=I=-16:TP=-1.5,aformat=channel_layouts=stereo"
  if [[ "$max" != 0 ]]; then
    fade_start=$(awk "BEGIN{print $max - 0.6}")
    filters="atrim=0:$max,afade=t=out:st=$fade_start:d=0.6,$filters"
  fi
  ffmpeg -nostdin -loglevel error -y -i "$src" -af "$filters" -ar 44100 -b:a 160k "$OUT/$slot.mp3"
  echo "  $slot <- $(basename "$src")"
done <<SLOTS
join|$JINGLE/jingles_SAX/jingles_SAX16.ogg|0
round_intro|$JINGLE/jingles_SAX/jingles_SAX07.ogg|0
category|$UI/select_003.ogg|0
question|$JINGLE/jingles_SAX/jingles_SAX02.ogg|0
submit|$UI/drop_002.ogg|0
vote|$UI/select_005.ogg|0
tick|$UI/tick_002.ogg|0
times_up|$UI/bong_001.ogg|0
reveal|whoosh2_0.wav|1.4
fooled|$JINGLE/jingles_SAX/jingles_SAX14.ogg|0
truth|fanfare_3.ogg|0
points|$UI/confirmation_002.ogg|0
scores|$JINGLE/jingles_HIT/jingles_HIT15.ogg|0
winner|$CHEER|6
applause|applause.wav|4.5
like|$UI/glass_002.ogg|0
SLOTS

cat > "$OUT/SFX-CREDITS.txt" <<'TXT'
Sound effects (opengameart.org):
- "Interface Sounds" and "85 short music jingles" by Kenney (kenney.nl), CC0
- "Classic fanfare lick", CC0; "Air whoosh", CC0
- "Applause" by Blender Foundation (apricot.blender.org), CC-BY 3.0
- "Free Crowd Cheering Sounds" by Gregor Quendel, CC-BY 4.0
TXT
echo "Done. Reload the display page to hear them."
