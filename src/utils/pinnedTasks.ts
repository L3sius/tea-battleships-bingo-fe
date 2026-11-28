import { ref, watch } from 'vue'
import type { TaskView } from '@/api/types'

// Tasks a player has pinned to the top of their team's list. Personal, so it
// lives on this device only, per team (a new team code starts with no pins).
const KEY = 'bb:pinned-tasks'

/** Team id → pinned task ids, most recently pinned first. */
export type Pins = Record<string, string[]>

/** Whatever is stored, as pins; anything malformed is dropped rather than trusted. */
export function parsePins(raw: string | null): Pins {
    try {
        const data: unknown = JSON.parse(raw ?? '{}')
        if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
        const pins: Pins = {}
        for (const [team, ids] of Object.entries(data)) {
            if (Array.isArray(ids)) pins[team] = ids.filter((id): id is string => typeof id === 'string')
        }
        return pins
    } catch {
        return {}
    }
}

/** Pins the task on top, or unpins it if it already was. */
export function togglePin(pins: Pins, team: number, id: string): Pins {
    const ids = pins[team] ?? []
    return { ...pins, [team]: ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids] }
}

/**
 * Splits the open tasks into pinned (in pin order) and the rest (order kept).
 * A completed task belongs under Completed whether it was pinned or not, so
 * callers pass only the tasks still to do.
 */
export function splitPinned(todo: TaskView[], pinnedIds: string[]): { pinned: TaskView[]; rest: TaskView[] } {
    const byId = new Map(todo.map((t) => [t.id, t]))
    const pinned = pinnedIds.flatMap((id) => byId.get(id) ?? [])
    const set = new Set(pinned.map((t) => t.id))
    return { pinned, rest: todo.filter((t) => !set.has(t.id)) }
}

function read(): Pins {
    try {
        return parsePins(localStorage.getItem(KEY))
    } catch {
        return {}
    }
}

export const pins = ref<Pins>(read())

watch(pins, (value) => {
    try {
        localStorage.setItem(KEY, JSON.stringify(value))
    } catch {
        // best-effort — a blocked localStorage just means pins reset per visit
    }
})
