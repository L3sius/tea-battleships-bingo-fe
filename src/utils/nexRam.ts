// Staging for NexRam: where Ram Effect walks in from to call Nex out, where she appears, where the
// ram he becomes runs off to, and what everyone says. In CSS pixels and client ticks (20 ms), so it
// can be tested without a renderer.
import { seededPick } from './seeded'
import { WALK_UNITS_PER_TICK } from './soloH'

/** The longest he walks in, in client ticks. From further away he starts on screen and fades in. */
export const MAX_WALK_TICKS = 90
/** The ram bolts at a sprint: this many times his walking pace. */
export const RAM_PACE = 3
/** Nex stands this much taller than him: a boss, but kept to the board. */
export const NEX_SIZE = 1.5

export interface NexRamPlan {
    /** CSS pixels per game unit, for him and the ram (Nex is NEX_SIZE times this). */
    scale: number
    /** 1 when he comes in from the left (facing right), -1 the other way round. */
    dir: 1 | -1
    him: {
        /** Where he stops: on the cell, which is where the curse lands. */
        x: number
        feetY: number
        fromX: number
        walkTicks: number
        /** He starts on screen (the edge was too far to walk from), so he fades in there. */
        onScreen: boolean
    }
    /** Where Nex appears: past the cell, facing him. */
    nex: { x: number; feetY: number }
    /** The ram runs back the way he came, off the screen, or fades out on the way if that's far. */
    ram: { toX: number; ticks: number }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a Ram Effect `modelHeight` game units tall. He comes in from the side
 * with more room and stops on the cell; Nex appears on the other side of it, kept on screen.
 */
export function planNexRam(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
): NexRamPlan {
    const heightPx = clamp(cell.size * 1.8, 80, 170)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.35
    const dir: 1 | -1 = viewport.width - cell.x >= cell.x ? -1 : 1
    const x = cell.x
    const feetY = cell.y + cell.size * 0.2

    const walk = WALK_UNITS_PER_TICK * scale * 1.5
    const edgeX = dir === 1 ? -half * 2 : viewport.width + half * 2
    const way = Math.abs(x - edgeX)
    const walkTicks = Math.min(MAX_WALK_TICKS, Math.ceil(way / walk))
    const onScreen = way > walkTicks * walk
    const fromX = onScreen ? x - dir * walkTicks * walk : edgeX

    const nexHalf = half * NEX_SIZE
    const gap = clamp(cell.size * 2.4, 100, 260)
    const nex = { x: clamp(x + dir * gap, nexHalf, viewport.width - nexHalf), feetY: feetY - cell.size * 0.15 }

    const run = walk * RAM_PACE
    const ticks = Math.min(MAX_WALK_TICKS, Math.ceil(way / run))
    return { scale, dir, him: { x, feetY, fromX, walkTicks, onScreen }, nex, ram: { toX: x - dir * ticks * run, ticks } }
}

/** The name over his head while he's himself, and over the ram once he isn't. */
export const HIS_NAME = 'Terroristen'
export const RAM_NAME = 'Ram Effect'

/** What he shouts on his way in. */
export const CHALLENGE_LINES = [
    'Nex! Come out and fight me!',
    "I've come for you, Nex!",
    'Nex! One-on-one, right here!',
    'Where are you, Nex? Scared?',
    'Nex! Your reign ends today!',
] as const

/** Nex, once she's seen who's calling. */
export const TAUNT_LINES = [
    'Hahaha! You? Challenge ME?',
    'AT LAST! ...oh. Just you.',
    'Hahaha! Is this a joke?',
    'A lone mortal? How amusing!',
    'You dare? Hahaha!',
] as const

/** Nex as she casts: her own line from the fight. */
export const CAST_LINE = 'Fill my soul with smoke!'

/** Nex, watching the ram run. */
export const PARTING_LINES = [
    'There is... NO ESCAPE!',
    'Run, little ram!',
    'Baa-ck to your flock!',
    'Ewe will make a fine rug.',
    'Embrace darkness... and grass.',
] as const

/** What the ram has to say about it. */
export const RAM_LINES = ['Baa!', 'Baa?!', 'Baaaaa!!'] as const

/** Everyone's lines for the shot with this seed: the same for every viewer. */
export function nexRamLines(seed: number) {
    return {
        challenge: seededPick(CHALLENGE_LINES, seed, 'ram-challenge'),
        taunt: seededPick(TAUNT_LINES, seed, 'nex-taunt'),
        cast: CAST_LINE,
        parting: seededPick(PARTING_LINES, seed, 'nex-parting'),
        baa: seededPick(RAM_LINES, seed, 'ram-baa'),
    }
}
