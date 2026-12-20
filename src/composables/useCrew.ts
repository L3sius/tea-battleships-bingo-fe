// Who's playing and where, from the backend's /crew (Dink activity, not on the stream). One poll
// for the whole page, running while anything that shows it is mounted: the Stats page's Crew tab
// and the board's Right now tab share it, so having both up never doubles the requests.

import { onMounted, onUnmounted, ref } from 'vue'
import * as api from '@/api/client'
import type { CrewView } from '@/api/types'

const POLL_MS = 30000

const crew = ref<CrewView | null>(null)
const failed = ref(false)
/** When the view was last fetched: "4 min ago" counts from here. */
const now = ref(Date.now())

let users = 0
let timer: ReturnType<typeof setInterval> | undefined
let request = 0

async function refresh() {
    const id = ++request
    try {
        const view = await api.getCrew()
        if (id !== request) return
        crew.value = view
        failed.value = false
    } catch {
        // Keeps the last view; the next poll tries again.
        failed.value = true
    }
    now.value = Date.now()
}

function onVisible() {
    if (document.visibilityState === 'visible') refresh()
}

export function useCrew() {
    onMounted(() => {
        if (users++ > 0) return
        refresh()
        // Only while the tab is in view; coming back to it catches up at once.
        timer = setInterval(() => document.visibilityState === 'visible' && refresh(), POLL_MS)
        document.addEventListener('visibilitychange', onVisible)
    })
    onUnmounted(() => {
        if (--users > 0) return
        clearInterval(timer)
        document.removeEventListener('visibilitychange', onVisible)
    })
    return { crew, failed, now, refresh }
}
