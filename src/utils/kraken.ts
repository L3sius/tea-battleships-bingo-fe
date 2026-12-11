// Staging for KrakenAttack: where the Kraken's whirlpool swirls beside the cell, where the diver
// swims up and throws from, the explosive's arc and the Kraken's water wave. In CSS pixels, game
// units and client ticks (20 ms), so it can be tested without a renderer.
import { seededPick } from './seeded'
import { RUN_UNITS_PER_TICK } from './soloH'

/** The longest the diver swims in, in client ticks. From further away they start on screen and fade in. */
export const MAX_SWIM_TICKS = 60
/** How long the diver takes to get away, in client ticks: fast, they know what's coming. */
export const FLEE_TICKS = 70
/** The Kraken across, in game units at the size the game draws the boss (its tentacles spread). */
export const KRAKEN_WIDTH = 760
/** How high the explosive leaves the diver's hand, and the Kraken's water wave its body, in game units. */
export const HAND_HEIGHT = 110
export const WAVE_HEIGHT = 300
export const EXPLOSIVE_TICKS = 28
export const WAVE_TICKS = 18

export interface KrakenPlan {
    /** CSS pixels per game unit, for the diver. */
    scale: number
    /** How much bigger than the game's own size the Kraken and its whirlpool are drawn (under 1: smaller). */
    krakenScale: number
    /** 1 when the whirlpool is right of the cell and the diver left of it, -1 the other way round. */
    dir: 1 | -1
    /** The ground points of the whirlpool's middle and of the cell. */
    whirl: { x: number; y: number }
    cell: { x: number; y: number }
    diver: {
        x: number
        feetY: number
        swimIn: { fromX: number; ticks: number; onScreen: boolean }
        flee: { toX: number; ticks: number }
    }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a diver `modelHeight` game units tall. The whirlpool, and the Kraken
 * that rises from it, are about three cells across, beside the cell on the side with more room,
 * so the Kraken never hides the cell it strikes. The diver swims up on the other side.
 */
export function planKraken(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
): KrakenPlan {
    const heightPx = clamp(cell.size * 1.6, 64, 150)
    const scale = heightPx / modelHeight
    const krakenPx = clamp(cell.size * 3.2, 120, 360)
    const krakenScale = krakenPx / (KRAKEN_WIDTH * scale)
    const dir: 1 | -1 = viewport.width - cell.x >= cell.x ? 1 : -1
    // Clear of the cell by a little under half a cell.
    const gap = cell.size * 0.9 + krakenPx / 2
    const whirlX = clamp(cell.x + dir * gap, krakenPx / 2, viewport.width - krakenPx / 2)

    const half = heightPx * 0.5
    const x = clamp(cell.x - dir * cell.size * 1.4, half, viewport.width - half)
    const feetY = clamp(cell.y + cell.size * 0.3, heightPx, viewport.height - 8)
    const swim = RUN_UNITS_PER_TICK * scale
    const edgeX = dir === 1 ? -half * 2 : viewport.width + half * 2
    const way = Math.abs(x - edgeX)
    const ticks = Math.min(MAX_SWIM_TICKS, Math.ceil(way / swim))

    return {
        scale,
        krakenScale,
        dir,
        whirl: { x: whirlX, y: cell.y },
        cell: { x: cell.x, y: cell.y },
        diver: {
            x,
            feetY,
            swimIn: { fromX: x - dir * ticks * swim, ticks, onScreen: way > ticks * swim },
            flee: { toX: edgeX, ticks: FLEE_TICKS },
        },
    }
}

/** A point in flight: the ground under it (screen) and its height in game units. */
export interface Flight {
    x: number
    y: number
    lift: number
}

/** The explosive `f` (0..1) of the way from the diver's hand to the middle of the whirlpool, on a lob. */
export function explosiveAt(plan: KrakenPlan, f: number): Flight {
    const from = { x: plan.diver.x, y: plan.diver.feetY }
    const dist = Math.hypot(plan.whirl.x - from.x, plan.whirl.y - from.y) / plan.scale
    const peak = Math.max(150, dist * 0.35)
    return {
        x: from.x + (plan.whirl.x - from.x) * f,
        y: from.y + (plan.whirl.y - from.y) * f,
        lift: HAND_HEIGHT * (1 - f) + peak * 4 * f * (1 - f),
    }
}

/** The Kraken's water wave `f` (0..1) of the way from its body down onto the cell. */
export function waveAt(plan: KrakenPlan, f: number): Flight {
    return {
        x: plan.whirl.x + (plan.cell.x - plan.whirl.x) * f,
        y: plan.whirl.y + (plan.cell.y - plan.whirl.y) * f,
        lift: WAVE_HEIGHT * plan.krakenScale * (1 - f),
    }
}

/** What the diver shouts as they throw, and as they swim for it. */
export const THROW_LINES = [
    'Fire in the hole!',
    'Wakey wakey!',
    'Special delivery!',
    'Here, fishy fishy.',
    'Slayer task, here we go.',
] as const

export const FLEE_LINES = [
    'Nope nope nope!',
    'Not again!',
    'Swim, swim, swim!',
    'That one is all yours!',
    "Should've brought a boat!",
] as const

/** The diver's lines for the shot with this seed: the same for every viewer. */
export function throwLine(seed: number): string {
    return seededPick(THROW_LINES, seed, 'diver-throw')
}

export function fleeLine(seed: number): string {
    return seededPick(FLEE_LINES, seed, 'diver-flee')
}
