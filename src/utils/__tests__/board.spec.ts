import { describe, expect, it } from 'vitest'
import type { BoardShape } from '@/api/types'
import { isPlayable, placementProblem, playableCells, shipCells } from '@/utils/board'

// A small teapot: the first and last columns of the outer rows aren't water.
const teapot: BoardShape = { width: 4, height: 3, rows: ['.##.', '####', '.##'] }
const boat = { key: 'boat', name: 'Boat', length: 2 }

describe('board shape', () => {
    it('lists only the # cells', () => {
        expect(playableCells(teapot)).toEqual(['B1', 'C1', 'A2', 'B2', 'C2', 'D2', 'B3', 'C3'])
    })

    it('treats cells past a short row, off the board or malformed as not playable', () => {
        expect(isPlayable(teapot, 'B1')).toBe(true)
        expect(isPlayable(teapot, 'A1')).toBe(false)
        expect(isPlayable(teapot, 'D3')).toBe(false)
        expect(isPlayable(teapot, 'Z9')).toBe(false)
        expect(isPlayable(teapot, 'nope')).toBe(false)
    })
})

describe('shipCells', () => {
    it('runs right for h and down for v', () => {
        expect(shipCells('B2', 'h', 3)).toEqual(['B2', 'C2', 'D2'])
        expect(shipCells('B1', 'v', 3)).toEqual(['B1', 'B2', 'B3'])
    })
})

describe('placementProblem', () => {
    it('accepts a ship on water', () => {
        expect(placementProblem(teapot, [], boat, 'A2', 'h')).toBeNull()
    })

    it('refuses a ship that leaves the board or crosses a gap in the shape', () => {
        expect(placementProblem(teapot, [], boat, 'D2', 'h')).toBe('Boat would leave the board at E2')
        expect(placementProblem(teapot, [], boat, 'A1', 'v')).toBe('Boat would leave the board at A1')
    })

    it('refuses overlap but allows touching, and a ship never blocks itself', () => {
        const placed = [{ key: 'dinghy', cells: ['B2'] }]
        expect(placementProblem(teapot, placed, boat, 'A2', 'h')).toBe('Boat would overlap another ship')
        expect(placementProblem(teapot, placed, boat, 'C2', 'h')).toBeNull()
        expect(placementProblem(teapot, [{ key: 'boat', cells: ['B2', 'C2'] }], boat, 'B2', 'v')).toBeNull()
    })
})
