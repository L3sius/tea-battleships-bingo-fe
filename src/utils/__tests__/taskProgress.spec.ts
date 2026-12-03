import { describe, expect, it } from 'vitest'
import type { TaskPart, TaskView } from '@/api/types'
import { isAlternatives, isCipher, showsBar, taskPercent } from '@/utils/taskProgress'

function task(over: Partial<TaskView> = {}): TaskView {
    return {
        id: 't',
        name: 'T',
        description: '',
        riddles: [],
        icon: null,
        category: null,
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
        ...over,
    }
}

const option = (name: string, count: number, need: number): TaskPart => ({ name, kind: 'option', sources: null, count, need, icon: null, items: null })

describe('taskProgress', () => {
    it('goes by done over target for an ordinary task', () => {
        expect(taskPercent(task({ target: 4, done: 1 }))).toBe(25)
        expect(taskPercent(task({ target: 0 }))).toBe(0)
        expect(showsBar(task({ target: 4 }))).toBe(true)
        expect(showsBar(task({ target: 1 }))).toBe(false)
    })

    it('goes by the closest option for alternatives', () => {
        const ring = task({ parts: [option('Ring of endurance', 0, 1), option('Grand Hallowed Coffins', 30, 75)] })
        expect(isAlternatives(ring)).toBe(true)
        expect(taskPercent(ring)).toBe(40)
        expect(showsBar(ring)).toBe(true)
        // One option is in: the backend completes it, but the bar never overshoots.
        expect(taskPercent(task({ parts: [option('A', 3, 1), option('B', 0, 5)] }))).toBe(100)
    })

    it('needs a step past one before an alternatives task gets a bar', () => {
        expect(showsBar(task({ parts: [option('A', 0, 1), option('B', 0, 1)] }))).toBe(false)
    })

    it('only treats a task as alternatives when every part is an option', () => {
        const part: TaskPart = { name: 'Hard casket', kind: 'part', sources: null, count: 0, need: 1, icon: null, items: null }
        expect(isAlternatives(task({ parts: [part] }))).toBe(false)
        expect(isAlternatives(task())).toBe(false)
    })

    it('tells a cipher from a worded riddle', () => {
        expect(isCipher('GSZPPIZW')).toBe(true)
        expect(isCipher('QEH IEHKEV')).toBe(true)
        expect(isCipher('At the ring of herblore.')).toBe(false)
        expect(isCipher('OLD UNION.')).toBe(false)
    })
})
