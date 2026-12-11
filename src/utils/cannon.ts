// Staging for CannonShot: who of the firing team mans the cannon, where they set it up, which
// way it turns to aim, and the cannonball's flight. In CSS pixels, game units and client ticks
// (20 ms), so it can be tested without a renderer.
import type { ShotResult } from '@/api/types'
import { seededPick } from './seeded'
import { RUN_UNITS_PER_TICK, WALK_OUT_TICKS, WALK_UNITS_PER_TICK } from './soloH'

/** The longest the gunner runs in, in client ticks. From further away they start on screen and fade in. */
export const MAX_RUN_TICKS = 60
/** Half the dwarf multicannon's width, and how far behind it the gunner stands, in game units. */
export const CANNON_HALF_WIDTH = 145
export const GUNNER_BEHIND = 170
/** Where the ball leaves the barrels at rest: this far out along them, and this high. */
export const MUZZLE_REACH = 100
export const MUZZLE_HEIGHT = 160
/** The cannonball model's width, in game units. */
export const BALL_WIDTH = 60
/** How fast the ball flies, in game units per client tick, and the shortest and longest flight. */
export const BALL_UNITS_PER_TICK = 16
export const MIN_FLIGHT_TICKS = 30
export const MAX_FLIGHT_TICKS = 55
/**
 * How many compass points the barrels sweep through before they fire. The cannon is set down
 * turned so that the sweep, from its own north, ends on the cell: a turn of 90 degrees at the
 * game's own speed, wherever the cell is, never a frantic spin the long way round.
 */
export const SWEEP = 2

/** OSRS names match however their spaces, underscores and hyphens are written, in any case. */
export function normaliseName(name: string): string {
    return name.trim().toLowerCase().replace(/[\s_-]+/g, ' ')
}

/**
 * The member of the firing team who mans the cannon: one of `crew` with a look in `members` (name
 * to model), picked by the shot's seed so every viewer sees the same person. Null when nobody on
 * the team has a look; the caller sends a deckhand instead.
 */
export function pickGunner(
    crew: string[],
    members: Record<string, string>,
    seed: number,
): { name: string; model: string } | null {
    const looks = new Map(Object.entries(members).map(([name, model]) => [normaliseName(name), model]))
    const pool = [...new Set(crew.map(normaliseName))].filter((name) => looks.has(name)).sort()
    if (!pool.length) return null
    const key = seededPick(pool, seed, 'gunner')
    const name = crew.find((n) => normaliseName(n) === key)!
    return { name, model: looks.get(key)! }
}

