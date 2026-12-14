import { describe, expect, it } from 'vitest'
import type { Fleet, FleetShip } from '@/utils/gameModel'
import { shipDisplayName, wreckOf } from '@/utils/wrecks'

const ship = (over: Partial<FleetShip>): FleetShip => ({
    key: 'destroyer_1',
    displayName: 'Destroyer',
    length: 3,
    sunk: true,
    image: 'destroyer-1.png',
    ...over,
})

describe('wreckOf', () => {
    it('places a horizontal wreck from its cells', () => {
        expect(wreckOf(ship({ cells: ['C4', 'D4', 'E4'] }))).toMatchObject({
            key: 'destroyer_1',
            displayName: 'Destroyer',
            image: 'destroyer-1.png',
            row: 3,
            col: 2,
            length: 3,
            orientation: 'horizontal',
        })
    })

    it('places a vertical wreck at its top cell, whichever end is the bow', () => {
        expect(wreckOf(ship({ cells: ['B7', 'B6', 'B5'] }))).toMatchObject({ row: 4, col: 1, orientation: 'vertical' })
    })

    it('leaves a one-cell hull unrotated', () => {
        expect(wreckOf(ship({ length: 1, cells: ['J10'] }))).toMatchObject({ row: 9, col: 9, orientation: 'vertical' })
    })

    it('draws nothing for a ship afloat or one whose cells are held back', () => {
        expect(wreckOf(ship({ sunk: false }))).toBeNull()
        expect(wreckOf(ship({ sunk: true, cells: undefined }))).toBeNull()
    })

    it('turns a straight hull clockwise with its rotation, its art drawn bow up', () => {
        expect(wreckOf(ship({ cells: ['C4', 'D4', 'E4'], rotation: 0 }))).toMatchObject({ rows: 1, cols: 3, turn: 90 })
        expect(wreckOf(ship({ cells: ['C4', 'D4', 'E4'], rotation: 180 }))).toMatchObject({ turn: 270 })
        expect(wreckOf(ship({ cells: ['B5', 'B6', 'B7'], rotation: 270 }))).toMatchObject({ rows: 3, cols: 1, turn: 0 })
    })

    it('boxes a shaped hull by its footprint and masks the gaps', () => {
        const tug = ship({ key: 'tugboat_1', length: 5, shape: ['#..', '#..', '###'], cells: ['A1', 'B1', 'C1', 'A2', 'A3'] })
        // No rotation sent: it is worked out from the cells.
        expect(wreckOf(tug)).toMatchObject({ row: 0, col: 0, rows: 3, cols: 3, turn: 90 })
        expect(wreckOf(tug)!.mask).toContain('svg')
        const barge = ship({ key: 'barge_1', length: 4, shape: ['##', '##'], cells: ['C3', 'D3', 'C4', 'D4'], rotation: 180 })
        expect(wreckOf(barge)).toMatchObject({ rows: 2, cols: 2, turn: 180, mask: null })
    })

    it('falls back to no art when the hull has none', () => {
        expect(wreckOf(ship({ image: null, cells: ['A1', 'A2', 'A3'] }))?.image).toBeNull()
    })
})

describe('shipDisplayName', () => {
    const fleets: Fleet[] = [
        {
            teamId: 2,
            teamName: 'Chickens',
            fleetDestroyed: false,
            ships: [ship({ key: 'cargo_ship_1', displayName: 'Cargo ship', length: 7 })],
        },
    ]

    it("uses the owning fleet's display name", () => {
        expect(shipDisplayName(fleets, 2, 'cargo_ship_1')).toBe('Cargo ship')
    })

    it('tidies the key when the fleet is unknown', () => {
        expect(shipDisplayName([], 2, 'cargo_ship_1')).toBe('Cargo ship')
        expect(shipDisplayName(fleets, 1, 'speedboat_3')).toBe('Speedboat')
    })
})
