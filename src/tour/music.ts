// The tour's music: a faint winter music box, composed here and rendered once in the browser (an
// original tune, so there is no file to fetch or licence to mind). A slow waltz in B minor: bell
// arpeggios over a soft pad, a little melody on top, all in a wash of reverb. It loops seamlessly
// and sits well under Earl's voice, following the tour's volume.
import { watch } from 'vue'
import { tourVolume, volumeStep } from './settings'

/** How loud the loudest moment of the music plays, at full tour volume: faint, by design. */
const LEVEL = 0.07
const FADE_S = 1.6

const BEAT = 60 / 84
const BAR = 3 * BEAT
/** Two passes of eight bars: the second with a sparser melody. */
const BARS = 16
const LOOP = BARS * BAR
/** Reverb tail rendered past the loop, then folded onto its start, so the seam never shows. */
const TAIL = 4
/** Rendered at this rate (it's muffled above 3.8 kHz anyway), which halves the time it takes. */
const RATE = 22050

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Bm G D A | Bm G Em F#: each chord's notes, low to high. */
const CHORDS = [
    [59, 62, 66, 71],
    [55, 59, 62, 67],
    [62, 66, 69, 74],
    [57, 61, 64, 69],
    [59, 62, 66, 71],
    [55, 59, 62, 67],
    [64, 67, 71, 76],
    [54, 58, 61, 66],
]
/** One note a beat, three a bar. */
const MELODY = [
    [78, 76, 74],
    [74, 71, 74],
    [81, 78, 76],
    [76, 73, 69],
    [78, 83, 81],
    [79, 78, 74],
    [76, 79, 78],
    [73, 70, 73],
]
/** Up and back down the chord, in quavers. */
const ARPEGGIO = [0, 1, 2, 3, 2, 1]

/** A struck tine: a few partials, each dying away, the higher ones faster. */
function bell(ctx: BaseAudioContext, out: AudioNode, at: number, freq: number, gain: number, decay: number) {
    for (const [ratio, level, life] of [
        [1, 1, 1],
        [2, 0.28, 0.5],
        [3.01, 0.08, 0.3],
        [4.2, 0.04, 0.2],
    ] as const) {
        const osc = ctx.createOscillator()
        osc.frequency.value = freq * ratio
        const env = ctx.createGain()
        env.gain.setValueAtTime(0, at)
        env.gain.linearRampToValueAtTime(gain * level, at + 0.004)
        env.gain.exponentialRampToValueAtTime(0.0001, at + decay * life)
        osc.connect(env).connect(out)
        osc.start(at)
        osc.stop(at + decay * life + 0.05)
    }
}

/** A soft held chord, swelling in and out over the bar. */
function pad(ctx: BaseAudioContext, out: AudioNode, at: number, notes: number[], length: number) {
    for (const note of notes) {
        const osc = ctx.createOscillator()
        osc.type = 'triangle'
        osc.frequency.value = hz(note)
        osc.detune.value = (note % 3) - 1
        const env = ctx.createGain()
        env.gain.setValueAtTime(0, at)
        env.gain.linearRampToValueAtTime(0.035, at + length * 0.4)
        env.gain.linearRampToValueAtTime(0, at + length + 0.6)
        osc.connect(env).connect(out)
        osc.start(at)
        osc.stop(at + length + 0.7)
    }
}

/** A long, dark hall: noise dying away, a little longer on one side than the other. */
function hall(ctx: BaseAudioContext, seconds: number): AudioBuffer {
    const length = Math.round(ctx.sampleRate * seconds)
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate)
    let seed = 7
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    for (let c = 0; c < 2; c++) {
        const data = impulse.getChannelData(c)
        for (let i = 0; i < length; i++) data[i] = random() * (1 - i / length) ** (c ? 2.6 : 2.4)
    }
    return impulse
}

