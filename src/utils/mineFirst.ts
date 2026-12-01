// Lists of teams put the logged-in team first, so your own side is where you look first.
// Display order only: team colours come from the API's order (teamColors.ts), so the
// shared `teams` list itself must keep that order.

/** `items` with the one whose id is `mine` moved to the front; unchanged (a copy) when logged out. */
export function mineFirst<T>(items: readonly T[], mine: number | null | undefined, idOf: (item: T) => number): T[] {
    if (mine == null) return [...items]
    return [...items.filter((x) => idOf(x) === mine), ...items.filter((x) => idOf(x) !== mine)]
}
