// The board's shape and fleet placement. The server is the authority on both;
// these mirror its checks only so the UI never offers a placement it would
// refuse.

import type { BoardShape, Orientation } from '@/api/types'
import { formatCoord, parseCoord } from '@/utils/coord'

/** Every playable cell, row by row. */
export function playableCells(shape: BoardShape): string[] {
    const cells: string[] = []
    shape.rows.forEach((line, row) => {
        for (let col = 0; col < line.length; col++) {
            if (line[col] === '#') cells.push(formatCoord(row, col))
        }
    })
    return cells
}

export function isPlayable(shape: BoardShape, coord: string): boolean {
    let pos
    try {
        pos = parseCoord(coord)
    } catch {
        return false
    }
    return shape.rows[pos.row]?.[pos.col] === '#'
}

/** The cells a ship covers, bow first: `h` runs right, `v` runs down. */
export function shipCells(bow: string, orientation: Orientation, length: number): string[] {
    const { row, col } = parseCoord(bow)
    return Array.from({ length }, (_, i) => (orientation === 'h' ? formatCoord(row, col + i) : formatCoord(row + i, col)))
}

export interface Placed {
    key: string
    cells: string[]
}

/**
 * Why the server would refuse this placement, or null if it would accept it.
 * Ships may touch but not overlap; the ship being moved doesn't block itself.
 */
export function placementProblem(
    shape: BoardShape,
    placed: Placed[],
    ship: { key: string; name: string; length: number },
    bow: string,
    orientation: Orientation,
): string | null {
    const cells = shipCells(bow, orientation, ship.length)
    const off = cells.find((c) => !isPlayable(shape, c))
    if (off) return `${ship.name} would leave the board at ${off}`
    const clash = placed.find((p) => p.key !== ship.key && p.cells.some((c) => cells.includes(c)))
    if (clash) return `${ship.name} would overlap another ship`
    return null
}
