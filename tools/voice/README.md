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

## The sled attack's lines

Earl Grey's lines in the sled attack (`src/utils/sled.ts`, `SLED_LINES`) are clips of their own in
`public/voice/sled/<id>.ogg`, out of the tour's folder (`split.mjs` clears that one). They were cut
by hand from one ElevenLabs take, `sled-raw.mp3` (same voice as the tour), in the pauses between
lines, with the tour's settings: the take's loudest moment (-15.1 LUFS) brought to -16 (-0.9 dB),
10 ms fade in, 40 ms fade out, mono Ogg Vorbis at `-q:a 3`.

| clip       | from (s) | to (s) | line                                      |
|------------|----------|--------|-------------------------------------------|
| `ho-ho-ho` | 0.000    | 3.040  | Ho, ho, ho! Special delivery!             |
| `present`  | 3.560    | 5.960  | One present for the enemy fleet.          |
| `chimney`  | 6.330    | 7.520  | Mind the chimney!                         |
| `whee`     | 7.750    | 9.000  | Whee!                                     |
| `steer`    | 9.280    | 11.970 | I really must learn to steer this thing.  |

A recut line needs its new length in `SLED_LINES` too: the attack times what follows by it.

## The shot calls

Every shot is called by a voice instead of the old siren: one of the clips in
`public/voice/fire/<id>.ogg`, listed in `src/utils/fireVoice.ts` (`FIRE_LINES`) and picked from the
shot's seed, so every viewer hears the same one. It plays as the shot is announced, and the shot's
warning window is the clip's length (plus 250 ms), so the attack starts as he finishes. They were cut by hand from one ElevenLabs take
in the Solo H voice, `fire-raw.mp3`, in the pauses between lines (word times from `transcribe.py`),
with the tour's settings: the take's loudest moment (-13.5 LUFS) brought to -16 (-2.5 dB), 10 ms fade
in, 40 ms fade out, mono Ogg Vorbis at `-q:a 3`.

| clip          | from (s) | to (s) | FIRE! at (s) | line                                                        |
|---------------|----------|--------|--------------|-------------------------------------------------------------|
| `after-three` | 0.000    | 6.450  | 5.66         | Five… four… three… er… what comes after three? Oh, FIRE!    |
| `teacups`     | 6.650    | 8.500  | none         | Hold on to your teacups!                                    |
| `looking`     | 8.650    | 15.850 | 5.98         | Five… four… is everyone looking? Good. Three… two… one… FIRE! |
| `too-long`    | 15.950   | 20.450 | 3.66         | Ten, nine, eight… too long… FIRE!                           |
| `lads`        | 20.550   | 26.592 | 5.24         | Count with me, lads! Five… four… three… two… one… FIRE!     |

A recut or new clip needs its length (it sets the shot's window) and its "FIRE!" time in
`FIRE_LINES`.
