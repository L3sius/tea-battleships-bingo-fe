// Staging for SnakeAttack: where Complex runs in from the corner and plays his snake flute, and
// where the snakes he charms come in from. In CSS pixels and client ticks (20 ms), so it can be
// tested without a renderer.
import { seededPick, seededRoll } from './seeded'
import { RUN_UNITS_PER_TICK } from './soloH'

/** The longest Complex runs in, in client ticks. From further away he starts on screen and fades in. */
export const MAX_RUN_TICKS = 90
/** He runs a little quicker than Solo H, and his run plays that much faster. */
export const RUN_PACE = 1.5
/** The way round the cell the snakes leave clear, so none of them slithers through him. */
export const CLEAR_ARC = 1.2

export interface CharmPlan {
    /** CSS pixels per game unit, for Complex. */
    scale: number
    /** 1 when Complex is left of the cell (facing right), -1 the other way round. */
    dir: 1 | -1
    complex: {
        x: number
        feetY: number
        /** Where he runs in from: the bottom corner on his side, or partway there when that's far. */
        from: { x: number; y: number }
        runTicks: number
        /** He starts on screen (the corner was too far to run from), so he fades in and out there. */
        onScreen: boolean
    }
    /** The directions (radians, screen angles from the cell) the snakes come in from. */
    snakeAngles: number[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a Complex `modelHeight` game units tall and `count` snakes. He stands a
 * couple of cells off it, down towards the corner on the side with more room that he runs in from;
 * the snakes come from every other way round, where the seed says.
 */
export function planCharm(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    seed: number,
    count: number,
): CharmPlan {
    const heightPx = clamp(cell.size * 1.8, 80, 170)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.35
    const dir: 1 | -1 = viewport.width - cell.x >= cell.x ? -1 : 1
    const x = clamp(cell.x - dir * cell.size * 2.2, half, viewport.width - half)
    const feetY = clamp(cell.y + cell.size * 2.2, heightPx + 24, viewport.height - 8)

    const corner = { x: dir === 1 ? -half * 2 : viewport.width + half * 2, y: viewport.height + 8 }
    const run = RUN_UNITS_PER_TICK * scale * RUN_PACE
    const way = Math.hypot(corner.x - x, corner.y - feetY)
    const runTicks = Math.min(MAX_RUN_TICKS, Math.ceil(way / run))
    const reach = Math.min(1, (runTicks * run) / way)
    const from = { x: x + (corner.x - x) * reach, y: feetY + (corner.y - feetY) * reach }

    // Round the cell, evenly but jittered, leaving clear the way towards him.
    const towardHim = Math.atan2(feetY - heightPx / 2 - cell.y, x - cell.x)
    const span = Math.PI * 2 - CLEAR_ARC
    const turn = seededRoll(seed, 'snake-turn') - 0.5
    const snakeAngles = Array.from({ length: count }, (_, i) => {
        const jitter = (seededRoll(seed, `snake-${i}-angle`) - 0.5) * 0.6
        return towardHim + CLEAR_ARC / 2 + (span * (i + 0.5 + jitter + turn * 0.4)) / count
    })

    return {
        scale,
        dir,
        complex: { x, feetY, from, runTicks, onScreen: reach < 1 },
        snakeAngles,
    }
}

/** What Complex says as he raises his flute. */
export const CHARM_LINES = [
    'Come out, my sugs!',
    'A little tune for you...',
    'Ssssic \'em!',
    'Dance for me, sugs!',
    'Sugs, assemble!',
] as const

/** Complex's line for the shot with this seed: the same for every viewer. */
export function charmLine(seed: number): string {
    return seededPick(CHARM_LINES, seed, 'complex-charm')
}
