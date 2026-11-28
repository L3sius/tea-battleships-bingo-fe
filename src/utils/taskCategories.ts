// The task list's groups, for the filter chips above it.

import type { TaskView } from '@/api/types'

// Chip order. A group the backend adds later still shows, after these.
const ORDER = ['Bosses', 'Raids', 'Slayer', 'Wilderness', 'Skilling', 'Sailing', 'Clues', 'Misc']

/** The groups the tasks fall into, in chip order, with how many tasks each holds. */
export function taskCategories(tasks: TaskView[]): { name: string; count: number }[] {
    const counts = new Map<string, number>()
    for (const t of tasks) if (t.category) counts.set(t.category, (counts.get(t.category) ?? 0) + 1)
    const rank = (name: string) => {
        const i = ORDER.indexOf(name)
        return i === -1 ? ORDER.length : i
    }
    return [...counts]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
}

/** The tasks in one group, or all of them when none is picked. */
export function inCategory(tasks: TaskView[], category: string | null): TaskView[] {
    return category === null ? tasks : tasks.filter((t) => t.category === category)
}
