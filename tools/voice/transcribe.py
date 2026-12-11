# Writes the word timings of a recording as JSON, for split.mjs to cut it into lines.
# Usage (uv fetches faster-whisper and its model the first time; needs ffmpeg):
#   uv run --python 3.12 --no-project --with faster-whisper python -I tools/voice/transcribe.py tools/voice/tour-raw.mp3 tools/voice/tour-words.json
#
# The audio is decoded with ffmpeg rather than faster-whisper's own decoder (PyAV), whose current
# releases don't fit faster-whisper and whose older ones have no Windows builds.
import json
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel

pcm = subprocess.run(
    ["ffmpeg", "-nostdin", "-v", "error", "-i", sys.argv[1], "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
    check=True,
    capture_output=True,
).stdout
audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768

model = WhisperModel("small.en", device="cpu", compute_type="int8")
segments, _ = model.transcribe(audio, word_timestamps=True, beam_size=5)
words = [
    {"w": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)}
    for segment in segments
    for w in segment.words
]
with open(sys.argv[2], "w", encoding="utf-8") as out:
    json.dump(words, out, indent=0)
print(" ".join(w["w"] for w in words))