async function compose(sampleRate: number): Promise<AudioBuffer> {
    const ctx = new OfflineAudioContext(2, Math.ceil((LOOP + TAIL) * sampleRate), sampleRate)
    const dry = ctx.createGain()
    dry.gain.value = 0.7
    const reverb = ctx.createConvolver()
    reverb.buffer = hall(ctx, 3.2)
    const wet = ctx.createGain()
    wet.gain.value = 0.5
    // Muffled a touch: a music box heard from the next room, not under your nose.
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 3800
    dry.connect(tone)
    dry.connect(reverb).connect(wet).connect(tone)
    tone.connect(ctx.destination)

    for (let bar = 0; bar < BARS; bar++) {
        const at = bar * BAR
        const chord = CHORDS[bar % 8]!
        const second = bar >= 8
        pad(ctx, dry, at, [chord[0]! - 12, chord[1]!, chord[2]!], BAR)
        bell(ctx, dry, at, hz(chord[0]! - 24), 0.25, 2.4)
        ARPEGGIO.forEach((step, i) => bell(ctx, dry, at + i * (BEAT / 2), hz(chord[step]! + 12), i ? 0.07 : 0.1, 1.6))
        MELODY[bar % 8]!.forEach((note, beat) => {
            if (second && beat > 0) return
            bell(ctx, dry, at + beat * BEAT, hz(note), 0.16, 2.6)
        })
    }

    const rendered = await ctx.startRendering()
    // Fold the tail over the start, then scale the loudest sample to 1.
    const loop = new AudioBuffer({ numberOfChannels: 2, length: Math.round(LOOP * sampleRate), sampleRate })
    let peak = 0
    for (let c = 0; c < 2; c++) {
        const from = rendered.getChannelData(c)
        const to = loop.getChannelData(c)
        for (let i = 0; i < from.length; i++) to[i % to.length]! += from[i]!
        for (const v of to) peak = Math.max(peak, Math.abs(v))
    }
    for (let c = 0; c < 2; c++) {
        const data = loop.getChannelData(c)
        for (let i = 0; i < data.length; i++) data[i]! /= peak || 1
    }
    return loop
}

let ctx: AudioContext | null = null
let master: GainNode | null = null
let source: AudioBufferSourceNode | null = null
let tune: Promise<AudioBuffer> | null = null
let wanted = false

const level = () => LEVEL * tourVolume()

/** Browsers start audio only after a click: try again on the next one. */
function resumeOnGesture() {
    const resume = () => {
        window.removeEventListener('pointerdown', resume, true)
        window.removeEventListener('keydown', resume, true)
        if (wanted) void ctx?.resume()
    }
    window.addEventListener('pointerdown', resume, true)
    window.addEventListener('keydown', resume, true)
}

/** Fades the music in, starting it if need be. */
export async function startMusic() {
    wanted = true
    try {
        ctx ??= new AudioContext()
        if (ctx.state === 'suspended') {
            void ctx.resume()
            resumeOnGesture()
        }
        if (!master) {
            master = ctx.createGain()
            master.connect(ctx.destination)
        }
        tune ??= compose(RATE)
        const buffer = await tune
        if (!wanted || source) return fadeTo(level())
        source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(master)
        master.gain.value = 0
        source.start()
        fadeTo(level())
    } catch {
        // No Web Audio: the tour carries on without music.
    }
}

/** Fades the music out and stops it. */
export function stopMusic() {
    wanted = false
    if (!ctx || !source) return
    const playing = source
    source = null
    fadeTo(0)
    playing.stop(ctx.currentTime + FADE_S)
}

function fadeTo(to: number) {
    if (!ctx || !master) return
    const now = ctx.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setValueAtTime(master.gain.value, now)
    master.gain.linearRampToValueAtTime(to, now + FADE_S)
}

watch(volumeStep, () => {
    if (wanted && ctx && master) {
        const now = ctx.currentTime
        master.gain.cancelScheduledValues(now)
        master.gain.setTargetAtTime(level(), now, 0.1)
    }
})
