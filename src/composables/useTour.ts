// Plays the tour (tour/script.ts): which line is up, the stage as it stands (tour/scene.ts), and
// the line's timed cues. One tour for the whole page, like the other composables' state.
//
// Every line starts from sceneBefore(it), so going back, skipping or jumping to a chapter needs no
// undo. A line's own cues then play on top over time; a cannon shot plays only while its line is
// up, and moving on before it lands leaves the shot already in the scene, just not animated.
import { computed, ref, shallowRef } from 'vue'
import type { Gesture, Spot } from '@/tour/script'
import { actionsOf, apply, CHAPTER_STARTS, LINES, sceneBefore, withoutShot, type Scene } from '@/tour/scene'

/** Bump to show a reworked tour to everyone once. */
const VERSION = 1
const SEEN_KEY = 'bb:tour'

function readSeen(): boolean {
    try {
        return Number(localStorage.getItem(SEEN_KEY)) >= VERSION
    } catch {
        return true
    }
}

function markSeen() {
    try {
        localStorage.setItem(SEEN_KEY, String(VERSION))
    } catch {
        // A blocked localStorage only means the tour may open again next visit.
    }
}

const open = ref(false)
/**
 * A first visit asks before the tour starts: the browser lets his voice and music play only after
 * a click on the page, so the click on "Start the tour" is what lets him be heard from his first line.
 */
const invited = ref(false)
const index = ref(0)
const scene = shallowRef<Scene>(sceneBefore(0))
const spotlight = ref<Spot | null>(null)
/** Changes with every gesture, so the same one can play twice in a row. */
const gesture = ref<{ name: Gesture; nonce: number } | null>(null)
const overhead = ref<{ text: string; nonce: number } | null>(null)
/**
 * A cannon shot for the stage to play: open the fire card on `coord`, press Fire `press` ms later,
 * and it flies after `countdown` ms. `carries`: it goes on into the next line.
 */
const fireRequest = ref<{ coord: string; press: number; countdown: number; carries: boolean; nonce: number } | null>(null)
/** Changes when the stage must drop what it's animating (going back, jumping). */
const resetNonce = ref(0)

/** The countdown before a shot flies; the live game's is 9 s, too long to sit through here. */
const FIRE_COUNTDOWN_MS = 1600

let nonce = 0
let timers: ReturnType<typeof setTimeout>[] = []

function clearTimers() {
    for (const t of timers) clearTimeout(t)
    timers = []
}

function run(action: ReturnType<typeof actionsOf>[number]) {
    switch (action.kind) {
        case 'spotlight':
            spotlight.value = action.target
            return
        case 'gesture':
            gesture.value = { name: action.gesture, nonce: ++nonce }
            return
        case 'say':
            overhead.value = { text: action.text, nonce: ++nonce }
            return
        case 'fire':
            // The scene takes the shot once the stage fires it (see landFire).
            fireRequest.value = {
                coord: action.coord,
                press: action.press ?? 1100,
                countdown: action.countdown ?? FIRE_COUNTDOWN_MS,
                carries: action.carries ?? false,
                nonce: ++nonce,
            }
            return
        default:
            scene.value = apply(scene.value, action)
    }
}

/** Starts line `to`: the stage as it stands then, his gesture, and the line's cues on their clocks. */
function play(to: number, { jump }: { jump: boolean }) {
    clearTimers()
    // A shot that carries on into this line keeps going (still to be fired, or flying), and the
    // stage leaves it out until it's fired. Any other shot still waiting to be fired is cut off by
    // any move; one already flying may land.
    const carried = !jump && fireRequest.value?.carries ? fireRequest.value : null
    if (!carried && (jump || fireRequest.value)) resetNonce.value++
    if (!carried) fireRequest.value = null
    // Into the next line only: a further move cuts it off like any other.
    else carried.carries = false
    spotlight.value = null
    overhead.value = null
    index.value = to
    scene.value = carried ? withoutShot(sceneBefore(to), carried.coord) : sceneBefore(to)
    const { line } = LINES[to]!
    if (line.gesture) gesture.value = { name: line.gesture, nonce: ++nonce }
    for (const cue of line.cues ?? []) timers.push(setTimeout(() => run(cue.action), cue.at))
}

/** The stage fired the requested shot: it's in the scene now, for the board to animate. */
function landFire(coord: string) {
    if (fireRequest.value?.coord !== coord) return
    fireRequest.value = null
    scene.value = apply(scene.value, { kind: 'fire', coord })
}

function start(at = 0) {
    // Seen once it starts, so reloading the page mid-tour doesn't open it again.
    markSeen()
    invited.value = false
    open.value = true
    play(at, { jump: true })
}

function close() {
    clearTimers()
    open.value = false
    fireRequest.value = null
    spotlight.value = null
    markSeen()
}

function next() {
    if (index.value + 1 >= LINES.length) close()
    else play(index.value + 1, { jump: false })
}

function back() {
    if (index.value > 0) play(index.value - 1, { jump: true })
}

function jumpTo(chapter: number) {
    play(CHAPTER_STARTS[chapter] ?? 0, { jump: true })
}

/** This browser hasn't finished (or skipped) the tour yet, so a first visit will open it. */
function unseen() {
    return !readSeen()
}

/** Offers the tour on a first visit; afterwards only "How to play" opens it. */
function startIfNew() {
    if (!open.value && !readSeen()) invited.value = true
}

/** "Not now" on the first visit's offer: "How to play" still opens it later. */
function decline() {
    invited.value = false
    markSeen()
}

export function useTour() {
    return {
        open,
        invited,
        /** The tour, or the offer of it, is on screen. */
        busy: computed(() => open.value || invited.value),
        index,
        scene,
        spotlight,
        gesture,
        overhead,
        fireRequest,
        resetNonce,
        current: computed(() => LINES[index.value]!),
        chapter: computed(() => LINES[index.value]!.chapter),
        isLast: computed(() => index.value === LINES.length - 1),
        start,
        startIfNew,
        decline,
        unseen,
        close,
        next,
        back,
        jumpTo,
        landFire,
    }
}
