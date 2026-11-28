// Wording and grouping for the Crew tab.

import type { CrewActivity, CrewHelp, CrewPlayer, CrewTeam } from '@/api/types'

/** "just now", "4 min ago", "3 h ago", "2 d ago". */
export function timeAgo(iso: string | null, now: number): string | null {
    if (!iso) return null
    const ms = now - Date.parse(iso)
    if (Number.isNaN(ms)) return null
    const min = Math.floor(ms / 60000)
    if (min < 1) return 'just now'
    if (min < 60) return `${min} min ago`
    const h = Math.floor(min / 60)
    return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`
}

/** What the player was at: the boss or source as Dink names it, or "Hard caskets". */
export function activityTitle(a: CrewActivity): string {
    return a.kind === 'clue' ? `${a.label.charAt(0).toUpperCase()}${a.label.slice(1)} caskets` : a.label
}

/**
 * The tasks shown as chips and the rest, which wait behind "+ N more". The
 * backend ranks them most specific first, so broad ones like "Any boss pet"
 * end up in the rest.
 */
export function splitHelps(helps: CrewHelp[], shown = 3): { chips: CrewHelp[]; more: CrewHelp[] } {
    return { chips: helps.slice(0, shown), more: helps.slice(shown) }
}

export interface CrewFocus {
    title: string
    players: string[]
    /** Distinct open tasks the players there are helping. */
    tasks: number
}

/**
 * A team at a glance: where its playing members are right now, busiest spot
 * first ("DT2 bosses (2 players) → 7 tasks"). Only active players count, by
 * their main activity.
 */
export function teamFocus(team: CrewTeam): CrewFocus[] {
    const byTitle = new Map<string, { players: string[]; tasks: Set<string> }>()
    for (const p of team.players) {
        const a = p.status === 'active' ? p.activities[0] : undefined
        if (!a) continue
        const title = activityTitle(a)
        const spot = byTitle.get(title) ?? { players: [], tasks: new Set<string>() }
        spot.players.push(p.name)
        a.helps.forEach((h) => spot.tasks.add(h.id))
        byTitle.set(title, spot)
    }
    return [...byTitle]
        .map(([title, s]) => ({ title, players: s.players, tasks: s.tasks.size }))
        .sort((a, b) => b.players.length - a.players.length || b.tasks - a.tasks || a.title.localeCompare(b.title))
}

/** How many on the team are playing (active or online). */
export function playingCount(team: CrewTeam): number {
    return team.players.filter((p: CrewPlayer) => p.status !== 'offline').length
}
