// A dropped-in sound effect is a nice-to-have — never let a missing file or a
// blocked autoplay attempt break an attack animation. Always fire-and-forget.

import { readonly, ref, watch } from 'vue'
import { joinSoundTabs, type SoundTabs } from '@/utils/soundTab'

const VOLUME_KEY = 'bb:sfx-volume'
const PREMUTE_KEY = 'bb:sfx-premute' // level to restore when un-muting

function clamp01(n: number) {
    return Math.min(1, Math.max(0, n))
}

function readStoredVolume(): number {
    try {
        const raw = localStorage.getItem(VOLUME_KEY)
        if (raw !== null) {
            const n = Number(raw)
            if (Number.isFinite(n)) return clamp01(n)
        }
    } catch {
        // localStorage can be unavailable (private mode, etc.) — fall through.
    }
    return 1
}

// 0–1 multiplier applied to every attack sound played through playSound().
// Persisted so the choice survives a reload, same as the selected team.
const volume = ref(readStoredVolume())

// Sounds still playing right now. An <audio> element's volume is a snapshot
// taken when it starts, so without tracking them a change to the master volume
// would only affect the *next* sound — leaving a shot's call blaring after a mute.
const playing = new Set<HTMLAudioElement>()

watch(volume, (v) => {
    try {
        localStorage.setItem(VOLUME_KEY, String(v))
    } catch {
        // Persisting is best-effort only.
    }
    if (music) {
        if (v === 0) stopMusic()
        else applyMusicVolume()
    }
    // Copy first: silencing a sound removes it from the set as we iterate.
    for (const audio of [...playing]) {
        if (v === 0) {
            // Muting stops outright rather than playing on silently, matching
            // playSound()'s refusal to start anything while muted.
            audio.pause()
            playing.delete(audio)
        } else {
            audio.volume = v
        }
    }
})

/** Reactive, read-only view of the master volume (0–1). */
export function useMasterVolume() {
    return readonly(volume)
}

export function getMasterVolume() {
    return volume.value
}

export function setMasterVolume(v: number) {
    volume.value = clamp01(v)
}

export function isMuted() {
    return volume.value === 0
}

/** Mute drops to 0 and remembers the level; un-mute restores it. */
export function toggleMute() {
    if (volume.value > 0) {
        try {
            localStorage.setItem(PREMUTE_KEY, String(volume.value))
        } catch {
            // best-effort
        }
        volume.value = 0
        return
    }
    let restore = 0.8
    try {
        const raw = localStorage.getItem(PREMUTE_KEY)
        const n = raw === null ? NaN : Number(raw)
        if (Number.isFinite(n) && n > 0) restore = clamp01(n)
    } catch {
        // best-effort
    }
    volume.value = restore
}

// Set by the pop-out feed window. It shares the game-data service (and so the
// attack siren) with the main page; without this, a player with both open hears
// every sound twice. Per window: the popup has its own copy of this module.
let silenced = false

// Only one of the site's open tabs plays sound (utils/soundTab.ts). Joined at the end of the module,
// once the music it may cut is set up.
let soundTab = true
let tabs: SoundTabs | null = null

export function silenceThisWindow() {
    silenced = true
    tabs?.leave()
}

/** Checks which tab plays sound against the tabs still open; await it before a sound that matters. */
export function refreshSoundTab(): Promise<void> {
    return tabs?.refresh() ?? Promise.resolve()
}

function quiet() {
    return silenced || !soundTab || volume.value === 0
}

export function playSound(path: string) {
    try {
        if (quiet()) return
        const audio = new Audio(path)
        audio.volume = volume.value
        playing.add(audio)

        const release = () => {
            playing.delete(audio)
            audio.removeEventListener('ended', release)
            audio.removeEventListener('error', release)
        }
        audio.addEventListener('ended', release)
        audio.addEventListener('error', release)

        audio.play().catch(() => {
            // Autoplay can still be refused in some contexts; ignore silently.
            release()
        })
    } catch {
        // Ignore — construction itself can throw in unsupported environments.
    }
}

// ── Music under an attack ──
// One track at a time, faded in and out, under the attack's sounds and following the master
// volume. Attacks that want the same track share it: a second Doom while the first is still on
// keeps the music going rather than starting it again, and it fades only once neither wants it.

/** Fades, in ms. */
const MUSIC_FADE_IN = 600
const MUSIC_FADE_OUT = 1500
const MUSIC_STEP = 50

let music: {
    path: string
    audio: HTMLAudioElement
    /** How loud the track plays at full master volume, 0–1. */
    level: number
    /** Where its fade is (0 silent, 1 full) and where it's heading. */
    fade: number
    target: number
    holders: number
    timer: ReturnType<typeof setInterval> | null
} | null = null

