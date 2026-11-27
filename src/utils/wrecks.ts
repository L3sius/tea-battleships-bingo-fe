// The backend publishes a ship's cells (bow to stern) once it's sunk, and never
// while it's afloat. Drawing a wreck is just laying its art over those cells.

import type { Fleet, FleetShip } from '@/utils/gameModel'
import { parseCoord } from '@/utils/coord'

export interface Wreck {
    key: string
    displayName: string
    image: string | null
    cells: string[]
    /** Top-left cell of the run, for grid placement. */
    row: number
    col: number
    length: number
    orientation: 'horizontal' | 'vertical'
}

/** Where a ship lies, given its cells. Used for wrecks and for a team's own placed ships. */
export function hullAt(ship: Pick<FleetShip, 'key' | 'displayName' | 'image'>, cells: string[]): Wreck {
    const positions = cells.map(parseCoord)
    const rows = positions.map((p) => p.row)
    const cols = positions.map((p) => p.col)
    return {
        key: ship.key,
        displayName: ship.displayName,
        image: ship.image ?? null,
        cells,
        row: Math.min(...rows),
        col: Math.min(...cols),
        length: cells.length,
        // A 1-cell hull has no meaningful orientation, so leave its art unrotated.
        orientation: cells.length > 1 && new Set(rows).size === 1 ? 'horizontal' : 'vertical',
    }
}

/** Where a sunk ship lies, or null while it's afloat (or its cells are held back). */
export function wreckOf(ship: FleetShip): Wreck | null {
    if (!ship.sunk || !ship.cells?.length) return null
    return hullAt(ship, ship.cells)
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
