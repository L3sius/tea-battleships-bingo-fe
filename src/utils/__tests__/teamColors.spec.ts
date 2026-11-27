import { describe, expect, it } from 'vitest'
import { teamColor } from '@/utils/teamColors'

describe('teamColor', () => {
    it('gives a colour-named team its own colour, whatever its position', () => {
        const teams = [
            { id: 0, name: 'Red' },
            { id: 1, name: 'Blue' },
        ]
        expect(teamColor(teams, 0)).toBe('#ff4a4a')
        expect(teamColor(teams, 1)).toBe('#4d7dff')
    })

    it('reads the first word, ignoring case', () => {
        expect(teamColor([{ id: 3, name: 'green goblins' }], 3)).toBe('#5cb85c')
    })

    it('falls back to the palette by position', () => {
        const teams = [
            { id: 0, name: 'Chickens' },
            { id: 1, name: 'Tea' },
        ]
        expect(teamColor(teams, 0)).toBe('#4d7dff')
        expect(teamColor(teams, 1)).toBe('#ff4a4a')
        expect(teamColor([{ id: 0 }], 0)).toBe('#4d7dff')
    })
})