function applyMusicVolume() {
    if (music) music.audio.volume = clamp01(music.level * volume.value * music.fade)
}

function stopMusic() {
    if (!music) return
    if (music.timer) clearInterval(music.timer)
    music.audio.pause()
    music = null
}

/** Fades the music towards `target` (0 or 1) over `ms`; it stops once faded out. */
function fadeMusic(target: number, ms: number) {
    const current = music
    if (!current) return
    current.target = target
    if (current.timer) clearInterval(current.timer)
    const step = MUSIC_STEP / ms
    current.timer = setInterval(() => {
        if (music !== current) return clearInterval(current.timer!)
        current.fade = target > current.fade ? Math.min(target, current.fade + step) : Math.max(target, current.fade - step)
        applyMusicVolume()
        if (current.fade !== target) return
        clearInterval(current.timer!)
        current.timer = null
        if (target === 0) stopMusic()
    }, MUSIC_STEP)
}

/**
 * Starts `path` fading in at `level` (0–1 at full master volume), or keeps it going if it's on
 * already; another track fades out first. Returns what lets it go: once everyone who asked for it
 * has, it fades out. Like playSound, it never throws and stays silent when it can't play.
 */
export function playMusic(path: string, level: number): () => void {
    let released = false
    const release = () => {
        if (released) return
        released = true
        if (music?.path !== path) return
        music.holders--
        if (music.holders <= 0) fadeMusic(0, MUSIC_FADE_OUT)
    }
    try {
        if (quiet()) return release
        if (music?.path === path) {
            music.holders++
            fadeMusic(1, MUSIC_FADE_IN)
            return release
        }
        stopMusic()
        const audio = new Audio(path)
        music = { path, audio, level, fade: 0, target: 1, holders: 1, timer: null }
        applyMusicVolume()
        const playing = music
        audio.addEventListener('ended', () => {
            if (music === playing) stopMusic()
        })
        audio.play().catch(() => {
            if (music === playing) stopMusic()
        })
        fadeMusic(1, MUSIC_FADE_IN)
    } catch {
        // Ignore: a silent attack is fine.
    }
    return release
}

/**
 * Cuts the music at once, for a tab going into the background: the attack it plays under is skipped
 * there (BattleshipBoard.vue), and a fade-out would crawl, the browser slowing its timer to once a
 * second. Calls and other sounds play on: they're short, and the call is how a player in another
 * tab hears that a shot is coming.
 */
export function stopMusicNow() {
    stopMusic()
}

let audioContext: AudioContext | null = null

/**
 * A soft footstep crunching on snow, made on the fly. The game has no footstep sound for players
 * to borrow, so this one is synthesised: a short burst of grainy noise through a band-pass for
 * the crunch, over a low thud for the weight.
 */
export function playFootstep() {
    try {
        if (quiet()) return
        audioContext ??= new AudioContext()
        const ctx = audioContext
        // A suspended context's clock stands still, so steps scheduled while it wakes would all
        // land at once when it does. Skip them instead; the next step plays on time.
        if (ctx.state !== 'running') {
            ctx.resume().catch(() => {})
            return
        }
        const now = ctx.currentTime
        const length = 0.13
        const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate)
        const data = buffer.getChannelData(0)
        // Gated noise sounds like packed snow giving way rather than a hiss.
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.3 ? 1 : 0.2)

        const layer = (type: BiquadFilterType, frequency: number, peak: number, decay: number) => {
            const source = ctx.createBufferSource()
            source.buffer = buffer
            const filter = ctx.createBiquadFilter()
            filter.type = type
            filter.frequency.value = frequency
            filter.Q.value = 0.8
            const gain = ctx.createGain()
            gain.gain.setValueAtTime(0.0001, now)
            gain.gain.exponentialRampToValueAtTime(peak * volume.value, now + 0.01)
            gain.gain.exponentialRampToValueAtTime(0.0001, now + decay)
            source.connect(filter).connect(gain).connect(ctx.destination)
            source.start(now)
            source.stop(now + length)
        }
        layer('bandpass', 1500 + Math.random() * 600, 0.32, length)
        layer('lowpass', 180, 0.5, 0.08)
    } catch {
        // Web Audio can be missing or refused; a silent step is fine.
    }
}

// Losing the sound to another tab cuts the music, which belongs to an attack that tab plays now.
if (typeof window !== 'undefined') {
    tabs = joinSoundTabs((mine) => {
        soundTab = mine
        if (!mine) stopMusic()
    })
}
