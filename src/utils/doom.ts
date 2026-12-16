// Staging for DoomAttack: where Solo H runs in from and Chrisog hops in from to argue beside the
// cell, where the Doom of Mokhaiotl comes up behind it, which of his attacks he answers them with,
// and what they say. In CSS pixels and client ticks (20 ms), so it can be tested without a renderer.
import { seededPick, seededRoll } from './seeded'
import { RUN_UNITS_PER_TICK } from './soloH'

/** The longest Solo H runs in, in client ticks. From further away he starts on screen and fades in. */
export const MAX_RUN_TICKS = 75
/** The most hops Chrisog takes coming in. */
export const MAX_HOPS = 3
/** Doom stands this many times their height: a boss, but kept to the board. */
export const DOOM_SIZE = 2.2
/** He's shrunk to no less than this when there's no room above the cell for him. */
export const MIN_DOOM_SIZE = 1.4
/** How far up the screen behind the cell he comes up, in cells. */
export const DOOM_BEHIND = 1.8
/** How much of a height shows on screen through the game's camera pitch (stage.ts's PITCH). */
const UPRIGHT = Math.cos((22 * Math.PI) / 180)

/**
 * What Doom answers them with: his rock throw, its rocks raining down on them and the cell, or his
 * charged beam, which they could have interrupted if they weren't busy with each other.
 */
export const DOOM_ATTACKS = ['rocks', 'beam'] as const
export type DoomAttackKind = (typeof DOOM_ATTACKS)[number]

export interface DoomPlan {
    /** CSS pixels per game unit, for Solo H and Chrisog. */
    scale: number
    /** Solo H on one side of the cell, facing it (1 is left of it, facing right). */
    solo: { x: number; dir: 1 | -1; fromX: number; ticks: number; onScreen: boolean }
    /** Chrisog on the other side, facing it and him. */
    chrisog: { x: number; dir: 1 | -1; fromX: number; hops: number; onScreen: boolean }
    /** Where both their feet are, just below the cell's middle. */
    feetY: number
    /** Doom, behind the cell: his feet, and his height in theirs. */
    doom: { x: number; feetY: number; size: number }
    attack: DoomAttackKind
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for players `modelHeight` game units tall. Solo H and Chrisog stand either
 * side of the cell, the seed saying who's where, and come in from their own edges. Doom comes up a
 * couple of cells up the screen from it, shrunk if that's too close to the top to fit him.
 */
export function planDoom(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    seed: number,
): DoomPlan {
    const heightPx = clamp(cell.size * 1.8, 80, 170)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.35
    const gap = clamp(cell.size * 1.5, 50, 130)
    const feetY = clamp(cell.y + cell.size * 0.3, heightPx + 24, viewport.height - 8)
    const edge = (dir: 1 | -1) => (dir === 1 ? -half * 2 : viewport.width + half * 2)

    const soloDir: 1 | -1 = seededRoll(seed, 'doom-sides') < 0.5 ? 1 : -1
    const soloX = clamp(cell.x - soloDir * gap, half, viewport.width - half)
    const run = RUN_UNITS_PER_TICK * scale
    const runWay = Math.abs(soloX - edge(soloDir))
    const ticks = Math.min(MAX_RUN_TICKS, Math.ceil(runWay / run))

    const chrisogDir: 1 | -1 = soloDir === 1 ? -1 : 1
    const chrisogX = clamp(cell.x - chrisogDir * gap, half, viewport.width - half)
    const hop = Math.max(cell.size * 2.5, heightPx * 1.2)
    const hopWay = Math.abs(chrisogX - edge(chrisogDir))
    const hops = clamp(Math.ceil(hopWay / hop), 1, MAX_HOPS)
    const hopsOnScreen = hopWay > hops * hop

    // Doom's head stays on screen: he shrinks to fit above the cell, and only past that stands lower.
    let doomFeetY = cell.y - cell.size * DOOM_BEHIND
    const room = (doomFeetY - 8) / (heightPx * UPRIGHT)
    const size = clamp(room, MIN_DOOM_SIZE, DOOM_SIZE)
    doomFeetY = Math.max(doomFeetY, size * heightPx * UPRIGHT + 8)

    return {
        scale,
        solo: {
            x: soloX,
            dir: soloDir,
            fromX: soloX - soloDir * ticks * run,
            ticks,
            onScreen: runWay > ticks * run,
        },
        chrisog: {
            x: chrisogX,
            dir: chrisogDir,
            fromX: hopsOnScreen ? chrisogX - chrisogDir * hops * hop : edge(chrisogDir),
            hops,
            onScreen: hopsOnScreen,
        },
        feetY,
        doom: { x: cell.x, feetY: doomFeetY, size },
        attack: seededPick(DOOM_ATTACKS, seed, 'doom-attack'),
    }
}

/** Chrisog, coming in with his news. */
export const BRAG_LINES = [
    'Delve 8 today, btw.',
    'Hit delve 9 last night.',
    'Delve 10. Deathless.',
    'Guess who got delve 9?',
] as const

/** Solo H, unimpressed. */
export const SCOFF_LINES = [
    'Cute. I did 12 on a tea break.',
    'Delve 9 is the tutorial.',
    'I was deeper before breakfast.',
    'Wake me up at delve 15.',
] as const

/** Chrisog, not having it. */
export const DOUBT_LINES = [
    "Screenshot or it didn't happen.",
    'Your 12 was a disconnect.',
    'Clan chat says otherwise.',
    'Was that before you died?',
] as const

/** Solo H, settling it. */
export const CHALLENGE_LINES = ['Settle it here, then.', 'Right. Outside.', 'Fight me.', 'Say that again.'] as const

/** Solo H, as the ground opens behind the cell. */
export const NOTICE_LINES = ['...is that Doom?', 'Uh. Chrisog?', 'Oh no.'] as const

/** Chrisog, still in Solo H's ice. */
export const FROZEN_LINES = ['Mmmf!', "Can't. Move.", '...'] as const

/** Solo H, as Doom winds up. */
const WARNINGS: Record<DoomAttackKind, readonly string[]> = {
    rocks: ['Pray range!', 'Run!', 'Tank it!'],
    beam: ['Quick, DPS it!', 'Interrupt it! Hit it!', 'Do some damage!'],
}

/** Chrisog's answer. */
const ANSWERS: Record<DoomAttackKind, readonly string[]> = {
    rocks: ["Can't, I'm frozen!", 'Frozen, thanks to you!', 'Pray WHAT?'],
    beam: ["I'm frozen, genius!", 'You froze me!', "Can't, someone barraged me!"],
}

/** Everyone's lines for the shot with this seed: the same for every viewer. */
export function doomLines(seed: number, attack: DoomAttackKind) {
    return {
        brag: seededPick(BRAG_LINES, seed, 'doom-brag'),
        scoff: seededPick(SCOFF_LINES, seed, 'doom-scoff'),
        doubt: seededPick(DOUBT_LINES, seed, 'doom-doubt'),
        challenge: seededPick(CHALLENGE_LINES, seed, 'doom-challenge'),
        notice: seededPick(NOTICE_LINES, seed, 'doom-notice'),
        frozen: seededPick(FROZEN_LINES, seed, 'doom-frozen'),
        warning: seededPick(WARNINGS[attack], seed, 'doom-warning'),
        answer: seededPick(ANSWERS[attack], seed, 'doom-answer'),
    }
}
