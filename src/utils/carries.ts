// Carried and Yoinked, the Statistics page's banter stats: who did most of a
// task but watched a teammate land the final drop, and who landed it.

import type { TaskView } from '@/api/types'

export interface Carries {
    /** Tasks the player did the most for, that someone else finished. */
    carried: string[]
    /** Tasks the player finished, that someone else did the most for. */
    yoinked: string[]
}

// Shares are sums of fractions, so two equal ones can differ in the last digits.
const TIE = 1e-6

/**
 * Per member, by roster name. A task counts only when its finisher isn't its
 * clear top contributor: a tie at the top carries nobody, and a hand
 * completion (no finisher) or a single-drop task (the finisher did it all)
 * gives neither.
 */
export function carries(tasks: TaskView[]): Map<string, Carries> {
    const out = new Map<string, Carries>()
    const of = (name: string) => {
        let c = out.get(name)
        if (!c) out.set(name, (c = { carried: [], yoinked: [] }))
        return c
    }
    for (const t of tasks) {
        if (!t.completed || !t.completedBy || !t.crew.length) continue
        const [top, next] = [...t.crew].sort((a, b) => b.share - a.share)
        if (!top || top.share <= 0) continue
        if (next && top.share - next.share < TIE) continue
        if (top.name === t.completedBy) continue
        of(top.name).carried.push(t.name)
        of(t.completedBy).yoinked.push(t.name)
    }
    return out
}

/** "12h 05m", "45m", or "0m": hours at sea for the stats. */
export function formatPlayed(seconds: number): string {
    const minutes = Math.floor(seconds / 60)
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}
