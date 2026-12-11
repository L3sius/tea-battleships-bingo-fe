// The tour's own controls, remembered in this browser: its volume (Earl's voice and its music, apart
// from the site's sound effects) and whether it moves on by itself when he finishes a line.
import { ref, watch } from 'vue'

const VOLUME_KEY = 'bb:tour-volume'
const AUTOPLAY_KEY = 'bb:tour-autoplay'

/** The volume buttons' steps: off, then five levels. */
export const VOLUME_STEPS = 5

function read<T>(key: string, parse: (raw: string) => T | null, fallback: T): T {
    try {
        const raw = localStorage.getItem(key)
        return (raw === null ? null : parse(raw)) ?? fallback
    } catch {
        return fallback
    }
}

function keep(key: string, value: string) {
    try {
        localStorage.setItem(key, value)
    } catch {
        // A blocked localStorage only forgets the choice next visit.
    }
}

/** 0 (off) to VOLUME_STEPS. */
export const volumeStep = ref(
    read(VOLUME_KEY, (raw) => {
        const n = Number(raw)
        return Number.isInteger(n) && n >= 0 && n <= VOLUME_STEPS ? n : null
    }, 4),
)
watch(volumeStep, (v) => keep(VOLUME_KEY, String(v)))

/** On by default: he talks the tour through, and a click still moves on at once. */
export const autoplay = ref(read(AUTOPLAY_KEY, (raw) => (raw === '1' ? true : raw === '0' ? false : null), true))
watch(autoplay, (on) => keep(AUTOPLAY_KEY, on ? '1' : '0'))

/** The volume as a 0–1 gain. */
export const tourVolume = () => volumeStep.value / VOLUME_STEPS

export function louder() {
    volumeStep.value = Math.min(VOLUME_STEPS, volumeStep.value + 1)
}

export function quieter() {
    volumeStep.value = Math.max(0, volumeStep.value - 1)
}
