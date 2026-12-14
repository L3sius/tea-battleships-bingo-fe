import { describe, expect, it } from 'vitest'
import type { BoardShape } from '@/api/types'
import { isPlayable, placementAtPointer, placementProblem, playableCells, shipCells } from '@/utils/board'

// A small teapot: the first and last columns of the outer rows aren't water.
const teapot: BoardShape = { width: 4, height: 3, rows: ['.##.', '####', '.##'] }
const boat = { key: 'boat', name: 'Boat', shape: ['##'] }
const open: BoardShape = { width: 5, height: 5, rows: ['#####', '#####', '#####', '#####', '#####'] }
const plus = { key: 'plus', name: 'Icebreaker', shape: ['.#.', '###', '.#.'] }
const tug = { key: 'tug', name: 'Tugboat', shape: ['#..', '#..', '###'] }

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
    it('lays a straight ship across at 0 and down at 90', () => {
        expect(shipCells('B2', 0, ['###'])).toEqual(['B2', 'C2', 'D2'])
        expect(shipCells('B1', 90, ['###'])).toEqual(['B1', 'B2', 'B3'])
    })

    it('turns a shape clockwise round its footprint, as the server does', () => {
        expect(shipCells('A1', 0, tug.shape)).toEqual(['A1', 'A2', 'A3', 'B3', 'C3'])
        expect(shipCells('A1', 90, tug.shape)).toEqual(['A1', 'B1', 'C1', 'A2', 'A3'])
        expect(shipCells('A1', 180, tug.shape)).toEqual(['A1', 'B1', 'C1', 'C2', 'C3'])
        expect(shipCells('A1', 270, tug.shape)).toEqual(['C1', 'C2', 'A3', 'B3', 'C3'])
    })
})

describe('placementProblem', () => {
    it('accepts a ship on water', () => {
        expect(placementProblem(teapot, [], boat, 'A2', 0)).toBeNull()
    })

    it('refuses a ship that leaves the board or crosses a gap in the shape', () => {
        expect(placementProblem(teapot, [], boat, 'D2', 0)).toBe('Boat would leave the board at E2')
        expect(placementProblem(teapot, [], boat, 'A1', 90)).toBe('Boat would leave the board at A1')
    })

    it('refuses overlap but allows touching, and a ship never blocks itself', () => {
        const placed = [{ key: 'dinghy', cells: ['B2'] }]
        expect(placementProblem(teapot, placed, boat, 'A2', 0)).toBe('Boat would overlap another ship')
        expect(placementProblem(teapot, placed, boat, 'C2', 0)).toBeNull()
        expect(placementProblem(teapot, [{ key: 'boat', cells: ['B2', 'C2'] }], boat, 'B2', 90)).toBeNull()
    })

    it('lets another ship sit in a plus\'s empty corner', () => {
        expect(placementProblem(open, [{ key: 'dinghy', cells: ['A1'] }], plus, 'A1', 0)).toBeNull()
    })
})

describe('placementAtPointer', () => {
    it('puts the middle of a plus under the pointer', () => {
        expect(placementAtPointer(open, [], plus, 'C3', 0)).toEqual({
            at: 'B2', cells: ['C2', 'B3', 'C3', 'D3', 'C4'], problem: null,
        })
    })

    it('refuses a ship hanging off the top or left edge, showing only the cells on the grid', () => {
        const spot = placementAtPointer(open, [], plus, 'A1', 0)
        expect(spot.at).toBeNull()
        expect(spot.problem).toBe('Icebreaker would leave the board')
        expect(spot.cells).toEqual(['A1', 'B1', 'A2'])
    })

    it('keeps the first cell of a two-cell boat under the pointer', () => {
        expect(placementAtPointer(open, [], boat, 'B2', 0).at).toBe('B2')
        expect(placementAtPointer(open, [], boat, 'B2', 90).at).toBe('B2')
    })
})
