import { describe, expect, it } from 'vitest'
import { seededPick, seededRoll } from '../seeded'

describe('seededRoll', () => {
    it('gives every viewer the same roll for the same seed and salt', () => {
        expect(seededRoll(123456, 'line')).toBe(seededRoll(123456, 'line'))
        expect(seededRoll(123456, 'line')).toBeGreaterThanOrEqual(0)
        expect(seededRoll(123456, 'line')).toBeLessThan(1)
    })

    it('rolls differently for different salts, so picks from one seed are independent', () => {
        const seeds = Array.from({ length: 200 }, (_, i) => i * 7919)
        const same = seeds.filter((s) => Math.floor(seededRoll(s, 'a') * 4) === Math.floor(seededRoll(s, 'b') * 4))
        // Independent picks of 1 in 4 agree about a quarter of the time.
        expect(same.length).toBeGreaterThan(20)
        expect(same.length).toBeLessThan(90)
    })

    it('handles negative and huge seeds', () => {
        for (const seed of [-1, -2147483648, 2 ** 40, 0]) {
            const roll = seededRoll(seed, 'x')
            expect(roll).toBeGreaterThanOrEqual(0)
            expect(roll).toBeLessThan(1)
        }
    })
})

describe('seededPick', () => {
    it('reaches every option over many seeds', () => {
        const pool = ['a', 'b', 'c', 'd', 'e']
        const seen = new Set(Array.from({ length: 300 }, (_, i) => seededPick(pool, i, 'pick')))
        expect(seen.size).toBe(pool.length)
    })
})
