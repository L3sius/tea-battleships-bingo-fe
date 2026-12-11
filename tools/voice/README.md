# Earl Grey's voice

The tour ("How to play") plays one clip per chatbox line, from `public/voice/tour/<chapter>-<n>.ogg`
(`welcome-1`, `board-3`…), and types each line in step with it. The clips are cut from ElevenLabs
recordings of `docs/earl-grey-script.md`. Raw recordings stay out of git (`.gitignore`).

## Cutting recordings

1. Put the recordings here and list them in `takes.json`, in order: each take's file, its word
   timings, and the run of lines it holds (`from`, `to`). A take may hold more (an old version of a
   line): that is skipped, and the cutter prints what it skipped.
2. Get the words and when each is said. [uv](https://docs.astral.sh/uv/) fetches faster-whisper and
   its model (about 500 MB) the first time; it needs ffmpeg:

   ```sh
   uv run --python 3.12 --no-project --with faster-whisper python -I tools/voice/transcribe.py tools/voice/tour-raw.mp3 tools/voice/tour-words.json
   ```

3. Cut them: `node tools/voice/split.mjs`. It matches the words to the lines of
   `src/tour/script.ts` and stops if a take never says a line. Each cut lands in the pause around
   the line. Every clip gets the same gain (the loudest moment of any take at -16 LUFS). It writes
   the clips and `src/tour/voice.json` (each clip's text and length).
4. Listen through the tour.

## Changing a line

A line plays its clip only while its text matches what was recorded (`voice.json`); a reworded line
goes silent, and `tour.spec.ts` fails until it is recorded again. Record the new line (and,
easiest, the lines after it), add that take to `takes.json` from the changed line on, and cut again.
Timed cues that follow his words (Port Sarim's items) may need their times moved to match.

## Now

- `tour-raw.mp3`: the first full read, used from `welcome-1` to `port-sarim-3`. Its old
  item-by-item Port Sarim lines are skipped.
- `tour-wares-raw.mp3`: the shorter wares line (`port-sarim-4`) read on to the end.
