import { describe, expect, it } from 'vitest'
import { artTurn, footprintMask, grabOffset, nextRotation, shapeOf, turnShape } from '@/utils/shipShape'

describe('ship shapes', () => {
    it('turns a quarter clockwise each time, back to the start after four', () => {
        expect(nextRotation(0)).toBe(90)
        expect(nextRotation(270)).toBe(0)
        expect(turnShape(['#.#', '###'], 90)).toEqual(['##', '#.', '##'])
        expect(turnShape(['#.#', '###'], 180)).toEqual(['###', '#.#'])
    })

    it('falls back to a straight line when no shape is sent', () => {
        expect(shapeOf({ length: 3 })).toEqual(['###'])
        expect(shapeOf({ length: 3, shape: ['#..', '#..', '###'] })).toEqual(['#..', '#..', '###'])
    })

    it('turns straight art (drawn bow up) a quarter more than the ship, and shaped art with it', () => {
        expect(artTurn(['###'], 0)).toBe(90)
        expect(artTurn(['###'], 270)).toBe(0)
        expect(artTurn(['#'], 90)).toBe(0)
        expect(artTurn(['#.#', '###'], 180)).toBe(180)
    })

    it('grabs the ship cell nearest the middle of its footprint', () => {
        expect(grabOffset(['.#.', '###', '.#.'])).toEqual({ row: 1, col: 1 })
        expect(grabOffset(['#.#', '###'])).toEqual({ row: 1, col: 1 })
        expect(grabOffset(['##'])).toEqual({ row: 0, col: 0 })
    })

    it('masks only footprints with gaps', () => {
        expect(footprintMask(['##', '##'])).toBeNull()
        expect(footprintMask(['.#.', '###', '.#.'])).toMatch(/^url\("data:image\/svg\+xml,/)
    })
})
