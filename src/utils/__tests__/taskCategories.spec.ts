import { describe, expect, it } from 'vitest'
import type { TaskView } from '@/api/types'
import { inCategory, taskCategories } from '@/utils/taskCategories'

const task = (id: string, category: string | null): TaskView => ({
    id,
    name: id,
    description: '',
    riddles: [],
    icon: null,
    category,
    tags: [],
    target: 1,
    done: 0,
    counts: {},
    parts: [],
    crew: [],
    completed: false,
    completedBy: null,
    completedAt: null,
    sabotaged: false,
})

describe('taskCategories', () => {
    const tasks = [
        task('cow', 'Clues'),
        task('nex', 'Bosses'),
        task('herbi', 'Skilling'),
        task('fishing-trawler', 'Fishing'),
        task('vorkath', 'Bosses'),
        task('loose', null),
    ]

    it('counts each group, in chip order, with unknown groups last', () => {
        expect(taskCategories(tasks)).toEqual([
            { name: 'Bosses', count: 2 },
            { name: 'Skilling', count: 1 },
            { name: 'Clues', count: 1 },
            { name: 'Fishing', count: 1 },
        ])
    })

    it('filters to one group, or none', () => {
        expect(inCategory(tasks, 'Bosses').map((t) => t.id)).toEqual(['nex', 'vorkath'])
        expect(inCategory(tasks, null)).toHaveLength(6)
    })
})
