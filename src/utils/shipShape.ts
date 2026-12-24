// A ship's footprint and how it turns. The server's `shape` draws a ship at
// rotation 0, a row per string with `#` for a cell; placing it turns that
// 0, 90, 180 or 270 degrees clockwise. These mirror the server's maths so the
// board can preview a placement exactly where the server will put it.

export type Rotation = 0 | 90 | 180 | 270

export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270]

/** The next quarter turn clockwise. */
export function nextRotation(r: Rotation): Rotation {
    return ROTATIONS[(ROTATIONS.indexOf(r) + 1) % 4]!
}

/** The ship's shape, or a straight line across for an older payload without one. */
export function shapeOf(ship: { shape?: string[] | null; length: number }): string[] {
    return ship.shape?.length ? ship.shape : ['#'.repeat(Math.max(ship.length, 1))]
}

/** A straight ship is a single row; its art is drawn bow up, not in its shape's pose. */
export function isStraight(shape: string[]): boolean {
    return shape.length === 1
}

/** A quarter turn clockwise: the bottom row becomes the first column. */
function turned(grid: string[]): string[] {
    const width = grid[0]?.length ?? 0
    return Array.from({ length: width }, (_, c) =>
        grid.map((row) => row[c]).reverse().join(''),
    )
}

/** The shape turned `rotation` degrees clockwise. */
export function turnShape(shape: string[], rotation: Rotation): string[] {
    let grid = shape
    for (let i = 0; i < ROTATIONS.indexOf(rotation); i++) grid = turned(grid)
    return grid
}

/** Where the ship's cells sit inside its turned footprint, in reading order. */
export function footprintOffsets(grid: string[]): { row: number; col: number }[] {
    const out: { row: number; col: number }[] = []
    grid.forEach((line, row) => {
        for (let col = 0; col < line.length; col++) if (line[col] === '#') out.push({ row, col })
    })
    return out
}

/**
 * The cell of the turned footprint that sits under the pointer while placing:
 * the ship cell nearest the footprint's middle, so turning it spins round the
 * pointer instead of swinging away from it.
 */
export function grabOffset(grid: string[]): { row: number; col: number } {
    const mid = { row: (grid.length - 1) / 2, col: ((grid[0]?.length ?? 1) - 1) / 2 }
    const cells = footprintOffsets(grid)
    let best = cells[0]!
    let bestDist = Infinity
    for (const c of cells) {
        const d = (c.row - mid.row) ** 2 + (c.col - mid.col) ** 2
        if (d < bestDist) {
            best = c
            bestDist = d
        }
    }
    return best
}

/**
 * How far the art turns. A straight ship's art is drawn bow up, so lying across
 * (rotation 0) it turns a quarter, and each further turn follows clockwise.
 * Every other ship's art is drawn in its shape's own pose.
 */
export function artTurn(shape: string[], rotation: Rotation): number {
    if (!isStraight(shape)) return rotation
    return shape[0]!.length === 1 ? 0 : (rotation + 90) % 360
}

/** How round the outline's corners are, in cells: close to `--radius` on a board cell. */
const CORNER = 0.08

/**
 * An SVG path round the ship's cells, one unit per cell, for outlining a plus
 * or an L where a box's border would also fence in the gaps.
 */
export function footprintOutline(grid: string[]): string {
    const has = (row: number, col: number) => grid[row]?.[col] === '#'
    // Every cell side facing water, clockwise, from its start corner to its end.
    const next = new Map<string, [number, number]>()
    for (const { row: y, col: x } of footprintOffsets(grid)) {
        if (!has(y - 1, x)) next.set(`${x},${y}`, [x + 1, y])
        if (!has(y, x + 1)) next.set(`${x + 1},${y}`, [x + 1, y + 1])
        if (!has(y + 1, x)) next.set(`${x + 1},${y + 1}`, [x, y + 1])
        if (!has(y, x - 1)) next.set(`${x},${y + 1}`, [x, y])
    }
    let path = ''
    while (next.size) {
        const first = next.keys().next().value!
        const points: [number, number][] = []
        for (let at = first; next.has(at); ) {
            const to = next.get(at)!
            next.delete(at)
            points.push(to)
            at = to.join()
        }
        const n = points.length
        const steps = points.flatMap(([x, y], i) => {
            const [px, py] = points[(i + n - 1) % n]!
            const [qx, qy] = points[(i + 1) % n]!
            // Straight on: no corner here.
            if (x - px === qx - x && y - py === qy - y) return []
            const near = (from: number, to: number) => +(from + (to - from) * CORNER).toFixed(2)
            return [`${near(x, px)} ${near(y, py)}Q${x} ${y} ${near(x, qx)} ${near(y, qy)}`]
        })
        path += `M${steps.join('L')}Z`
    }
    return path
}

/**
 * A CSS mask that shows only the ship's cells inside its footprint box, so a
 * plus or an L doesn't tint the gaps, where another ship may lie. Null when the
 * footprint is a full rectangle and needs none.
 */
export function footprintMask(grid: string[]): string | null {
    if (grid.every((row) => !row.includes('.'))) return null
    const rows = grid.length
    const cols = grid[0]?.length ?? 0
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${cols} ${rows}' preserveAspectRatio='none'><path d='${footprintOutline(grid)}'/></svg>`
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
