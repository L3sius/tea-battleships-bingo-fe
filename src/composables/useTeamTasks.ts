import { ref, watch, type Ref } from 'vue'
import * as api from '@/api/client'
import type { TaskView } from '@/api/types'
import { useGameData } from '@/composables/useGameData'

/**
 * One team's task list with progress (public). Refetched when the game state
 * moves, since a completed task or new progress bumps it.
 */
export function useTeamTasks(teamId: Ref<number | null>) {
    const { state } = useGameData()
    const tasks = ref<TaskView[]>([])
    let request = 0

    async function refresh() {
        const id = ++request
        const team = teamId.value
        // Negative ids are the tour's made-up teams (tour/world.ts): nothing to fetch.
        if (team === null || team < 0) {
            tasks.value = []
            return
        }
        try {
            const list = await api.getTeamTasks(team)
            if (id === request) tasks.value = list
        } catch {
            // Keep what we had; the next state change tries again.
        }
    }

    watch([teamId, () => state.value?.seq], refresh, { immediate: true })
    return { tasks }
}
