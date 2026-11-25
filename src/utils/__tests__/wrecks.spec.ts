import { describe, expect, it } from 'vitest'
import type { ShipStatusShip, ShipStatusTeam } from '@/api/types'
import { shipDisplayName, wreckOf } from '@/utils/wrecks'

const ship = (over: Partial<ShipStatusShip>): ShipStatusShip => ({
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

    it('falls back to no art when the hull has none', () => {
        expect(wreckOf(ship({ image: undefined, cells: ['A1', 'A2', 'A3'] }))?.image).toBeNull()
    })
})

describe('shipDisplayName', () => {
    const fleets: ShipStatusTeam[] = [
        {
            teamId: 2,
            teamName: 'Chickens',
            locked: true,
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
