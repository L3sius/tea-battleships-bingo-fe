// The backend publishes a ship's cells (and how it was turned) once it's sunk,
// and never while it's afloat. Drawing a wreck is laying its art over the box
// those cells fill.

import type { Rotation } from '@/api/types'
import type { Fleet, FleetShip } from '@/utils/gameModel'
import { parseCoord } from '@/utils/coord'
import { shipCells } from '@/utils/board'
import { ROTATIONS, artTurn, footprintMask, footprintOutline, shapeOf, turnShape } from '@/utils/shipShape'

export interface Wreck {
    key: string
    displayName: string
    image: string | null
    cells: string[]
    /** Top-left cell of the ship's footprint, for grid placement. */
    row: number
    col: number
    /** How many cells the footprint spans down and across. */
    rows: number
    cols: number
    length: number
    /** Its long axis, for effects that run along the hull. */
    orientation: 'horizontal' | 'vertical'
    /** Degrees the art turns clockwise (see artTurn). */
    turn: number
    /** Shows only the ship's own cells of the box (a plus, an L), or null for a full rectangle. */
    mask: string | null
    /** An SVG path round those cells, one unit per cell, when there's a mask; a full rectangle has its border. */
    outline: string | null
}

type HullShip = Pick<FleetShip, 'key' | 'displayName' | 'image'> & { shape?: string[] | null; length?: number }

/**
 * How a ship lies, from its cells: the rotation the server sent, or else the
 * first turn of its shape that covers exactly those cells.
 */
function rotationOf(shape: string[], cells: string[], corner: string): Rotation {
    const want = [...cells].sort().join()
    return ROTATIONS.find((r) => shipCells(corner, r, shape).sort().join() === want) ?? 0
}

/** Where a ship lies, given its cells. Used for wrecks and for a team's own placed ships. */
export function hullAt(ship: HullShip, cells: string[], rotation?: Rotation | null): Wreck {
    const positions = cells.map(parseCoord)
    const row = Math.min(...positions.map((p) => p.row))
    const col = Math.min(...positions.map((p) => p.col))
    const shape = shapeOf({ shape: ship.shape, length: ship.length ?? cells.length })
    const corner = String.fromCharCode(65 + col) + (row + 1)
    const turn = rotation ?? rotationOf(shape, cells, corner)
    const grid = turnShape(shape, turn)
    const rows = grid.length
    const cols = grid[0]?.length ?? 1
    const mask = footprintMask(grid)
    return {
        key: ship.key,
        displayName: ship.displayName,
        image: ship.image ?? null,
        cells,
        row,
        col,
        rows,
        cols,
        length: cells.length,
        orientation: cols > rows ? 'horizontal' : 'vertical',
        turn: artTurn(shape, turn),
        mask,
        outline: mask ? footprintOutline(grid) : null,
    }
}

/** Where a sunk ship lies, or null while it's afloat (or its cells are held back). */
export function wreckOf(ship: FleetShip): Wreck | null {
    if (!ship.sunk || !ship.cells?.length) return null
    return hullAt(ship, ship.cells, ship.rotation)
}

/**
 * A ship's display name ("Cargo ship") from its key ("cargo_ship_1"). Keys are
 * per fleet, so look in the team that owns the ship. Falls back to a tidied key
 * if the fleet data hasn't loaded.
 */
export function shipDisplayName(fleets: Fleet[], ownerTeamId: number, key: string): string {
    const ship = fleets.find((t) => t.teamId === ownerTeamId)?.ships.find((s) => s.key === key)
    if (ship) return ship.displayName
    const words = key.replace(/_\d+$/, '').replace(/_/g, ' ')
    return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The shipped hull art is WebP; the backend names it `<hull>.png`. */
export function shipImageSrc(name: string): string {
    return /^(https?:)?\//.test(name) ? name : `/images/ships/${name.replace(/\.png$/i, '.webp')}`
}
