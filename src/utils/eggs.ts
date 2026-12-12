// Staging for EggAttack: where Chrisog hops in from, where he stands to throw, and where each of
// his eggs lands. In CSS pixels and client ticks (20 ms), so it can be tested without a renderer.
import { seededPick, seededRoll } from './seeded'

/** The most hops he takes coming in. From further away he starts on screen and fades in. */
export const MAX_HOPS = 4
/** How many eggs he throws. */
export const THROWS = 4
/** The gods whose eggs he throws (the Easter handeggs), in the order he cycles through them. */
export const GODS = ['saradomin', 'guthix', 'zamorak'] as const
export type God = (typeof GODS)[number]

export interface EggPlan {
    /** CSS pixels per game unit, for Chrisog. */
    scale: number
    /** 1 when Chrisog is left of the cell (facing right), -1 the other way round. */
    dir: 1 | -1
    chrisog: {
        x: number
        feetY: number
        /** Where his first hop takes off from: off the side of the screen, or on it when that's far. */
        fromX: number
        hops: number
        /** He starts on screen (the edge was too far to hop from), so he fades in and out there. */
        onScreen: boolean
    }
    /** Each egg, in the order he throws them: whose it is, and where on the cell it lands. */
    eggs: { god: God; x: number; y: number }[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a Chrisog `modelHeight` game units tall. He stands a few cells off on
 * the side with more room, hopping in from that edge of the screen two and a half cells a hop; his
 * eggs land round the middle of the cell, cycling the gods from where the seed says.
 */
export function planEggs(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    seed: number,
): EggPlan {
    const heightPx = clamp(cell.size * 1.8, 80, 170)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.35
    const dir: 1 | -1 = viewport.width - cell.x >= cell.x ? -1 : 1
    const x = clamp(cell.x - dir * cell.size * 3, half, viewport.width - half)
    const feetY = clamp(cell.y + cell.size * 0.3, heightPx + 24, viewport.height - 8)

    const hop = Math.max(cell.size * 2.5, heightPx * 1.2)
    const edgeX = dir === 1 ? -half * 2 : viewport.width + half * 2
    const way = Math.abs(x - edgeX)
    const hops = clamp(Math.ceil(way / hop), 1, MAX_HOPS)
    const onScreen = way > hops * hop
    const fromX = onScreen ? x - dir * hops * hop : edgeX

    const first = Math.floor(seededRoll(seed, 'egg-god') * GODS.length)
    const eggs = Array.from({ length: THROWS }, (_, i) => ({
        god: GODS[(first + i) % GODS.length]!,
        x: cell.x + (seededRoll(seed, `egg-${i}-x`) - 0.5) * cell.size * 0.5,
        y: cell.y + (seededRoll(seed, `egg-${i}-y`) - 0.5) * cell.size * 0.5,
    }))

    return { scale, dir, chrisog: { x, feetY, fromX, hops, onScreen }, eggs }
}

/** What Chrisog says as he lands, eggs at the ready. */
export const EGG_LINES = [
    'Egg-cellent!',
    'Hoppy holidays!',
    "The yolk's on you!",
    'Eggs-pect me!',
    'Shell shock!',
] as const

/** Chrisog's line for the shot with this seed: the same for every viewer. */
export function eggLine(seed: number): string {
    return seededPick(EGG_LINES, seed, 'chrisog-egg')
}
