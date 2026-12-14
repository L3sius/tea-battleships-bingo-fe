// The board's shape and fleet placement. The server is the authority on both;
// these mirror its checks only so the UI never offers a placement it would
// refuse.

import type { BoardShape } from '@/api/types'
import { formatCoord, parseCoord } from '@/utils/coord'
import { footprintOffsets, grabOffset, turnShape, type Rotation } from '@/utils/shipShape'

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

/** The cells a ship covers with its footprint's top-left corner at `at`, turned `rotation` clockwise, in reading order. */
export function shipCells(at: string, rotation: Rotation, shape: string[]): string[] {
    const { row, col } = parseCoord(at)
    return footprintOffsets(turnShape(shape, rotation)).map((o) => formatCoord(row + o.row, col + o.col))
}

export interface Placed {
    key: string
    cells: string[]
}

export interface PlaceableShip {
    key: string
    name: string
    shape: string[]
}

/**
 * Why the server would refuse this placement, or null if it would accept it.
 * Ships may touch but not overlap; the ship being moved doesn't block itself.
 */
export function placementProblem(
    board: BoardShape,
    placed: Placed[],
    ship: PlaceableShip,
    at: string,
    rotation: Rotation,
): string | null {
    const cells = shipCells(at, rotation, ship.shape)
    const off = cells.find((c) => !isPlayable(board, c))
    if (off) return `${ship.name} would leave the board at ${off}`
    const clash = placed.find((p) => p.key !== ship.key && p.cells.some((c) => cells.includes(c)))
    if (clash) return `${ship.name} would overlap another ship`
    return null
}

/**
 * Placing by pointing: the ship's grab cell (see grabOffset) goes under
 * `pointer`. Gives the footprint corner to send the server (null when the
 * ship would hang off the top or left edge), the cells it would cover that
 * exist on the grid, and why the server would refuse it.
 */
export function placementAtPointer(
    board: BoardShape,
    placed: Placed[],
    ship: PlaceableShip,
    pointer: string,
    rotation: Rotation,
): { at: string | null; cells: string[]; problem: string | null } {
    const grid = turnShape(ship.shape, rotation)
    const grab = grabOffset(grid)
    const p = parseCoord(pointer)
    const corner = { row: p.row - grab.row, col: p.col - grab.col }
    const offsets = footprintOffsets(grid).map((o) => ({ row: corner.row + o.row, col: corner.col + o.col }))
    const cells = offsets.filter((c) => c.row >= 0 && c.col >= 0).map((c) => formatCoord(c.row, c.col))
    if (corner.row < 0 || corner.col < 0) {
        return { at: null, cells, problem: `${ship.name} would leave the board` }
    }
    const at = formatCoord(corner.row, corner.col)
    return { at, cells, problem: placementProblem(board, placed, ship, at, rotation) }
}
