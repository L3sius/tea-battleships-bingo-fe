import { ref, watch } from 'vue'
import * as api from '@/api/client'
import type { ActivityItem } from '@/api/types'
import { useGameData } from '@/composables/useGameData'

// Every team's Dink activity, for the Live Feed. The stream doesn't announce
// activity (thousands of drops would flood it), so it's polled, and refetched
// whenever the game state moves, which is when a drop counted towards a task.
// The filters go to the server, so "task progress only" still reaches back
// past the flood of drops that didn't count.
const POLL_MS = 10000

const activity = ref<ActivityItem[]>([])
/** null: every team. */
const teamFilter = ref<number | null>(null)
const countedOnly = ref(false)
let started = false
let request = 0

async function refresh() {
    const id = ++request
    try {
        const items = await api.getFeed({ team: teamFilter.value, counted: countedOnly.value })
        if (id === request) activity.value = items
    } catch {
        // A failed poll just keeps the last feed; the next one tries again.
    }
}

function start() {
    if (started) return
    started = true
    const { state } = useGameData()
    refresh()
    setInterval(() => {
        if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
    watch([teamFilter, countedOnly], refresh)
    watch(() => state.value?.seq, refresh)
}

export function useActivity() {
    start()
    return { activity, teamFilter, countedOnly }
}
