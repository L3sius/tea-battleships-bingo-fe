// Renders OSRS sound effects from the game cache into WAV files, for scripts/sounds.json to turn
// into the levelled clips in public/sounds/. The game doesn't store its sound effects as audio:
// each is up to ten instruments (oscillators shaped by envelopes, with vibrato, tremolo, gating,
// echo and a filter) that the client synthesises at 22050 Hz, 8-bit. This is a port of that
// synthesiser (the client's SoundEffect, Instrument, SoundEnvelope and AudioFilter).
//
// Like export-characters.mjs it borrows tea-tweetea-fe's cache tools, so that repo must be checked
// out with its tools installed. The cache is OSRS_CACHE or qodat's newest download. Sound names
// and IDs are on the OSRS Wiki's "List of sound IDs".
//
// Usage: node scripts/export-sounds.mjs <out dir> [--tweetea <path to tea-tweetea-fe>]
//   writes <out dir>/<id>.wav for every sound in scripts/sounds.json, which then says how each
//   becomes a clip (see the levelling steps there), and <out dir>/<name>.wav for every tune there:
//   its notes, each a sound of its own, laid one after another a beat apart.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')

const argv = process.argv.slice(2)
const outDir = path.resolve(argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--tweetea') ?? '')
if (!argv.length || !outDir) throw new Error('Usage: node scripts/export-sounds.mjs <out dir>')
const tweeteaAt = argv.indexOf('--tweetea')
const tweetea = tweeteaAt >= 0 ? path.resolve(argv[tweeteaAt + 1]) : path.resolve(repoRoot, '..', 'tea-tweetea-fe')
const tools = path.join(tweetea, 'tools', 'characters')
const { openCache } = await import(pathToFileURL(path.join(tools, 'cache.mjs')).href)

const SAMPLE_RATE = 22050
const SOUND_EFFECTS = 4

// --- Reading (big-endian, as the cache is) ---

function reader(bytes) {
    let at = 0
    const r = {
        u8: () => bytes[at++],
        u16: () => (bytes[at++] << 8) | bytes[at++],
        i32: () => ((bytes[at++] << 24) | (bytes[at++] << 16) | (bytes[at++] << 8) | bytes[at++]) | 0,
        peek: () => bytes[at],
        back: () => at--,
        // A small value in one byte, a bigger one in two.
        uSmart: () => (bytes[at] < 128 ? r.u8() : r.u16() - 32768),
        sSmart: () => (bytes[at] < 128 ? r.u8() - 64 : r.u16() - 49152),
    }
    return r
}

/** How a value moves over a sound: straight segments between levels, out of 65536. */
class Envelope {
    form = 0
    start = 0
    end = 0
    durations = [0, 65535]
    levels = [0, 65535]

    decode(r) {
        this.form = r.u8()
        this.start = r.i32()
        this.end = r.i32()
        this.decodeSegments(r)
    }

    decodeSegments(r) {
        const count = r.u8()
        this.durations = []
        this.levels = []
        for (let i = 0; i < count; i++) {
            this.durations.push(r.u16())
            this.levels.push(r.u16())
        }
    }

    reset() {
        this.threshold = 0
        this.position = 0
        this.step = 0
        this.amplitude = 0
        this.ticks = 0
    }

    /** The next value, out of 65536, over `period` samples. */
    next(period) {
        if (this.ticks >= this.threshold) {
            this.amplitude = this.levels[this.position++] << 15
            if (this.position >= this.durations.length) this.position = this.durations.length - 1
            this.threshold = Math.trunc((this.durations[this.position] / 65536) * period)
            if (this.threshold > this.ticks)
                this.step = Math.trunc(((this.levels[this.position] << 15) - this.amplitude) / (this.threshold - this.ticks))
        }
        this.amplitude = (this.amplitude + this.step) | 0
        this.ticks++
        return (this.amplitude - this.step) >> 15
    }
}

const f32 = Math.fround

/** Up to four pole pairs and four zero pairs, moving between two settings over the sound. */
class Filter {
    pairs = [0, 0]
    unity = [0, 0]
    phases = [[[], []], [[], []]]
    magnitudes = [[[], []], [[], []]]
    static coefficients = [new Int32Array(8), new Int32Array(8)]
    static forwardMultiplier = 0
    minimised = [new Float32Array(8), new Float32Array(8)]
    forwardMinimised = 0

    decode(r, envelope) {
        const count = r.u8()
        this.pairs = [count >> 4, count & 15]
        if (!count) {
            this.unity = [0, 0]
            return
        }
        this.unity = [r.u16(), r.u16()]
        const migrated = r.u8()
        for (let dir = 0; dir < 2; dir++)
            for (let p = 0; p < this.pairs[dir]; p++) {
                this.phases[dir][0][p] = r.u16()
                this.magnitudes[dir][0][p] = r.u16()
            }
        for (let dir = 0; dir < 2; dir++)
            for (let p = 0; p < this.pairs[dir]; p++) {
                if (migrated & ((1 << (dir * 4)) << p)) {
                    this.phases[dir][1][p] = r.u16()
                    this.magnitudes[dir][1][p] = r.u16()
                } else {
                    this.phases[dir][1][p] = this.phases[dir][0][p]
                    this.magnitudes[dir][1][p] = this.magnitudes[dir][0][p]
                }
            }
        if (migrated || this.unity[1] !== this.unity[0]) envelope.decodeSegments(r)
    }

    magnitude(dir, p, t) {
        let alpha = f32(this.magnitudes[dir][0][p] + f32(t * (this.magnitudes[dir][1][p] - this.magnitudes[dir][0][p])))
        alpha = f32(alpha * f32(0.0015258789))
        return f32(1 - f32(Math.pow(10, -alpha / 20)))
    }

    phase(dir, p, t) {
        let f = f32(this.phases[dir][0][p] + f32(t * (this.phases[dir][1][p] - this.phases[dir][0][p])))
        f = f32(f * f32(1.2207031e-4))
        const g = f32(f32(32.703197) * f32(Math.pow(2, f)))
        return f32(f32(g * f32(3.1415927)) / 11025)
    }

    /** Works out the coefficients `t` (0..1) through the sound; returns how many there are. */
    compute(dir, t) {
        if (dir === 0) {
            let unity = f32(this.unity[0] + f32((this.unity[1] - this.unity[0]) * t))
            unity = f32(unity * f32(0.0030517578))
            this.forwardMinimised = f32(Math.pow(0.1, unity / 20))
            Filter.forwardMultiplier = Math.trunc(this.forwardMinimised * 65536)
        }
        const n = this.pairs[dir]
        if (!n) return 0
        const c = this.minimised[dir]
        let u = this.magnitude(dir, 0, t)
        c[0] = f32(f32(-2 * u) * f32(Math.cos(this.phase(dir, 0, t))))
        c[1] = f32(u * u)
        for (let p = 1; p < n; p++) {
            u = this.magnitude(dir, p, t)
            const a = f32(f32(-2 * u) * f32(Math.cos(this.phase(dir, p, t))))
            const b = f32(u * u)
            c[p * 2 + 1] = f32(c[p * 2 - 1] * b)
            c[p * 2] = f32(f32(c[p * 2 - 1] * a) + f32(c[p * 2 - 2] * b))
            for (let k = p * 2 - 1; k >= 2; k--) c[k] = f32(c[k] + f32(f32(c[k - 1] * a) + f32(c[k - 2] * b)))
            c[1] = f32(c[1] + f32(f32(c[0] * a) + b))
            c[0] = f32(c[0] + a)
        }
        if (dir === 0) for (let k = 0; k < n * 2; k++) c[k] = f32(c[k] * this.forwardMinimised)
        for (let k = 0; k < n * 2; k++) Filter.coefficients[dir][k] = Math.trunc(f32(c[k] * 65536))
        return n * 2
    }
}

// The client's wave tables: noise from its own seeded generator isn't reproducible here, so plain
// random noise stands in (only the noise wave uses it, and it sounds the same).
const NOISE = Int32Array.from({ length: 32768 }, () => (Math.random() < 0.5 ? -1 : 1))
const SINE = Int32Array.from({ length: 32768 }, (_, i) => Math.trunc(Math.sin(i / 5215.1903) * 16384))

function wave(amplitude, phase, form) {
    if (form === 1) return (phase & 32767) < 16384 ? amplitude : -amplitude
    if (form === 2) return (SINE[phase & 32767] * amplitude) >> 14
    if (form === 3) return ((amplitude * (phase & 32767)) >> 14) - amplitude
    if (form === 4) return amplitude * NOISE[Math.trunc(phase / 2607) & 32767]
    return 0
}

const mul16 = (a, b) => Number((BigInt(a) * BigInt(b)) >> 16n)

class Instrument {
    oscillatorVolumes = []
    oscillatorPitches = []
    oscillatorDelays = []

    decode(r) {
        this.pitch = new Envelope()
        this.pitch.decode(r)
        this.volume = new Envelope()
        this.volume.decode(r)
        if (r.u8()) {
            r.back()
            this.pitchModifier = new Envelope()
            this.pitchModifier.decode(r)
            this.pitchModifierAmplitude = new Envelope()
            this.pitchModifierAmplitude.decode(r)
        }
        if (r.u8()) {
            r.back()
            this.volumeMultiplier = new Envelope()
            this.volumeMultiplier.decode(r)
            this.volumeMultiplierAmplitude = new Envelope()
            this.volumeMultiplierAmplitude.decode(r)
        }
        if (r.u8()) {
            r.back()
            this.release = new Envelope()
            this.release.decode(r)
            this.attack = new Envelope()
            this.attack.decode(r)
        }
        for (let i = 0; i < 10; i++) {
            const volume = r.uSmart()
            if (!volume) break
            this.oscillatorVolumes[i] = volume
            this.oscillatorPitches[i] = r.sSmart()
            this.oscillatorDelays[i] = r.uSmart()
        }
        this.delayTime = r.uSmart()
        this.delayDecay = r.uSmart()
        this.duration = r.u16()
        this.offset = r.u16()
        this.filter = new Filter()
        this.filterEnvelope = new Envelope()
        this.filter.decode(r, this.filterEnvelope)
    }

    /** `steps` samples of this instrument, played over `length` milliseconds. */
    synthesize(steps, length) {
        const out = new Int32Array(steps)
        if (length < 10) return out
        const d = steps / length
        this.pitch.reset()
        this.volume.reset()
        let pitchModStep = 0
        let pitchModBase = 0
        let pitchModPhase = 0
        if (this.pitchModifier) {
            this.pitchModifier.reset()
            this.pitchModifierAmplitude.reset()
            pitchModStep = Math.trunc(((this.pitchModifier.end - this.pitchModifier.start) * 32.768) / d)
            pitchModBase = Math.trunc((this.pitchModifier.start * 32.768) / d)
        }
        let volModStep = 0
        let volModBase = 0
        let volModPhase = 0
        if (this.volumeMultiplier) {
            this.volumeMultiplier.reset()
            this.volumeMultiplierAmplitude.reset()
            volModStep = Math.trunc(((this.volumeMultiplier.end - this.volumeMultiplier.start) * 32.768) / d)
            volModBase = Math.trunc((this.volumeMultiplier.start * 32.768) / d)
        }
        const phases = []
        const delays = []
        const volumeSteps = []
        const pitchSteps = []
        const pitchBaseSteps = []
        for (let i = 0; i < 5; i++) {
            if (!this.oscillatorVolumes[i]) continue
            phases[i] = 0
            delays[i] = Math.trunc(this.oscillatorDelays[i] * d)
            volumeSteps[i] = (this.oscillatorVolumes[i] << 14) / 100 | 0
            pitchSteps[i] = Math.trunc(
                ((this.pitch.end - this.pitch.start) * 32.768 * Math.pow(1.0057929410678534, this.oscillatorPitches[i])) / d,
            )
            pitchBaseSteps[i] = Math.trunc((this.pitch.start * 32.768) / d)
        }
        for (let at = 0; at < steps; at++) {
            let pitch = this.pitch.next(steps)
            let volume = this.volume.next(steps)
            if (this.pitchModifier) {
                const mod = this.pitchModifier.next(steps)
                const amp = this.pitchModifierAmplitude.next(steps)
                pitch += wave(amp, pitchModPhase, this.pitchModifier.form) >> 1
                pitchModPhase = (pitchModPhase + ((mod * pitchModStep) >> 16) + pitchModBase) | 0
            }
            if (this.volumeMultiplier) {
                const mod = this.volumeMultiplier.next(steps)
                const amp = this.volumeMultiplierAmplitude.next(steps)
                volume = (volume * ((wave(amp, volModPhase, this.volumeMultiplier.form) >> 1) + 32768)) >> 15
                volModPhase = (volModPhase + ((mod * volModStep) >> 16) + volModBase) | 0
            }
            for (let i = 0; i < 5; i++) {
                if (!this.oscillatorVolumes[i]) continue
                const pos = at + delays[i]
                if (pos >= steps) continue
                out[pos] += wave((volume * volumeSteps[i]) >> 15, phases[i], this.pitch.form)
                phases[i] = (phases[i] + ((pitch * pitchSteps[i]) >> 16) + pitchBaseSteps[i]) | 0
            }
        }
        if (this.release) {
            // Gating: the sound switches on and off at a rate that moves between the two envelopes.
            this.release.reset()
            this.attack.reset()
            let counter = 0
            let muted = true
            for (let i = 0; i < steps; i++) {
                const on = this.release.next(steps)
                const off = this.attack.next(steps)
                const threshold = muted
                    ? this.release.start + (((this.release.end - this.release.start) * on) >> 8)
                    : this.release.start + (((this.release.end - this.release.start) * off) >> 8)
                counter += 256
                if (counter >= threshold) {
                    counter = 0
                    muted = !muted
                }
                if (muted) out[i] = 0
            }
        }
        if (this.delayTime > 0 && this.delayDecay > 0) {
            const delay = Math.trunc(this.delayTime * d)
            for (let i = delay; i < steps; i++) out[i] += Math.trunc((out[i - delay] * this.delayDecay) / 100)
        }
        if (this.filter.pairs[0] > 0 || this.filter.pairs[1] > 0) this.applyFilter(out, steps)
        for (let i = 0; i < steps; i++) out[i] = Math.max(-32768, Math.min(32767, out[i]))
        return out
    }

    applyFilter(out, steps) {
        const filter = this.filter
        const env = this.filterEnvelope
        env.reset()
        let t = env.next(steps + 1)
        let m = filter.compute(0, t / 65536)
        let n = filter.compute(1, t / 65536)
        if (steps < m + n) return
        const c0 = Filter.coefficients[0]
        const c1 = Filter.coefficients[1]
        const sample = (i) => {
            let y = mul16(out[i + m], Filter.forwardMultiplier)
            for (let k = 0; k < m; k++) y += mul16(out[i + m - 1 - k], c0[k])
            for (let k = 0; k < Math.min(i, n); k++) y -= mul16(out[i - 1 - k], c1[k])
            return y
        }
        let i = 0
        let until = Math.min(n, steps - m)
        while (i < until) {
            out[i] = sample(i)
            t = env.next(steps + 1)
            i++
        }
        until = 128
        for (;;) {
            if (until > steps - m) until = steps - m
            while (i < until) {
                out[i] = sample(i)
                t = env.next(steps + 1)
                i++
            }
            if (i >= steps - m) {
                while (i < steps) {
                    let y = 0
                    for (let k = i + m - steps; k < m; k++) y += mul16(out[i + m - 1 - k], c0[k])
                    for (let k = 0; k < n; k++) y -= mul16(out[i - 1 - k], c1[k])
                    out[i] = y
                    env.next(steps + 1)
                    i++
                }
                return
            }
            m = filter.compute(0, t / 65536)
            n = filter.compute(1, t / 65536)
            until += 128
        }
    }
}

/** A sound effect's instruments mixed down: 8-bit signed samples at 22050 Hz. */
function render(bytes) {
    const r = reader(bytes)
    const instruments = []
    for (let i = 0; i < 10; i++) {
        if (r.peek() !== 0) {
            const instrument = new Instrument()
            instrument.decode(r)
            instruments.push(instrument)
        } else r.u8()
    }
    const ms = Math.max(0, ...instruments.map((s) => s.duration + s.offset))
    const mixed = new Int8Array(Math.trunc((ms * SAMPLE_RATE) / 1000))
    for (const s of instruments) {
        const length = Math.trunc((s.duration * SAMPLE_RATE) / 1000)
        const start = Math.trunc((s.offset * SAMPLE_RATE) / 1000)
        const samples = s.synthesize(length, s.duration)
        for (let j = 0; j < length && j + start < mixed.length; j++) {
            let v = (samples[j] >> 8) + mixed[j + start]
            if ((v + 128) & -256) v = (v >> 31) ^ 127
            mixed[j + start] = v
        }
    }
    return mixed
}

function wav(samples) {
    const data = Buffer.alloc(samples.length)
    samples.forEach((s, i) => data.writeUInt8((s + 128) & 0xff, i))
    const header = Buffer.alloc(44)
    header.write('RIFF', 0)
    header.writeUInt32LE(36 + data.length, 4)
    header.write('WAVEfmt ', 8)
    header.writeUInt32LE(16, 16)
    header.writeUInt16LE(1, 20)
    header.writeUInt16LE(1, 22)
    header.writeUInt32LE(SAMPLE_RATE, 24)
    header.writeUInt32LE(SAMPLE_RATE, 28)
    header.writeUInt16LE(1, 32)
    header.writeUInt16LE(8, 34)
    header.write('data', 36)
    header.writeUInt32LE(data.length, 40)
    return Buffer.concat([header, data])
}

const config = JSON.parse(readFileSync(path.join(here, 'sounds.json'), 'utf8'))
const cache = await openCache()
mkdirSync(outDir, { recursive: true })
for (const [name, sound] of Object.entries(config.sounds)) {
    const file = await cache.getFile(SOUND_EFFECTS, sound.id, 0)
    const bytes = new Uint8Array(file.content ?? file.def ?? file)
    const samples = render(bytes)
    writeFileSync(path.join(outDir, `${sound.id}.wav`), wav(samples))
    console.log(`${name}: sound ${sound.id}, ${((samples.length / SAMPLE_RATE) * 1000).toFixed(0)} ms`)
}
for (const [name, tune] of Object.entries(config.tunes ?? {})) {
    const beat = Math.round((tune.beatMs / 1000) * SAMPLE_RATE)
    const notes = new Map()
    for (const [id] of tune.notes) {
        if (notes.has(id)) continue
        const file = await cache.getFile(SOUND_EFFECTS, id, 0)
        notes.set(id, render(new Uint8Array(file.content ?? file.def ?? file)))
    }
    // Each note starts where the last one's beats end; one still ringing then is mixed under it.
    const starts = []
    let at = 0
    for (const [id, beats] of tune.notes) {
        starts.push([id, at])
        at += beats * beat
    }
    const length = Math.max(...starts.map(([id, start]) => start + notes.get(id).length))
    const mixed = new Int32Array(length)
    for (const [id, start] of starts) notes.get(id).forEach((v, j) => (mixed[start + j] += v))
    writeFileSync(path.join(outDir, `${name}.wav`), wav(Array.from(mixed, (v) => Math.max(-128, Math.min(127, v)))))
    console.log(`${name}: tune of ${tune.notes.length} notes, ${((length / SAMPLE_RATE) * 1000).toFixed(0)} ms`)
}
process.exit(0)
