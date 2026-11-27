// Blue is a deep royal blue, not sky blue, so the blue team stands apart from
// the icy board.
const PALETTE = ['#4d7dff', '#ff4a4a', '#e0a83c', '#5cb85c', '#b478e0', '#4ad0c9']

/** Teams named after a colour get that colour, so "Red" is never drawn blue. */
const BY_NAME: Record<string, string> = {
    blue: '#4d7dff',
    red: '#ff4a4a',
    gold: '#e0a83c',
    yellow: '#e0a83c',
    orange: '#e0a83c',
    green: '#5cb85c',
    purple: '#b478e0',
    teal: '#4ad0c9',
    cyan: '#4ad0c9',
}

/**
 * The API doesn't return a colour per team. A team whose name is (or starts
 * with) a colour word gets that colour; any other team gets one by its position
 * in the (stable-ordered) teams list.
 */
export function teamColor(teams: { id: number; name?: string }[], teamId: number): string {
    const index = teams.findIndex((t) => t.id === teamId)
    const word = teams[index]?.name?.trim().toLowerCase().split(/\s+/)[0]
    if (word && BY_NAME[word]) return BY_NAME[word]
    return PALETTE[index >= 0 ? index % PALETTE.length : 0]!
}
