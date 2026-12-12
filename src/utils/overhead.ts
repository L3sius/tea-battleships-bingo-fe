// Overhead text (src/assets/overheadText.css) is centred over whoever says it.

/** How far above a player's name (`.overhead-name`) their lines sit. */
export const NAME_GAP = 16

/** About how wide a letter of overhead text is, and the room kept either side of a line. */
const LETTER = 8
const MARGIN = 6

/** Where to centre a line over x so it isn't cut off at the screen's edge. */
export function overheadX(x: number, text: string, width: number): number {
    const half = (text.length * LETTER) / 2 + MARGIN
    return Math.min(width - half, Math.max(half, x))
}
