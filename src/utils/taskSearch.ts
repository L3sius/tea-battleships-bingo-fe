// The task list's search: every word typed must start a word somewhere in what the task
// shows (name, description, riddle, parts, their sources, category, who completed
// it) or in its hidden keywords, so "dt2", "gwd" or "colosseum" find tasks whose
// text never says so.

import type { TaskView } from '@/api/types'
import { TASK_KEYWORDS } from '@/utils/taskKeywords'

/** Lower case, accents and apostrophes gone, anything else that isn't a letter or digit a space. */
export function normalize(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
}

/**
 * Everything a search looks through. A clue task gets no hidden keywords: its riddle
 * is for the players to solve, and a keyword matching the answer would give it away.
 */
export function searchText(task: TaskView, keywords: Record<string, string[]> = TASK_KEYWORDS): string {
    const parts = task.parts.flatMap((p) => [p.name, ...(p.sources ?? []), ...(p.items ?? [])])
    const hidden = task.riddles.length ? [] : (keywords[task.id] ?? [])
    return normalize([task.name, task.description, ...task.riddles, task.category ?? '', task.completedBy ?? '',
        ...parts, ...hidden].join(' '))
}

/**
 * Whether every word of the query starts a word of the task's search text, so "colos" finds
 * Colosseum while you type, but "rc" or "rat" don't hit the middle of arcane or pirate. An empty
 * query matches everything.
 */
export function matchesSearch(task: TaskView, query: string, keywords: Record<string, string[]> = TASK_KEYWORDS): boolean {
    const words = normalize(query).split(' ').filter(Boolean)
    if (!words.length) return true
    const tokens = searchText(task, keywords).split(' ')
    return words.every((w) => tokens.some((t) => t.startsWith(w)))
}