export interface CannonPlan {
    /** CSS pixels per game unit. */
    scale: number
    /** 1 when the cannon stands left of the cell and the gunner left of it, -1 the other way round. */
    dir: 1 | -1
    cannonX: number
    /** The ground line the cannon and the gunner stand on. */
    feetY: number
    /** Where the gunner stands while building and firing: behind the cannon. */
    standX: number
    runIn: { fromX: number; ticks: number; onScreen: boolean }
    walkOut: { toX: number; ticks: number }
    /** Scale for the cannonball, so it reads at the board's size. */
    ballScale: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the shot at a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a gunner `modelHeight` game units tall. The cannon is set up beside the
 * board (`board`, its left and right edges), on the side nearer the cell when there's room there
 * for it and the gunner behind it, else the other side. With no room beside the board (a phone),
 * it goes up a few cells from the target instead, towards the nearer edge of the screen. The
 * gunner runs in from the edge behind them.
 */
export function planCannon(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    board?: { left: number; right: number },
): CannonPlan {
    const heightPx = clamp(Math.min(cell.size * 2.6, viewport.width * 0.24), 80, 230)
    const scale = heightPx / modelHeight
    const gunnerHalf = heightPx * 0.35
    const behind = GUNNER_BEHIND * scale
    const cannonHalf = CANNON_HALF_WIDTH * scale
    // From the cannon's middle out to the gunner's far side.
    const crew = behind + gunnerHalf
    // Clear of the board's edge.
    const margin = cell.size * 0.5

    let side: 'left' | 'right' | null = null
    let beside = { left: 0, right: 0 }
    if (board) {
        beside = { left: board.left - margin - cannonHalf, right: board.right + margin + cannonHalf }
        const fits = { left: beside.left - crew >= 0, right: beside.right + crew <= viewport.width }
        const nearer = cell.x - board.left <= board.right - cell.x ? 'left' : 'right'
        const other = nearer === 'left' ? 'right' : 'left'
        side = fits[nearer] ? nearer : fits[other] ? other : null
    }

    let dir: 1 | -1
    let cannonX: number
    if (side) {
        // Set up left of the board, the cannon fires right.
        dir = side === 'left' ? 1 : -1
        cannonX = beside[side]
    } else {
        const gap = clamp(cell.size * 4, 160, 360)
        const nearLeft = cell.x < viewport.width / 2
        const room = nearLeft ? cell.x : viewport.width - cell.x
        dir = nearLeft === room >= gap + crew ? 1 : -1
        // The gunner stays on screen, even if that brings the cannon closer to the cell.
        cannonX = clamp(cell.x - dir * gap, crew, viewport.width - crew)
    }
    const standX = cannonX - dir * behind
    const feetY = clamp(cell.y + cell.size * 0.45, Math.min(heightPx + 24, viewport.height), viewport.height - 8)

    const edgeX = dir === 1 ? -gunnerHalf * 2 : viewport.width + gunnerHalf * 2
    const run = RUN_UNITS_PER_TICK * scale
    const way = Math.abs(standX - edgeX)
    const ticks = Math.min(MAX_RUN_TICKS, Math.ceil(way / run))

    return {
        scale,
        dir,
        cannonX,
        feetY,
        standX,
        runIn: { fromX: standX - dir * ticks * run, ticks, onScreen: way > ticks * run },
        walkOut: { toX: standX - dir * WALK_OUT_TICKS * WALK_UNITS_PER_TICK * scale, ticks: WALK_OUT_TICKS },
        ballScale: Math.max(1, (cell.size * 0.45) / (BALL_WIDTH * scale)),
    }
}

/** A point on the ground, in game units from the cannon: east and north. */
interface Ground {
    east: number
    north: number
}

export interface CannonAim {
    /**
     * The compass point the barrels turn to, in the cannon's own frame: 0 its north, then
     * clockwise, 7 north-west. Always SWEEP.
     */
    compass: number
    /** In radians clockwise, how far the whole cannon is set down turned, so that `compass` faces the cell. */
    offset: number
    /** The muzzle, on the ground under it and its height, and the target, from the cannon. */
    muzzle: Ground
    target: Ground
}

/**
 * Which way the cannon aims at screen point (x, y) on the ground. The camera looks down at
 * `pitch`, so ground further north is drawn higher up the screen, foreshortened.
 */
export function aimCannon(plan: CannonPlan, target: { x: number; y: number }, pitch: number): CannonAim {
    const east = (target.x - plan.cannonX) / plan.scale
    const north = (plan.feetY - target.y) / (plan.scale * Math.sin(pitch))
    const angle = Math.atan2(east, north)
    const compass = SWEEP
    let offset = angle - compass * (Math.PI / 4)
    if (offset > Math.PI) offset -= 2 * Math.PI
    if (offset < -Math.PI) offset += 2 * Math.PI
    return {
        compass,
        offset,
        muzzle: { east: Math.sin(angle) * MUZZLE_REACH, north: Math.cos(angle) * MUZZLE_REACH },
        target: { east, north },
    }
}

/** The screen point of ground `g` (from the cannon), as ScreenGround.place takes it. */
export function groundToScreen(plan: CannonPlan, g: Ground, pitch: number): { x: number; y: number } {
    return { x: plan.cannonX + g.east * plan.scale, y: plan.feetY - g.north * plan.scale * Math.sin(pitch) }
}

const flightDistance = (aim: CannonAim) =>
    Math.hypot(aim.target.east - aim.muzzle.east, aim.target.north - aim.muzzle.north)

/** How long the ball is in the air, in client ticks: quick, like the game's cannon, and a little longer the further it goes. */
export function flightTicks(aim: CannonAim): number {
    return clamp(Math.round(flightDistance(aim) / BALL_UNITS_PER_TICK), MIN_FLIGHT_TICKS, MAX_FLIGHT_TICKS)
}

/**
 * The ball `f` of the way (0..1) through its flight: the ground under it and its height in game
 * units. It leaves the muzzle on a low arc and comes down on the cell.
 */
export function ballAt(aim: CannonAim, f: number): { ground: Ground; lift: number } {
    const peak = Math.max(120, flightDistance(aim) * 0.25)
    return {
        ground: {
            east: aim.muzzle.east + (aim.target.east - aim.muzzle.east) * f,
            north: aim.muzzle.north + (aim.target.north - aim.muzzle.north) * f,
        },
        lift: MUZZLE_HEIGHT * (1 - f) + peak * 4 * f * (1 - f),
    }
}

/**
 * The turns the barrels make from facing north to `compass`, clockwise like the game's cannon:
 * each turn clip ends facing its own compass point.
 */
export function turnsTo(compass: number): number[] {
    return Array.from({ length: compass }, (_, i) => i + 1)
}

export const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const

/** What the gunner says over their head while the cannon goes up, before anyone knows the result. */
export const SETUP_LINES = [
    'This is my cannon spot.',
    "Don't crash me, I was here first.",
    'Ranged xp go brrr.',
    'Who stole my cannonballs?',
    'Cannon up, brain off.',
    'Ogres, I mean ships.',
] as const

/** And after the shot lands, to fit how it went. */
export const RESULT_LINES: Record<ShotResult, readonly string[]> = {
    hit: ['Dwarven engineering!', 'Get rekt.', "That's a 30.", 'Lmao easy.'],
    miss: ['Splashed.', 'Lag.', 'Who calibrated this thing?', "It's rigged.", 'Bro the RNG'],
    sunk: ['Gz!', 'Sit.', 'Down she goes!', 'Thanks for the loot.', 'Cya in Lumbridge.'],
}

/** The gunner's two lines for the shot with this seed: the same for every viewer. */
export function setupLine(seed: number): string {
    return seededPick(SETUP_LINES, seed, 'setup-line')
}

export function resultLine(result: ShotResult, seed: number): string {
    return seededPick(RESULT_LINES[result], seed, 'result-line')
}
