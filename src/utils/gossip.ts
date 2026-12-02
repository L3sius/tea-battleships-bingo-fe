// Harbour gossip as chat (PortSarimView.vue): which day a line belongs to, and its
// text split so board coordinates can be drawn as chips without any HTML.

const DAY = 24 * 60 * 60 * 1000

function startOfDay(t: number): number {
    const d = new Date(t)
    d.setHours(0, 0, 0, 0)
    return d.getTime()
}

/** "Today", "Yesterday", or a short date ("Mon 1 Dec") for the divider above a day's lines. */
export function dayLabel(at: string, now: number, locale?: string): string {
    const t = Date.parse(at)
    const days = Math.round((startOfDay(now) - startOfDay(t)) / DAY)
    if (days === 0) return 'Today'
    if (days === 1) return 'Yesterday'
    return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(t))
}

export interface GossipPiece {
    text: string
    coord: boolean
}

/** The line in pieces, board coordinates ("A2", "J10") marked; the first letter capitalised, as a bubble starts a sentence. */
export function gossipPieces(text: string): GossipPiece[] {
    const out: GossipPiece[] = []
    const re = /\b([A-Z]\d{1,2})\b/g
    let last = 0
    for (const m of text.matchAll(re)) {
        if (m.index! > last) out.push({ text: text.slice(last, m.index), coord: false })
        out.push({ text: m[1]!, coord: true })
        last = m.index! + m[0].length
    }
    if (last < text.length) out.push({ text: text.slice(last), coord: false })
    const first = out[0]
    if (first && !first.coord) first.text = first.text.charAt(0).toUpperCase() + first.text.slice(1)
    return out
}
