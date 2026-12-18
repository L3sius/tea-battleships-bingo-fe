import { describe, expect, it } from 'vitest'
import type { TaskCredit, TaskView } from '@/api/types'
import { carries, formatPlayed } from '@/utils/carries'

function task(name: string, completedBy: string | null, crew: [string, number][]): TaskView {
    return {
        id: name,
        name,
        description: '',
        riddles: [],
        icon: null,
        category: null,
        tags: [],
        target: 3,
        done: 3,
        counts: {},
        parts: [],
        crew: crew.map(([n, share]): TaskCredit => ({ name: n, total: 1, counts: {}, share })),
        completed: true,
        completedBy,
        completedAt: '2027-01-01T12:00:00Z',
        sabotaged: false,
    }
}

describe('carries', () => {
    it('credits the top contributor with a carry and the finisher with a yoink', () => {
        const out = carries([task('Bandos', 'Bob', [['Alice', 2 / 3], ['Bob', 1 / 3]])])
        expect(out.get('Alice')).toEqual({ carried: ['Bandos'], yoinked: [] })
        expect(out.get('Bob')).toEqual({ carried: [], yoinked: ['Bandos'] })
    })

    it('goes by share, not by how many drops each added', () => {
        // Bob brought 15,000 dust but Alice the three Hallowfell: the crew list comes most drops first.
        const out = carries([task('Fallen angel', 'Alice', [['Bob', 0.5], ['Alice', 0.5 + 1e-12]])])
        expect(out.size).toBe(0)
        const lopsided = carries([task('Fallen angel', 'Bob', [['Bob', 0.25], ['Alice', 0.75]])])
        expect(lopsided.get('Alice')?.carried).toEqual(['Fallen angel'])
    })

    it('gives nothing when the finisher did most, at a tie, or for a hand completion', () => {
        const out = carries([
            task('Solo', 'Alice', [['Alice', 1]]),
            task('Mostly mine', 'Alice', [['Alice', 0.6], ['Bob', 0.4]]),
            task('Even', 'Carol', [['Alice', 0.4], ['Bob', 0.4], ['Carol', 0.2]]),
            task('By hand', null, []),
        ])
        expect(out.size).toBe(0)
    })

    it('skips tasks that are still open', () => {
        const open = { ...task('Open', null, [['Alice', 0.5]]), completed: false }
        expect(carries([open]).size).toBe(0)
    })
})

describe('formatPlayed', () => {
    it('shows hours and padded minutes, or minutes alone under an hour', () => {
        expect(formatPlayed(0)).toBe('0m')
        expect(formatPlayed(45 * 60 + 59)).toBe('45m')
        expect(formatPlayed(12 * 3600 + 5 * 60)).toBe('12h 05m')
    })
})
