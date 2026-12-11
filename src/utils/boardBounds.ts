// Where the board a cell is on sits on screen, for attacks that stage round the whole board.

/** The top, left and right of the board `cell` is on: every cell beside it in its grid. */
export function boardBounds(cell: HTMLElement): { top: number; left: number; right: number } {
    const rect = cell.getBoundingClientRect()
    let { top, left, right } = rect
    for (const other of cell.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-coord]') ?? []) {
        const r = other.getBoundingClientRect()
        top = Math.min(top, r.top)
        left = Math.min(left, r.left)
        right = Math.max(right, r.right)
    }
    return { top, left, right }
}
