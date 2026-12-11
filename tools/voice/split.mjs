// Cuts Earl Grey's recordings into one clip per chatbox line, for the tour to play as each line
// appears (ported from Tweetea's tools/voice/split.mjs).
//
// The voice can come in several takes (tools/voice/takes.json): each take says which run of lines
// it holds, and may hold more than that (an old version of a line, a retake), which is skipped. The
// words (from transcribe.py) say which stretch of a take is which line; each cut lands in the pause
// after a line's last word. Every clip gets the same gain, so the takes keep their natural level,
// with the loudest moment of any of them at -16 LUFS.
//
// Usage: node tools/voice/split.mjs
//
// Writes public/voice/tour/<chapter>-<n>.ogg and src/tour/voice.json, which lists each clip's
// length and the text that was recorded (tour.spec.ts checks the script still says it).
import { buildSync } from 'esbuild'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const here = (file) => path.resolve(root, 'tools/voice', file)
const outDir = path.resolve(root, 'public/voice/tour')
const manifest = path.resolve(root, 'src/tour/voice.json')

/** The loudest moment of every clip together. */
const TARGET_MAX_MOMENTARY = -16
/** Pauses shorter than this are breaths inside a sentence, not between lines. */
const MIN_PAUSE_S = 0.15
/** Kept on either side of the speech, so a cut never clips a soft first or last sound. */
const LEAD_S = 0.08
const TAIL_S = 0.12

