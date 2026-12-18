import { describe, expect, it } from 'vitest'
import type { TaskPart, TaskView } from '@/api/types'
import { matchesSearch, normalize } from '@/utils/taskSearch'

const part = (name: string, sources: string[] | null = null) => ({ name, sources, items: null }) as unknown as TaskPart
const task = (over: Partial<TaskView>) =>
    ({ id: 'x', name: '', description: '', riddles: [], category: null, completedBy: null, parts: [], ...over }) as TaskView

const keywords = { 'sunfire-armour': ['fortis colosseum', 'sol heredit'], 'cryptic-cold-front': ['zulrah'] }

describe('normalize', () => {
    it('drops case, accents and apostrophes, and spaces out the rest', () => {
        expect(normalize("  Kree'arra  Toktz-xil-ul Šarūnas ")).toBe('kreearra toktz xil ul sarunas')
    })
})

describe('matchesSearch', () => {
    const sunfire = task({
        id: 'sunfire-armour', name: 'Sunfire fanatic', category: 'Bosses',
        description: 'Get 3 Sunfire fanatic armour pieces', parts: [part('Sunfire fanatic helm')],
    })

    it('matches everything on an empty query', () => {
        expect(matchesSearch(sunfire, '  ', keywords)).toBe(true)
    })

    it('finds the name, description, parts, sources and category', () => {
        const kq = task({ parts: [part('Dragon pickaxe', ['Kalphite Queen'])], completedBy: 'Lunizzzz' })
        expect(matchesSearch(sunfire, 'fanatic helm', keywords)).toBe(true)
        expect(matchesSearch(sunfire, 'bosses', keywords)).toBe(true)
        expect(matchesSearch(kq, 'kalphite', keywords)).toBe(true)
        expect(matchesSearch(kq, 'luni', keywords)).toBe(true)
    })

    it('finds hidden keywords, as you type', () => {
        expect(matchesSearch(sunfire, 'colos', keywords)).toBe(true)
        expect(matchesSearch(sunfire, 'Sol Heredit', keywords)).toBe(true)
    })

    it('needs every word, each at the start of a word', () => {
        expect(matchesSearch(sunfire, 'sunfire zulrah', keywords)).toBe(false)
        expect(matchesSearch(sunfire, 'anatic', keywords)).toBe(false)
    })

    it("never gives away a clue task's answer through its keywords", () => {
        const clue = task({ id: 'cryptic-cold-front', name: 'Cold front', riddles: ['Where the ice sleeps'] })
        expect(matchesSearch(clue, 'zulrah', keywords)).toBe(false)
        expect(matchesSearch(clue, 'ice sleeps', keywords)).toBe(true)
    })
})
