import { describe, expect, it } from 'vitest'
import { mineFirst } from '@/utils/mineFirst'

const teams = [{ id: 0, name: 'Red' }, { id: 1, name: 'Blue' }]
const id = (t: { id: number }) => t.id

describe('mineFirst', () => {
    it('moves the logged-in team to the front', () => {
        expect(mineFirst(teams, 1, id).map((t) => t.name)).toEqual(['Blue', 'Red'])
    })

    it('keeps the order when that team is already first', () => {
        expect(mineFirst(teams, 0, id).map((t) => t.name)).toEqual(['Red', 'Blue'])
    })

    it('keeps the order when logged out', () => {
        expect(mineFirst(teams, null, id).map((t) => t.name)).toEqual(['Red', 'Blue'])
        expect(mineFirst(teams, undefined, id).map((t) => t.name)).toEqual(['Red', 'Blue'])
    })

    it('never changes the list it was given', () => {
        mineFirst(teams, 1, id)
        expect(teams.map((t) => t.name)).toEqual(['Red', 'Blue'])
    })
})
