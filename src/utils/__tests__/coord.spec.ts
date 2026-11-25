import { describe, expect, it } from 'vitest'
import { formatCoord, parseCoord } from '@/utils/coord'
import { ATTACK_TYPES, attackTypeForSeed } from '@/utils/attackTypes'

describe('coords', () => {
    it('parses letters as columns and numbers as rows, 0-indexed', () => {
        expect(parseCoord('C4')).toEqual({ col: 2, row: 3 })
        expect(parseCoord(' j10 ')).toEqual({ col: 9, row: 9 })
    })

    it('round-trips every cell of a 10x10 board', () => {
        for (let row = 0; row < 10; row++) {
            for (let col = 0; col < 10; col++) expect(parseCoord(formatCoord(row, col))).toEqual({ row, col })
        }
    })

    it('rejects anything that is not a coordinate', () => {
        for (const bad of ['', '4C', 'AA1', 'A', 'A100']) expect(() => parseCoord(bad)).toThrow()
    })
})

describe('attackTypeForSeed', () => {
    it('maps seeds onto the styles in order, wrapping around', () => {
        expect(attackTypeForSeed(0)).toBe('cannon')
        expect(attackTypeForSeed(ATTACK_TYPES.length)).toBe('cannon')
        expect(attackTypeForSeed(ATTACK_TYPES.length + 1)).toBe('nuke')
    })

    it('copes with negative and fractional seeds', () => {
        expect(attackTypeForSeed(-1)).toBe(ATTACK_TYPES[ATTACK_TYPES.length - 1])
        expect(attackTypeForSeed(2.9)).toBe(attackTypeForSeed(2))
    })
})
