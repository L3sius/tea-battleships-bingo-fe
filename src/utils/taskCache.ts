import { shallowReactive } from 'vue'
import type { TaskView } from '@/api/types'

/**
 * Every team's task list, kept for the whole visit and shared by every view that
 * shows one. Reopening a tab shows the last list at once while a fresh one loads
 * in the background, instead of starting empty each time.
 */
export function createTaskCache(fetchTasks: (team: number) => Promise<TaskView[]>) {
    const lists = shallowReactive(new Map<number, TaskView[]>())
    // The game state's seq each team's list was last asked for at, and the latest
    // request per team, so an older response landing late can't overwrite a newer one.
    const askedAt = new Map<number, number | undefined>()
    const latest = new Map<number, number>()
    let requests = 0

    function get(team: number): TaskView[] {
        return lists.get(team) ?? []
    }

    /** Fetches the team's list unless one was already asked for at this seq. */
    async function load(team: number, seq: number | undefined) {
        if (askedAt.has(team) && askedAt.get(team) === seq) return
        askedAt.set(team, seq)
        const id = ++requests
        latest.set(team, id)
        try {
            const list = await fetchTasks(team)
            if (latest.get(team) === id) lists.set(team, list)
        } catch {
            // Keep what we had, and let the next state change try again.
            if (latest.get(team) === id) askedAt.delete(team)
        }
    }

    return { get, load }
}
