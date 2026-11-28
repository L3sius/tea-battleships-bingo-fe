// How far along a task is, for the task list's bars and sorting.

import type { TaskView } from '@/api/types'

/** "A Ring of endurance, or 75 grand coffins": any one option finishes the task. */
export function isAlternatives(t: TaskView): boolean {
    return t.parts.length > 0 && t.parts.every((p) => p.kind === 'option')
}

/**
 * 0 to 100. An alternatives task counts as done/target 0/1 until one option is
 * in, so it goes by whichever option is closest instead.
 */
export function taskPercent(t: TaskView): number {
    if (isAlternatives(t)) {
        const best = Math.max(...t.parts.map((p) => (p.need ? Math.min(1, p.count / p.need) : 0)))
        return Math.round(best * 100)
    }
    return t.target > 0 ? Math.min(100, Math.round((t.done / t.target) * 100)) : 0
}

/** A bar only means something when the task takes more than one step. */
export function showsBar(t: TaskView): boolean {
    return isAlternatives(t) ? t.parts.some((p) => (p.need ?? 1) > 1) : t.target > 1
}

/** A riddle that's only capitals ("OLD UNION") is a cipher, shown in monospace like a clue scroll's. */
export function isCipher(riddle: string): boolean {
    return /^[A-Z][A-Z ]*$/.test(riddle.trim())
}