const { outputFiles } = buildSync({
    entryPoints: [path.join(root, 'src/tour/script.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    alias: { '@': path.join(root, 'src') },
})
const { TOUR } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
const lines = TOUR.flatMap((c) => c.lines.map((l, i) => ({ id: `${c.id}-${i + 1}`, text: l.text })))

/** Runs ffmpeg and returns its log, which it writes to stderr even when all goes well. */
function ffmpeg(args) {
    const run = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr}`)
    return run.stderr
}
const analyse = (recording, filter) => ffmpeg(['-v', 'verbose', '-i', recording, '-af', filter, '-f', 'null', '-'])
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
/** A number as it is said: the recognizer writes "300" where the script says "three hundred". */
function spoken(n) {
    if (n >= 1000) return spoken(Math.floor(n / 1000)) + 'thousand' + (n % 1000 ? spoken(n % 1000) : '')
    if (n >= 100) return ONES[Math.floor(n / 100)] + 'hundred' + (n % 100 ? spoken(n % 100) : '')
    if (n >= 20) return TENS[Math.floor(n / 10)] + ONES[n % 10]
    return n === 0 ? 'zero' : ONES[n]
}
const letters = (text) =>
    text
        .toLowerCase()
        .replace(/\d[\d,]*/g, (d) => spoken(Number(d.replace(/,/g, ''))))
        .replace(/[^a-z]/g, '')

/** Whether the words from `w` on say `text`, and where they stop. Loose: the recognizer has its own spellings. */
function sayAt(words, w, text) {
    const want = letters(text)
    let heard = ''
    // Stop at the first word where it sounds like the whole line: a misheard name ("boy" for
    // "Buoy") can leave it a letter or two short of the script, or long.
    for (let end = w; end < words.length && heard.length <= want.length + 3; ) {
        heard += letters(words[end++].w)
        const close =
            Math.abs(heard.length - want.length) <= 3 &&
            heard.slice(0, 4) === want.slice(0, 4) &&
            heard.slice(-4) === want.slice(-4)
        if (close) return end
    }
    return null
}

const takes = JSON.parse(readFileSync(here('takes.json'), 'utf8'))
const cuts = []
const covered = new Set()
let loudest = -Infinity

for (const take of takes) {
    const recording = here(take.recording)
    const words = JSON.parse(readFileSync(here(take.words), 'utf8'))
    const first = lines.findIndex((l) => l.id === take.from)
    const last = lines.findIndex((l) => l.id === take.to)
    if (first < 0 || last < first) throw new Error(`${take.recording}: no lines ${take.from}..${take.to} in the script`)

    // Each line is the next thing said, unless the take says something else first (an old line):
    // then that is skipped, up to where the line starts.
    const spans = []
    let w = 0
    for (const line of lines.slice(first, last + 1)) {
        let start = w
        let end = sayAt(words, start, line.text)
        while (end === null && ++start < words.length) end = sayAt(words, start, line.text)
        if (end === null) throw new Error(`${take.recording}: never says ${line.id}, "${line.text}"`)
        if (start > w) console.log(`  skipped in ${take.recording}: "${words.slice(w, start).map((x) => x.w).join(' ')}"`)
        spans.push({ ...line, first: start, last: end - 1, start: words[start].start, end: words[end - 1].end })
        w = end
    }
    if (w < words.length) console.log(`  skipped in ${take.recording}: "${words.slice(w).map((x) => x.w).join(' ')}"`)

    const silences = [...analyse(recording, `silencedetect=noise=-40dB:d=${MIN_PAUSE_S}`).matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map(
        (m) => ({ start: Number(m[1]), end: Number(m[2]) }),
    )
    const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', recording], { encoding: 'utf8' }))
    /** The longest pause between two moments, give or take, since word times are only roughly right. */
    const pauseBetween = (a, b) => silences.filter((s) => s.end > a - 0.25 && s.start < b + 0.25).sort((x, y) => y.end - y.start - (x.end - x.start))[0]

    for (const span of spans) {
        // Cut in the pause before its first word and after its last, whatever is said either side.
        const before = words[span.first - 1]
        const after = words[span.last + 1]
        let from = span.start - LEAD_S
        let to = span.end + TAIL_S
        if (before) {
            const pause = pauseBetween(before.end, span.start)
            from = pause ? Math.max(pause.start, pause.end - LEAD_S) : (before.end + span.start) / 2
        }
        if (after) {
            const pause = pauseBetween(span.end, after.start)
            to = pause ? Math.min(pause.end, pause.start + TAIL_S) : (span.end + after.start) / 2
        }
        if (covered.has(span.id)) throw new Error(`${span.id} is in two takes`)
        covered.add(span.id)
        cuts.push({ ...span, recording, from: Math.max(0, from), to: Math.min(duration, to) })
    }

    const momentary = [...analyse(recording, 'ebur128=framelog=verbose').matchAll(/ M: *(-?[\d.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite)
    loudest = Math.max(loudest, ...momentary)
}

const missing = lines.filter((l) => !covered.has(l.id)).map((l) => l.id)
if (missing.length) console.warn(`no recording of: ${missing.join(', ')} (those lines stay silent)`)

// --- One gain for every take ---
const gain = TARGET_MAX_MOMENTARY - loudest

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
const voice = {}
for (const cut of cuts.sort((a, b) => lines.findIndex((l) => l.id === a.id) - lines.findIndex((l) => l.id === b.id))) {
    const length = cut.to - cut.from
    // Short fades so a cut never clicks; mono Ogg Vorbis.
    ffmpeg([
        '-ss', cut.from.toFixed(3),
        '-to', cut.to.toFixed(3),
        '-i', cut.recording,
        '-af', `volume=${gain.toFixed(2)}dB,afade=t=in:d=0.01,afade=t=out:st=${(length - 0.04).toFixed(3)}:d=0.04`,
        '-ac', '1',
        '-c:a', 'libvorbis',
        '-q:a', '3',
        '-y', path.resolve(outDir, `${cut.id}.ogg`),
    ])
    voice[cut.id] = { text: cut.text, ms: Math.round(length * 1000) }
    console.log(`${cut.id.padEnd(14)} ${cut.from.toFixed(2).padStart(7)} -> ${cut.to.toFixed(2).padStart(7)}  ${length.toFixed(2)} s  ${cut.text.slice(0, 50)}`)
}
writeFileSync(manifest, JSON.stringify(voice, null, 4) + '\n')
console.log(`\n${cuts.length} clips at ${gain.toFixed(1)} dB into ${path.relative(root, outDir)}`)
