import { shallowReactive } from 'vue'
import type { TaskView } from '@/api/types'

/**
 * Every team's task list, kept for the whole visit and shared by every view that
 * shows one. A list is fetched once; after that the live stream's changed rows are
 * patched in. When a change comes without its rows (a replay after a reconnect, a
 * task the list doesn't have yet), the team's version goes up, and views watching
 * it load the list again, showing the old one meanwhile.
 */
export function createTaskCache(fetchTasks: (team: number) => Promise<TaskView[]>) {
    const lists = shallowReactive(new Map<number, TaskView[]>())
    const versions = shallowReactive(new Map<number, number>())
    // The version each team's list was last asked for at, and the latest request per team,
    // so an older response landing late can't overwrite a newer one.
    const askedAt = new Map<number, number>()
    const latest = new Map<number, number>()
    const inFlight = new Set<number>()
    let requests = 0

    function get(team: number): TaskView[] {
        return lists.get(team) ?? []
    }

    /** Goes up each time the team's list must be reloaded. */
    function version(team: number): number {
        return versions.get(team) ?? 0
    }

    /** Fetches the team's list unless it was already asked for at this version. */
    async function load(team: number, at: number = version(team)) {
        if (askedAt.get(team) === at) return
        askedAt.set(team, at)
        const id = ++requests
        latest.set(team, id)
        inFlight.add(team)
        try {
            const list = await fetchTasks(team)
            if (latest.get(team) === id) lists.set(team, list)
        } catch {
            // Keep what we had, and let the next change try again.
            if (latest.get(team) === id) askedAt.delete(team)
        } finally {
            if (latest.get(team) === id) inFlight.delete(team)
        }
    }

    /** The team's list must be reloaded (null: every team's). */
    function invalidate(team: number | null) {
        const teams = team === null ? [...new Set([...lists.keys(), ...askedAt.keys()])] : [team]
        for (const t of teams) versions.set(t, version(t) + 1)
    }

    /**
     * Puts changed rows into the team's list in place. A row the list doesn't have, or a fetch
     * still under way (its answer may predate these rows), reloads the list instead.
     */
    function patch(team: number, rows: TaskView[]) {
        // A fetch under way may answer with the list from before these rows: ask again.
        if (inFlight.has(team)) invalidate(team)
        const list = lists.get(team)
        if (!list) return
        if (rows.some((r) => !list.some((t) => t.id === r.id))) {
            invalidate(team)
            return
        }
        const byId = new Map(rows.map((r) => [r.id, r]))
        lists.set(team, list.map((t) => byId.get(t.id) ?? t))
    }

    return { get, version, load, invalidate, patch }
}
