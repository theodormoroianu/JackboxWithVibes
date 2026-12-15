#!/usr/bin/env bash
# Download a narrator voice model.
#   scripts/get_voice.sh            -> Kokoro (natural, recommended, ~350 MB)
#   scripts/get_voice.sh piper NAME -> a Piper voice, e.g. en_US-ryan-high
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIND="${1:-kokoro}"
if [[ "$KIND" == "kokoro" ]]; then
  DEST="$ROOT/backend/data/kokoro"
  BASE="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
  mkdir -p "$DEST"
  for f in kokoro-v1.0.onnx voices-v1.0.bin; do
    [[ -f "$DEST/$f" ]] || curl -fL --progress-bar -o "$DEST/$f" "$BASE/$f"
  done
  echo "Kokoro installed. Pick a voice with PARTYBOX_VOICE (default am_puck)."
else
  VOICE="${2:-en_US-ryan-high}"
  IFS=- read -r LOCALE NAME QUALITY <<<"$VOICE"
  BASE="https://huggingface.co/rhasspy/piper-voices/resolve/main/${LOCALE%%_*}/$LOCALE/$NAME/$QUALITY/$VOICE"
  DEST="$ROOT/backend/data/voices"
  mkdir -p "$DEST"
  curl -fL --progress-bar -o "$DEST/$VOICE.onnx" "$BASE.onnx"
  curl -fL --progress-bar -o "$DEST/$VOICE.onnx.json" "$BASE.onnx.json"
  echo "Piper voice installed. Use it with PARTYBOX_TTS=piper PARTYBOX_VOICE=$VOICE"
fi
