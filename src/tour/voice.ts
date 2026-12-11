// Earl Grey's voice in the tour: one clip per chatbox line (public/voice/tour/, cut by
// tools/voice/split.mjs). One voice at a time: a new line fades the last clip out at once, so
// clicking through never stacks voices. It plays at the tour's own volume (settings.ts).
import { watch } from 'vue'
import { tourVolume, volumeStep } from './settings'
import recorded from './voice.json'

/** Long enough that a cut-off clip doesn't click, short enough to sound like a cut. */
const STOP_MS = 80

const clips: Record<string, { text: string; ms: number }> = recorded

/**
 * How long line `id`'s clip runs, or null when it has none: a line reworded since it was recorded
 * stays silent rather than say the old words.
 */
export function clipMs(id: string, text: string): number | null {
    const clip = clips[id]
    return clip && clip.text === text ? clip.ms : null
}

/** One loaded copy of each clip; each play is a clone, so a clip fading out can start again. */
const loaded = new Map<string, HTMLAudioElement>()
let speaking: HTMLAudioElement | null = null

function source(id: string): HTMLAudioElement {
    let audio = loaded.get(id)
    if (!audio) {
        audio = new Audio(`${import.meta.env.BASE_URL}voice/tour/${id}.ogg`)
        audio.preload = 'auto'
        loaded.set(id, audio)
    }
    return audio
}

/** Starts loading a clip, so it plays without a gap when its line comes. */
export function preload(id: string) {
    if (clips[id]) source(id)
}

/** Says clip `id`, cutting off whatever he was saying; false when he can't be heard. */
export function speak(id: string): boolean {
    silence()
    if (!clips[id] || tourVolume() === 0) return false
    const clip = source(id).cloneNode() as HTMLAudioElement
    clip.volume = tourVolume()
    const done = () => {
        if (speaking === clip) speaking = null
    }
    clip.addEventListener('ended', done, { once: true })
    clip.addEventListener('error', done, { once: true })
    speaking = clip
    // A refused start (no click on the page yet, on a first visit) just leaves him silent.
    clip.play().catch(done)
    return true
}

/** Stops him mid-sentence, with a quick fade. */
export function silence() {
    const clip = speaking
    if (!clip) return
    speaking = null
    const from = clip.volume
    const start = performance.now()
    const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / STOP_MS))
        clip.volume = from * (1 - t)
        if (t < 1) requestAnimationFrame(step)
        else clip.pause()
    }
    requestAnimationFrame(step)
}

// The tour's volume buttons reach him mid-sentence too.
watch(volumeStep, () => {
    if (!speaking) return
    if (tourVolume() === 0) silence()
    else speaking.volume = tourVolume()
})
