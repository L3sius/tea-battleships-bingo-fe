import { describe, expect, it } from 'vitest'
import type { ActivityItem } from '@/api/types'
import { petShelf } from '@/utils/pets'

const item = (id: number, at: string, rsn: string, member: string | null, observation: ActivityItem['observation']): ActivityItem => ({
    id,
    at,
    team: 0,
    rsn,
    member,
    observation,
    counted: true,
})

describe('petShelf', () => {
    it('keeps only pets, oldest first', () => {
        const shelf = petShelf([
            item(3, '2026-12-02T10:00:00Z', 'Woox', 'Woox', { kind: 'pet', name: 'Vorki' }),
            item(2, '2026-12-01T10:00:00Z', 'Woox', 'Woox', { kind: 'loot', source: 'Vorkath', items: [] }),
            item(1, '2026-12-01T09:00:00Z', 'Zezima', 'Zezima', { kind: 'pet', name: 'Herbi' }),
        ])
        expect(shelf.map((p) => p.name)).toEqual(['Herbi', 'Vorki'])
    })

    it('credits the roster name and remembers the alt it dropped on', () => {
        const [pet] = petShelf([item(1, '2026-12-01T09:00:00Z', 'Zezima Alt', 'Zezima', { kind: 'pet', name: 'Herbi' })])
        expect(pet).toMatchObject({ player: 'Zezima', alt: 'Zezima Alt' })
    })

    it('falls back to the account name when it has left the roster', () => {
        const [pet] = petShelf([item(1, '2026-12-01T09:00:00Z', 'Gone Guy', null, { kind: 'pet', name: 'Herbi' })])
        expect(pet).toMatchObject({ player: 'Gone Guy', alt: null })
    })
})
