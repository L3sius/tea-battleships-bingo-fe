import { computed, watch, type Ref } from 'vue'
import * as api from '@/api/client'
import type { TaskView } from '@/api/types'
import { onTaskRows, onTasksStale, useGameData } from '@/composables/useGameData'
import { createTaskCache } from '@/utils/taskCache'

const cache = createTaskCache(api.getTeamTasks)
let wired = false

// The stream carries the rows that change, so a list is fetched once and then kept up to date in
// place; it's only fetched again when a change comes without its rows (see utils/taskCache).
function wire() {
    if (wired) return
    wired = true
    useGameData()
    onTaskRows((team, rows) => cache.patch(team, rows))
    onTasksStale((team) => cache.invalidate(team))
}

// Negative ids are the tour's made-up teams (tour/world.ts): nothing to fetch.
const real = (team: number | null): team is number => team !== null && team >= 0

/** One team's task list with progress (public), shared and kept between views. */
export function useTeamTasks(teamId: Ref<number | null>) {
    wire()
    const tasks = computed(() => (real(teamId.value) ? cache.get(teamId.value) : []))
    watch(
        () => (real(teamId.value) ? ([teamId.value, cache.version(teamId.value)] as const) : null),
        (wanted) => {
            if (wanted) cache.load(...wanted)
        },
        { immediate: true },
    )
    return { tasks }
}

/** Several teams' task lists at once, by team id. */
export function useTeamTaskLists(teamIds: Ref<number[]>) {
    wire()
    const lists = computed(() => {
        const out: Record<number, TaskView[]> = {}
        for (const id of teamIds.value.filter(real)) out[id] = cache.get(id)
        return out
    })
    watch(
        () => teamIds.value.filter(real).map((id) => [id, cache.version(id)] as const),
        (wanted) => wanted.forEach(([id, version]) => cache.load(id, version)),
        { immediate: true, deep: true },
    )
    return { lists }
}
