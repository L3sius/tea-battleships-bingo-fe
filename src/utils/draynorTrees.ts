// Staging for DraynorTrees: the Draynor Manor trees round the cell, where Vyturys walks in from,
// which tree hits him when and for how much, and what he says about it. In CSS pixels and client
// ticks (20 ms), so it can be tested without a renderer.
import { seededPick, seededRoll } from './seeded'
import { WALK_UNITS_PER_TICK } from './soloH'

/** The longest Vyturys walks in, in client ticks. From further away he starts on screen and fades in. */
export const MAX_WALK_TICKS = 90
/** The trees round the cell, each of which gets a hit in. */
export const TREES = 3

export interface TreesPlan {
    /** CSS pixels per game unit, for Vyturys and the trees. */
    scale: number
    /** 1 when Vyturys comes in from the left (facing right), -1 the other way round. */
    dir: 1 | -1
    vyturys: {
        /** Where he stops: in the middle of the cell, a little forward of the trees. */
        x: number
        feetY: number
        fromX: number
        walkTicks: number
        /** He starts on screen (the edge was too far to walk from), so he fades in there. */
        onScreen: boolean
    }
    /** The trees, behind and either side of where he stops. */
    trees: { x: number; y: number }[]
    /** Which tree hits him, in turn, and for how much. */
    hits: { tree: number; damage: number }[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a Vyturys `modelHeight` game units tall. He walks in from the side with
 * more room to the middle of the cell; the trees stand round it, and hit him in the order the
 * seed says.
 */
export function planTrees(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    seed: number,
): TreesPlan {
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

    const trees = [
        { x: cell.x - cell.size * 0.85, y: cell.y - cell.size * 0.05 },
        { x: cell.x + cell.size * 0.1, y: cell.y - cell.size * 0.55 },
        { x: cell.x + cell.size * 0.85, y: cell.y + cell.size * 0.05 },
    ].map((t) => ({ x: clamp(t.x, 0, viewport.width), y: t.y }))

    // Every tree gets a go, in an order of the seed's.
    const order = [0, 1, 2].sort((a, b) => seededRoll(seed, `tree-${a}`) - seededRoll(seed, `tree-${b}`))
    const hits = order.map((tree, i) => ({ tree, damage: 1 + Math.floor(seededRoll(seed, `tree-hit-${i}`) * 8) }))

    return { scale, dir, vyturys: { x, feetY, fromX, walkTicks, onScreen }, trees, hits }
}

/** What Vyturys says on his way in, admiring the garden. */
export const STROLL_LINES = [
    'Lovely garden, this.',
    'Just a shortcut through the manor...',
    'What nice trees!',
    'Nothing ever happens in Draynor.',
    'I could use some fresh air.',
] as const

/** What he says once the first tree's hit him. */
export const HIT_LINES = [
    'Did that tree just hit me?',
    'Since when do trees fight back?!',
    'Not the Draynor trees again!',
    "I didn't even bring an axe!",
    'Ow! Bark is worse than its bite!',
] as const

/** Vyturys's lines for the shot with this seed: the same for every viewer. */
export function strollLine(seed: number): string {
    return seededPick(STROLL_LINES, seed, 'vyturys-stroll')
}

export function hitLine(seed: number): string {
    return seededPick(HIT_LINES, seed, 'vyturys-hit')
}
