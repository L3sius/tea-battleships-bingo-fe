import { ref, watch } from 'vue'
import * as api from '@/api/client'
import type { ActivityItem } from '@/api/types'
import { onFeedItem, onReconnect } from '@/composables/useGameData'
import { withFeedItem } from '@/utils/feedEntries'

// Every team's Dink activity, for the Live Feed. Loaded once (and again when the
// team filter changes or the stream reconnects); after that the stream pushes each
// new item. The team filter goes to the server, and pushed items are filtered the
// same way. (The API also takes `counted`; the feed no longer offers that filter.)
/** As many as the server returns by default. */
const LIMIT = 200

const activity = ref<ActivityItem[]>([])
/** null: every team. */
const teamFilter = ref<number | null>(null)
let started = false
let request = 0

async function refresh() {
    const id = ++request
    try {
        const items = await api.getFeed({ team: teamFilter.value })
        if (id === request) activity.value = items
    } catch {
        // A failed load keeps the last feed; the next reconnect or filter change tries again.
    }
}

function start() {
    if (started) return
    started = true
    refresh()
    watch(teamFilter, refresh)
    onFeedItem((item) => {
        if (teamFilter.value !== null && item.team !== teamFilter.value) return
        activity.value = withFeedItem(activity.value, item, LIMIT)
    })
    onReconnect(refresh)
}

export function useActivity() {
    start()
    return { activity, teamFilter }
}
