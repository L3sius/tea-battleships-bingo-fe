import { describe, expect, it } from 'vitest'
import { ADDED_AT, ATTACK_TYPES, attackTypeForSeed } from '../attackTypes'

describe('attackTypeForSeed', () => {
    it('picks from the styles that existed when the shot was fired', () => {
        // Before Solo H joined there were eight styles: seed 8 wraps round to the first.
        expect(attackTypeForSeed(8, '2026-11-20T12:00:00Z')).toBe('cannon')
        expect(attackTypeForSeed(7, '2026-11-20T12:00:00Z')).toBe('molanisk')
        // Once he's in, the same seed lands on him.
        expect(attackTypeForSeed(8, '2026-12-10T12:00:00Z')).toBe('solo-h')
    })

    it('uses every style for a shot happening now', () => {
        expect(attackTypeForSeed(ATTACK_TYPES.length - 1)).toBe(ATTACK_TYPES.at(-1))
    })

    it('replays an old shot the same however many styles are added later', () => {
        for (let seed = 0; seed < 40; seed++) {
            expect(attackTypeForSeed(seed, '2026-11-20T12:00:00Z')).toBe(ATTACK_TYPES[seed % 8])
        }
    })

    it('maps negative and fractional seeds into range', () => {
        expect(ATTACK_TYPES).toContain(attackTypeForSeed(-3, '2026-12-10T12:00:00Z'))
        expect(attackTypeForSeed(2.9, '2026-11-20T12:00:00Z')).toBe('laser')
    })

    it('has styles added in list order, so each pool is the list up to a point', () => {
        const dates = ATTACK_TYPES.map((type) => ADDED_AT[type])
        const firstDated = dates.findIndex((d) => d !== undefined)
        const later = firstDated < 0 ? [] : dates.slice(firstDated)
        expect(later.every((d) => d !== undefined)).toBe(true)
        const times = later.map((d) => Date.parse(d!))
        expect(times).toEqual([...times].sort((a, b) => a - b))
    })
})
