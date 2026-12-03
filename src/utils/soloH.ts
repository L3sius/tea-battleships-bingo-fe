// Staging for SoloHAttack: where Solo H walks in from, where he stands to cast, how big he is
// and what he says after. All in CSS pixels and client ticks (20 ms), so it can be tested
// without a renderer.
import type { ShotResult } from '@/api/types'

/** A player walks a tile (128 units) every game tick (30 client ticks), and runs two. */
export const WALK_UNITS_PER_TICK = 128 / 30
export const RUN_UNITS_PER_TICK = 256 / 30
/** The longest he runs in, in client ticks. From further away he starts on screen and fades in. */
export const MAX_RUN_TICKS = 150
/** How long he wanders off for, fading out as he goes. */
export const WALK_OUT_TICKS = 100

export interface SoloHPlan {
    /** CSS pixels per game unit. */
    scale: number
    /** 1 when he stands left of the cell and faces right, -1 the other way round. */
    dir: 1 | -1
    standX: number
    feetY: number
    runIn: { fromX: number; ticks: number; onScreen: boolean }
    /** He leaves at a walk, the way he came, fading out by the end. */
    walkOut: { toX: number; ticks: number }
    /** Scale for the ice effects, so the block fits over one cell. */
    iceScale: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the entrance for a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`. `modelHeight` and `iceWidth` are the character's and the ice block's size
 * in game units. He stands on the side of the cell towards the nearer edge of the screen, so his
 * run in is short, unless the cell is too close to that edge to fit him; then the far side. He
 * runs in from the edge behind him and wanders back off that way.
 */
export function planSoloH(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    iceWidth: number,
): SoloHPlan {
    const heightPx = clamp(cell.size * 2.6, 120, 230)
    const scale = heightPx / modelHeight
    const halfWidth = heightPx * 0.35
    const gap = clamp(cell.size * 2.2, 90, 200)
    const nearLeft = cell.x < viewport.width / 2
    const room = nearLeft ? cell.x : viewport.width - cell.x
    const standsNear = room >= gap + halfWidth
    // Standing left of the cell, he faces right.
    const dir: 1 | -1 = nearLeft === standsNear ? 1 : -1
    const standX = clamp(cell.x - dir * gap, halfWidth, viewport.width - halfWidth)
    // Feet just below the cell's middle, with his head kept on screen.
    const feetY = clamp(cell.y + cell.size * 0.45, Math.min(heightPx + 24, viewport.height), viewport.height - 8)

    const edgeX = dir === 1 ? -halfWidth * 2 : viewport.width + halfWidth * 2
    const run = RUN_UNITS_PER_TICK * scale
    const way = Math.abs(standX - edgeX)
    const ticks = Math.min(MAX_RUN_TICKS, Math.ceil(way / run))

    return {
        scale,
        dir,
        standX,
        feetY,
        runIn: { fromX: standX - dir * ticks * run, ticks, onScreen: way > ticks * run },
        walkOut: { toX: standX - dir * WALK_OUT_TICKS * WALK_UNITS_PER_TICK * scale, ticks: WALK_OUT_TICKS },
        iceScale: (cell.size * 1.15) / (iceWidth * scale),
    }
}

const LINES: Record<ShotResult | 'unknown', string[]> = {
    hit: ['Ice and easy.', 'Freeze!', "That'll keep."],
    sunk: ['Put it on ice.', 'Another one for the freezer.', 'Glub glub.'],
    miss: ['Just a warning shot.', 'Needs more sugar.', 'The tea is still warm, at least.'],
    unknown: ['Ice to meet you.', 'Lovely brew, this.', 'Chill.'],
}

/** What he says after his sip. `roll` is 0..1; the line fits the shot once its result is known. */
export function soloHLine(result: ShotResult | null, roll: number): string {
    const pool = LINES[result ?? 'unknown']
    return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))]!
}
