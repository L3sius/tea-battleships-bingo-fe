// Staging for MolaniskAttack: where Parala walks up and rings his slayer bell, where the molanisks
// he calls come from, how they carry him to the cell and where they mob it. In CSS pixels and
// client ticks (20 ms), so it can be tested without a renderer.
import { seededPick, seededRoll } from './seeded'
import { WALK_UNITS_PER_TICK } from './soloH'

/** The longest Parala walks in, in client ticks. From further away he starts on screen and fades in. */
export const MAX_WALK_TICKS = 60
/** How many molanisks answer the bell: enough to read as a mob, few enough for a slow phone. */
export const SWARM = 6

export interface Molanisk {
    /** Where it comes in from, off the side of the screen. */
    from: { x: number; y: number }
    /** Where it is under Parala while they carry him: an offset from his feet. */
    under: { dx: number; dy: number }
    /** Its spot round the cell while they set about it. */
    at: { x: number; y: number }
    /** Where it scuttles off to afterwards. */
    leave: { x: number; y: number }
}

export interface MolaniskPlan {
    /** CSS pixels per game unit, for Parala and the molanisks. */
    scale: number
    /** 1 when Parala is left of the cell (facing right), -1 the other way round. */
    dir: 1 | -1
    cell: { x: number; y: number }
    parala: {
        x: number
        feetY: number
        walkIn: { fromX: number; ticks: number; onScreen: boolean }
        /** Where the molanisks set him down: in the middle of the cell. */
        drop: { x: number; y: number }
    }
    swarm: Molanisk[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a Parala `modelHeight` game units tall. He stands two cells off on the
 * side with more room; the molanisks come in from both sides of the screen, where the seed says.
 */
export function planMolanisk(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    seed: number,
): MolaniskPlan {
    const heightPx = clamp(cell.size * 1.8, 80, 170)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.35
    const dir: 1 | -1 = viewport.width - cell.x >= cell.x ? -1 : 1
    const x = clamp(cell.x - dir * cell.size * 2, half, viewport.width - half)
    const feetY = clamp(cell.y + cell.size * 0.3, heightPx + 24, viewport.height - 8)

    const walk = WALK_UNITS_PER_TICK * scale * 1.5
    const edgeX = dir === 1 ? -half * 2 : viewport.width + half * 2
    const way = Math.abs(x - edgeX)
    const ticks = Math.min(MAX_WALK_TICKS, Math.ceil(way / walk))

    const spread = cell.size * 0.75
    const swarm = Array.from({ length: SWARM }, (_, i): Molanisk => {
        // Alternate sides, at heights round the cell's own, so they converge from all over.
        const left = i % 2 === 0
        const y = clamp(cell.y + (seededRoll(seed, `molanisk-${i}`) - 0.5) * cell.size * 5, 40, viewport.height - 8)
        const sideX = left ? -cell.size : viewport.width + cell.size
        const angle = (i / SWARM) * Math.PI * 2 + seededRoll(seed, 'molanisk-ring') * Math.PI
        return {
            from: { x: sideX, y },
            under: { dx: (i - (SWARM - 1) / 2) * heightPx * 0.14, dy: (i % 2 === 0 ? -1 : 1) * cell.size * 0.12 },
            at: { x: cell.x + Math.cos(angle) * spread, y: cell.y + Math.sin(angle) * spread * 0.6 },
            leave: { x: sideX, y: clamp(y + (left ? 1 : -1) * cell.size, 40, viewport.height - 8) },
        }
    })

    return {
        scale,
        dir,
        cell: { x: cell.x, y: cell.y },
        parala: {
            x,
            feetY,
            walkIn: { fromX: x - dir * ticks * walk, ticks, onScreen: way > ticks * walk },
            drop: { x: cell.x, y: cell.y },
        },
        swarm,
    }
}

/** The damage on each of the hit splats Parala takes: small, like a molanisk's bites. */
export function hitsplats(seed: number, count: number): number[] {
    return Array.from({ length: count }, (_, i) => 1 + Math.floor(seededRoll(seed, `parala-hit-${i}`) * 6))
}

/** What Parala says as he rings the bell, as they pick him up, and as they turn on him. */
export const BELL_LINES = [
    'Here, molanisks!',
    'Dinner bell, lads!',
    'Come out, come out!',
    'Ding ding, lunch time.',
    "Who's a good bug?",
] as const

export const CARRIED_LINES = [
    'Wait, put me down!',
    'Not like this!',
    'This was not the plan!',
    "I can walk, thanks!",
    'Wrong way, lads!',
] as const

export const COLLATERAL_LINES = [
    'Not me, the boat!',
    "I'm on your side!",
    'Ow! I rang for you!',
    'Bite THEM, not me!',
    'Bad molanisks!',
] as const

/** Parala's lines for the shot with this seed: the same for every viewer. */
export function bellLine(seed: number): string {
    return seededPick(BELL_LINES, seed, 'parala-bell')
}

export function carriedLine(seed: number): string {
    return seededPick(CARRIED_LINES, seed, 'parala-carried')
}

export function collateralLine(seed: number): string {
    return seededPick(COLLATERAL_LINES, seed, 'parala-collateral')
}
