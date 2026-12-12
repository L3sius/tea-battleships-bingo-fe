// The voice that calls a shot, in place of the old siren: one of these clips
// (public/voice/fire/<id>.ogg, cut from tools/voice/fire-raw.mp3, see tools/voice/README.md), picked
// from the shot's seed so every viewer hears the same one. The shot's warning window lasts as long
// as its line: the attack starts when he finishes talking.
import { seededPick } from './seeded'

export interface FireLine {
    id: string
    text: string
    /** The clip's length. */
    ms: number
    /** When "FIRE!" starts in the clip; null for a line with no countdown. */
    fireAtMs: number | null
}

export const FIRE_LINES: readonly FireLine[] = [
    { id: 'after-three', text: 'Five… four… three… er… what comes after three? Oh, FIRE!', ms: 6450, fireAtMs: 5660 },
    { id: 'teacups', text: 'Hold on to your teacups!', ms: 1850, fireAtMs: null },
    { id: 'looking', text: 'Five… four… is everyone looking? Good. Three… two… one… FIRE!', ms: 7200, fireAtMs: 5980 },
    { id: 'too-long', text: 'Ten, nine, eight… too long… FIRE!', ms: 4500, fireAtMs: 3660 },
    { id: 'lads', text: 'Count with me, lads! Five… four… three… two… one… FIRE!', ms: 6040, fireAtMs: 5240 },
]

export const fireVoiceSrc = (line: FireLine) => `/voice/fire/${line.id}.ogg`

/** A breath after his last word before the attack starts. */
export const AFTER_LINE_MS = 250

/**
 * The shot's line, and its warning window: the line plays as the shot is announced, and the attack
 * starts as he finishes, so every line has a window of its own length.
 */
export function fireCallFor(seed: number): { line: FireLine; warningMs: number } {
    const line = seededPick(FIRE_LINES, seed, 'fire-voice')
    return { line, warningMs: line.ms + AFTER_LINE_MS }
}

/** The longest any shot's warning can last. */
export const LONGEST_WARNING_MS = Math.max(...FIRE_LINES.map((l) => l.ms)) + AFTER_LINE_MS
