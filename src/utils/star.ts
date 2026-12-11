// Staging for StarCrash: where the shooting star comes down from, where the prospectors stand
// round it, and what's said. In CSS pixels, game units and client ticks (20 ms), so it can be
// tested without a renderer.
import type { ShotResult } from '@/api/types'
import { seededPick, seededRoll } from './seeded'
import { RUN_UNITS_PER_TICK, WALK_OUT_TICKS, WALK_UNITS_PER_TICK } from './soloH'

/** The longest a prospector runs in, in client ticks. From further away they start on screen and fade in. */
export const MAX_RUN_TICKS = 60
/** How long the star takes to come down, in client ticks, timed to the game's falling sound. */
export const FALL_TICKS = 140
/** How far sideways the star drifts for every unit it drops. */
export const FALL_SLANT = 0.9
/** The crashed star's height, in game units. */
export const STAR_HEIGHT = 240
/**
 * Where the prospectors stand, in game units east and north of the star: round it in a triangle
 * (behind on the left, on the right, in front on the left), so none of them hides the rock.
 * Mirrored left to right when the star lands on the left half of the screen.
 */
export const SPOTS = [
    { east: -185, north: 150 },
    { east: 215, north: 0 },
    { east: -110, north: -260 },
] as const

export interface Prospector {
    x: number
    feetY: number
    /** Facing the star, as a model turn (0 faces the viewer, π/2 faces right). */
    heading: number
    /** 1 when they run in from the left, -1 from the right; they leave the same way. */
    dir: 1 | -1
    runIn: { fromX: number; ticks: number; onScreen: boolean }
    walkOut: { toX: number; ticks: number }
}

export interface StarPlan {
    /** CSS pixels per game unit, for the star and the prospectors alike. */
    scale: number
    /** The ground point the star lands on: the cell's middle. */
    x: number
    y: number
    /** 1 when the star comes in from the left, -1 from the right. Picked by the shot's seed. */
    from: 1 | -1
    /** How high the star starts, in game units: out of sight above the top of the screen. */
    startLift: number
    prospectors: Prospector[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the crash on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for prospectors `modelHeight` game units tall seen at camera `pitch`. The
 * star is about two cells across, like the game's two-by-two rock, and the prospectors each run
 * in from the nearer side of the screen.
 */
export function planStar(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    pitch: number,
    seed: number,
): StarPlan {
    const heightPx = clamp(cell.size * 1.6, 64, 150)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.35
    const run = RUN_UNITS_PER_TICK * scale
    // Two of them stand on the left; on the left half of the screen, mirror them so they don't
    // crowd against its edge.
    const flip = cell.x < viewport.width / 2 ? -1 : 1

    const prospectors = SPOTS.map((spot): Prospector => {
        const x = clamp(cell.x + flip * spot.east * scale, half, viewport.width - half)
        const feetY = clamp(cell.y - spot.north * scale * Math.sin(pitch), heightPx, viewport.height - 8)
        // Turned towards the star: east of them and south (down the screen, foreshortened).
        const heading = Math.atan2(cell.x - x, (cell.y - feetY) / Math.sin(pitch))
        const dir: 1 | -1 = x < viewport.width / 2 ? 1 : -1
        const edgeX = dir === 1 ? -half * 2 : viewport.width + half * 2
        const way = Math.abs(x - edgeX)
        const ticks = Math.min(MAX_RUN_TICKS, Math.ceil(way / run))
        return {
            x,
            feetY,
            heading,
            dir,
            runIn: { fromX: x - dir * ticks * run, ticks, onScreen: way > ticks * run },
            walkOut: { toX: x - dir * WALK_OUT_TICKS * WALK_UNITS_PER_TICK * scale, ticks: WALK_OUT_TICKS },
        }
    })

    // High enough that the whole star starts above the top of the screen.
    const rise = scale * Math.cos(pitch)
    const startLift = (cell.y + STAR_HEIGHT * rise + 40) / rise

    return {
        scale,
        x: cell.x,
        y: cell.y,
        from: seededRoll(seed, 'star-from') < 0.5 ? 1 : -1,
        startLift,
        prospectors,
    }
}

/**
 * The star `f` of the way (0..1) down: how far it is east of the cell and how high, in game units.
 * It comes in on a slant and speeds up as it falls.
 */
export function starAt(plan: StarPlan, f: number): { east: number; lift: number } {
    const lift = plan.startLift * (1 - Math.pow(clamp(f, 0, 1), 1.3))
    return { east: -plan.from * FALL_SLANT * lift, lift }
}

/** The game message that announces the star. */
export function sightedMessage(coord: string): string {
    return `A shooting star has been sighted heading for ${coord}!`
}

/** Shouted while the star comes down. */
export const INCOMING_LINES = [
    'Here it comes!',
    'Incoming!',
    "Don't stand under it!",
    'Pickaxes out!',
    'Called it!',
    'Who scouted this one?',
] as const

/** Once it's down, to fit how the shot went. */
export const STAR_RESULT_LINES: Record<ShotResult, readonly string[]> = {
    hit: ['There was a ship under there!', 'Hit something wooden!', 'Their deck broke the fall.'],
    miss: ['Just ice under it.', 'No ship, free dust though.', 'Missed, keep mining.'],
    sunk: ['Flattened it!', 'Star 1, ship 0.', 'That ship is gone.', 'Gz on the sink!'],
}

/** Over the mining. */
export const MINING_LINES = [
    'Free stardust!',
    'Is this a size 9?',
    "Don't crowd my rock!",
    'Mining... mining...',
    'Dust for the clan!',
    '+1 to the star.',
] as const

/** What the prospectors say for the shot with this seed: the same for every viewer. */
export function incomingLine(seed: number): string {
    return seededPick(INCOMING_LINES, seed, 'star-incoming')
}

export function starResultLine(result: ShotResult, seed: number): string {
    return seededPick(STAR_RESULT_LINES[result], seed, 'star-result')
}

export function miningLine(seed: number): string {
    return seededPick(MINING_LINES, seed, 'star-mining')
}
