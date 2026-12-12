// Staging for SledDrop: Earl Grey sledging across the sky over the board, where he drops the
// present, where he comes down, and what he says when. In CSS pixels and client ticks (20 ms), so
// it can be tested without a renderer.
import { seededPick } from './seeded'

/** His lines: each a clip of his voice (public/voice/sled/<id>.ogg, cut from tools/voice) and its length. */
export const SLED_LINES = {
    'ho-ho-ho': { text: 'Ho, ho, ho! Special delivery!', ms: 3040 },
    present: { text: 'One present for the enemy fleet.', ms: 2400 },
    chimney: { text: 'Mind the chimney!', ms: 1190 },
    whee: { text: 'Whee!', ms: 1250 },
    steer: { text: 'I really must learn to steer this thing.', ms: 2690 },
} as const

export type SledLine = keyof typeof SLED_LINES

const TICK_MS = 20
/** A line's length in client ticks. */
export const lineTicks = (line: SledLine) => Math.ceil(SLED_LINES[line].ms / TICK_MS)

/** His greeting, as he comes into view. */
export const GREET_AT = 2
/** He's in the sky this long before the drop: his greeting is over before his drop line. */
export const DROP_AT = 180
/** The present falls this long. */
export const FALL = 32
/** His drop line starts a little before the drop. */
export const DROP_LINE_BEFORE = 20
/** A breath between one line and the next. */
export const LINE_GAP = 6
/** He comes down out of control over this long, and crashes. */
export const SWOOP = 50

export interface SledPlan {
    /** CSS pixels per game unit, for him and the sled. */
    scale: number
    /** 1 when he flies left to right. */
    dir: 1 | -1
    /** Where his sled runs across the sky (the feet line), and where he enters. */
    skyY: number
    fromX: number
    /** Pixels per tick across the sky. */
    speed: number
    /** Where the present leaves the sled: above the cell, a little ahead, so it falls forward onto it. */
    releaseX: number
    /** His line as it drops. */
    dropLine: Extract<SledLine, 'present' | 'chimney'>
    /** When he starts down: after his drop line. */
    swoopAt: number
    /** Where he comes down and crashes: past the cell, as far as the screen allows. */
    crash: { x: number; y: number }
    crashAt: number
    /** How far past the release he gets: he eases off after the drop, to come down on screen. */
    coast: number
    /** How big the present is, against him. */
    presentPx: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for an Earl Grey `modelHeight` game units tall. He flies in from the far
 * side (so there's sky for his greeting before the drop), high over the cell, and comes down a
 * little past it.
 */
export function planSled(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    seed: number,
): SledPlan {
    const heightPx = clamp(cell.size * 2, 90, 170)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.6
    const dir: 1 | -1 = cell.x > viewport.width / 2 ? 1 : -1
    // High over the cell, but on screen.
    const skyY = Math.min(cell.y - cell.size, Math.max(heightPx * 0.9, cell.y - cell.size * 3.5))
    const fromX = dir === 1 ? -half * 2 : viewport.width + half * 2
    // Released a little behind the cell, it drifts forward onto it as it falls.
    const drift = cell.size * 0.6
    const releaseX = cell.x - dir * drift
    const speed = Math.abs(releaseX - fromX) / DROP_AT

    const dropLine = seededPick(['present', 'chimney'] as const, seed, 'sled-drop-line')
    const swoopAt = DROP_AT - DROP_LINE_BEFORE + lineTicks(dropLine) + LINE_GAP
    const crashAt = swoopAt + SWOOP
    // Easing off from his flying speed, he'd cover half of speed x time; less if the screen ends first.
    const room = dir === 1 ? viewport.width - half - releaseX : releaseX - half
    const coast = clamp(Math.min(room, (speed * (crashAt - DROP_AT)) / 2), 0, Infinity)
    const crash = { x: releaseX + dir * coast, y: clamp(cell.y + cell.size * 1.2, heightPx, viewport.height - 8) }

    return { scale, dir, skyY, fromX, speed, releaseX, dropLine, swoopAt, crash, crashAt, coast, presentPx: cell.size * 0.6 }
}

/**
 * Where his sled is `t` ticks in: across the sky at a steady speed to the drop, then easing off as
 * he coasts on, and from the swoop falling (faster and faster, as if he's lost his grip) to the
 * crash, where it stays.
 */
export function sledAt(plan: SledPlan, t: number): { x: number; y: number } {
    if (t <= DROP_AT) return { x: plan.fromX + plan.dir * plan.speed * t, y: plan.skyY }
    const u = Math.min(1, (t - DROP_AT) / (plan.crashAt - DROP_AT))
    const x = plan.releaseX + plan.dir * plan.coast * (1 - (1 - u) * (1 - u))
    const k = clamp((t - plan.swoopAt) / SWOOP, 0, 1)
    return { x, y: plan.skyY + (plan.crash.y - plan.skyY) * k * k }
}
