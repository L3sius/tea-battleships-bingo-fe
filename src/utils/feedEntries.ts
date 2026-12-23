// The Live Feed: every team's Dink activity and task completions, merged
// newest first. Shots have their own tab (Battles), so they don't drown here.

import type { ActivityItem, CompletedTask, Observation } from '@/api/types'

export type FeedEntry =
    | { type: 'activity'; key: string; at: string; team: number; item: ActivityItem; line: ActivityLine }
    | { type: 'task'; key: string; at: string; team: number; name: string; by: string | null; reward: string }

/** A completed task and the team that completed it. */
export interface TeamCompletion extends CompletedTask {
    team: number
}

/** A Dink event as a sentence: "<who> <text> <detail>". */
export interface ActivityLine {
    /** The feed marker and the class that tints it. */
    icon: string
    tone: 'loot' | 'clue' | 'kill' | 'slayer' | 'pet' | 'ca' | 'death'
    text: string
    detail: string | null
}

const GP = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

function gp(value: number): string | null {
    return value > 0 ? `${GP.format(value)} gp` : null
}

function itemsText(items: { name: string; quantity: number }[]): string {
    if (!items.length) return 'nothing'
    const named = items.slice(0, 3).map((i) => (i.quantity > 1 ? `${i.quantity}× ${i.name}` : i.name))
    return items.length > 3 ? `${named.join(', ')} +${items.length - 3} more` : named.join(', ')
}

function duration(seconds: number): string {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return m ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`
}

export function describe(o: Observation): ActivityLine {
    switch (o.kind) {
        case 'loot': {
            const value = o.items.reduce((n, i) => n + i.priceEach * i.quantity, 0)
            return { icon: '◆', tone: 'loot', text: `got ${itemsText(o.items)} from ${o.source}`, detail: gp(value) }
        }
        case 'clue': {
            const value = o.items.reduce((n, i) => n + i.priceEach * i.quantity, 0)
            return { icon: '◇', tone: 'clue', text: `opened a ${o.tier} casket`, detail: gp(value) }
        }
        case 'kill_count':
            // Dink sends agility laps as kill counts, with the course as the boss.
            return {
                icon: o.lap ? '»' : '☠',
                tone: 'kill',
                text: o.lap ? `ran a lap of ${o.boss}` : `killed ${o.boss}`,
                detail: o.seconds === null ? null : duration(o.seconds),
            }
        case 'slayer':
            return { icon: '⚔', tone: 'slayer', text: `finished a ${o.task} slayer task`, detail: null }
        case 'pet':
            return { icon: '❖', tone: 'pet', text: `got a pet: ${o.name}!`, detail: null }
        case 'combat_achievement':
            return { icon: '✦', tone: 'ca', text: `completed the combat achievement ${o.task}`, detail: null }
        case 'death':
            return {
                icon: '✕',
                tone: 'death',
                text: o.killer ? `was killed by ${o.killer}` : 'died',
                detail: o.pvp ? 'PvP' : null,
            }
    }
}

/** What a completed task paid, as the feed says it: "+2 bullets", "plundered", "bullet lost" (to the cap) or "+1 bullet, 1 plundered". */
export function rewardText(c: Pick<CompletedTask, 'bullets' | 'plundered' | 'lost'>): string {
    const kept = c.bullets === 0 ? '' : `+${c.bullets} ${c.bullets === 1 ? 'bullet' : 'bullets'}`
    const lost = c.lost ?? 0
    if (!kept && !lost) return 'plundered'
    if (!kept && !c.plundered) return lost === 1 ? 'bullet lost' : `${lost} bullets lost`
    return [kept, c.plundered ? `${c.plundered} plundered` : '', lost ? `${lost} lost` : ''].filter(Boolean).join(', ')
}

/**
 * The same event in as few words as fit one feed line: what happened, and
 * (for a drop) where, which the feed shows dimmer instead of joining them with
 * punctuation. The icon already says what kind of event it is; the full
 * sentence from describe() stays for the tooltip and the unfolded row.
 */
export function compactLine(o: Observation): { what: string; where: string | null } {
    switch (o.kind) {
        case 'loot':
            return { what: itemsText(o.items), where: o.source }
        case 'clue':
            return { what: `${o.tier} casket`, where: null }
        case 'kill_count':
            // An agility lap comes as a kill count with the course as the boss.
            return { what: o.lap ? `${o.boss} lap` : `${o.boss} kill`, where: null }
        case 'slayer':
            return { what: `${o.task} slayer task`, where: null }
        case 'pet':
            return { what: `pet: ${o.name}!`, where: null }
        case 'combat_achievement':
            return { what: `CA: ${o.task}`, where: null }
        case 'death':
            return { what: o.killer ? `killed by ${o.killer}` : 'died', where: null }
    }
}

export function feedEntries(activity: ActivityItem[], completions: TeamCompletion[]): FeedEntry[] {
    const entries: FeedEntry[] = [
        ...activity.map((item) => ({
            type: 'activity' as const,
            key: `act:${item.id}`,
            at: item.at,
            team: item.team,
            item,
            line: describe(item.observation),
        })),
        ...completions.map((c) => ({
            type: 'task' as const,
            key: `task:${c.team}:${c.task}`,
            at: c.at,
            team: c.team,
            name: c.name,
            by: c.by,
            reward: rewardText(c),
        })),
    ]
    // Newest first. Parsed, not compared as strings: the API drops trailing zero fractions of a second.
    return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

/**
 * A feed list (newest first, by id) with one pushed item added: in its place by id, once only,
 * keeping at most `limit` items.
 */
export function withFeedItem(items: ActivityItem[], item: ActivityItem, limit: number): ActivityItem[] {
    if (items.some((i) => i.id === item.id)) return items
    const at = items.findIndex((i) => i.id < item.id)
    const next = at < 0 ? [...items, item] : [...items.slice(0, at), item, ...items.slice(at)]
    return next.slice(0, limit)
}
