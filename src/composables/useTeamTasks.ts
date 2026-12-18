import { computed, watch, type Ref } from 'vue'
import * as api from '@/api/client'
import { useGameData } from '@/composables/useGameData'
import { createTaskCache } from '@/utils/taskCache'

const cache = createTaskCache(api.getTeamTasks)

/**
 * One team's task list with progress (public). Refetched when the game state
 * moves, since a completed task or new progress bumps it. Lists are shared and
 * kept between views, so reopening one shows the last list straight away.
 */
export function useTeamTasks(teamId: Ref<number | null>) {
    const { state } = useGameData()
    // Negative ids are the tour's made-up teams (tour/world.ts): nothing to fetch.
    const tasks = computed(() => (teamId.value === null || teamId.value < 0 ? [] : cache.get(teamId.value)))

    watch(
        [teamId, () => state.value?.seq],
        ([team, seq]) => {
            if (team !== null && team >= 0) cache.load(team, seq)
        },
        { immediate: true },
    )
    return { tasks }
}
