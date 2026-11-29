// How long a timed power-up (a shield, a whiteout) still has, said short.

const HOUR = 60 * 60 * 1000

/**
 * "45m", "11h 20m", "1d 3h" (the chip's ⏳ says it's time left); null when `until` doesn't parse.
 * `soon` is the last hour, when it's worth drawing the eye. Minutes round up,
 * so it never says "0m" while there's still time.
 */
export function timeLeft(until: string, now: number): { text: string; soon: boolean } | null {
    const ms = Date.parse(until) - now
    if (Number.isNaN(ms)) return null
    if (ms <= 0) return { text: 'ending', soon: true }
    const mins = Math.ceil(ms / 60_000)
    const soon = ms < HOUR
    if (mins < 60) return { text: `${mins}m`, soon }
    const hours = Math.floor(mins / 60)
    if (hours < 24) return { text: `${hours}h${mins % 60 ? ` ${mins % 60}m` : ''}`, soon }
    const days = Math.floor(hours / 24)
    return { text: `${days}d${hours % 24 ? ` ${hours % 24}h` : ''}`, soon }
}
