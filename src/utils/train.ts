// Staging for TrainAttack: the track across the screen through the cell, which way the train comes,
// and when its front reaches Complex and its tail clears the cell and the screen. In CSS pixels and
// client ticks (20 ms), so it can be tested without a renderer.
import { seededPick, seededRoll } from './seeded'

/** The train against Complex: the game's is a giant beside him, so it's drawn at this share. */
export const TRAIN_SIZE = 0.55
/** How fast the train goes, in cells a tick. */
export const SPEED_CELLS = 0.45

export interface TrainPlan {
    /** CSS pixels per game unit, for Complex (and the ground). */
    scale: number
    /** 1 when the train comes from the left (heading right), -1 from the right. */
    dir: 1 | -1
    cell: { x: number; y: number }
    /** Where the train's front starts, off the side of the screen it comes from. */
    startX: number
    /** How far the train moves a tick, in pixels. */
    speed: number
    /** From setting off: its front reaches Complex; its tail has passed the cell; its tail is off the screen. */
    strikeTicks: number
    clearTicks: number
    goneTicks: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for a Complex `modelHeight` game units tall and a train `trainLength` game
 * units long (front to tail, at the game's size). The seed says which way the train comes.
 */
export function planTrain(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    trainLength: number,
    seed: number,
): TrainPlan {
    const heightPx = clamp(cell.size * 1.8, 80, 170)
    const scale = heightPx / modelHeight
    const dir: 1 | -1 = seededRoll(seed, 'train-dir') < 0.5 ? 1 : -1
    const length = trainLength * TRAIN_SIZE * scale
    const speed = cell.size * SPEED_CELLS
    // The front starts just off its side of the screen, and the tail ends just off the other.
    const startX = dir === 1 ? -cell.size : viewport.width + cell.size
    const endX = dir === 1 ? viewport.width + cell.size : -cell.size
    const ticksTo = (x: number) => Math.ceil(Math.abs(x - startX) / speed)
    return {
        scale,
        dir,
        cell: { x: cell.x, y: cell.y },
        startX,
        speed,
        strikeTicks: ticksTo(cell.x),
        clearTicks: ticksTo(cell.x + dir * (length + cell.size)),
        goneTicks: ticksTo(endX + dir * length),
    }
}

/** What Complex says, tied to the track, as he hears it coming. */
export const TIED_LINES = [
    'Not again!',
    "I've done this quest before!",
    'Somebody untie me!',
    'Not the H.A.M. again!',
    'Was that a whistle?',
] as const

/** Complex's line for the shot with this seed: the same for every viewer. */
export function tiedLine(seed: number): string {
    return seededPick(TIED_LINES, seed, 'complex-tied')
}
