// The admin page's pure logic: the journal read as plain sentences, Dink
// health per member, and the task search.

import type { AdminMember, JournalEntry, ShopItemKey, ShopReset, TaskView } from '@/api/types'
import { ITEM_INFO } from '@/utils/portSarim'
import { possessive } from '@/utils/possessive'
import { isAlternatives } from '@/utils/taskProgress'

/** What a journal entry was, for the history's filters. */
export type JournalKind = 'roster' | 'fleet' | 'game' | 'fix' | 'dink' | 'shot' | 'shop' | 'other'

export interface JournalLine {
    seq: number
    at: string
    kind: JournalKind
    /** The team it concerns, or null (a game-wide entry, or Dink for an account nobody registered). */
    team: number | null
    text: string
}

export interface JournalNames {
    team: (id: number) => string
    task: (id: string) => string
    ship: (key: string) => string
    /** The team an RSN is registered to, or null. */
    teamOfRsn: (rsn: string) => number | null
}

export const RESET_LABELS: Record<ShopReset, string> = {
    shields: 'shields',
    decoys: 'unhit decoys',
    frozen_powder: 'frozen powder',
    snow_blind: 'snow blindness',
    plunder: 'waiting plunder',
    double_down: 'double down',
    whiteout: 'whiteouts',
    sabotage: 'sabotage',
    lifeboat: 'waiting lifeboat',
}

function itemName(key: string): string {
    return ITEM_INFO[key as ShopItemKey]?.name ?? key
}

interface Drop {
    name: string
    quantity: number
}

function drops(items: unknown): string {
    const list = Array.isArray(items) ? (items as Drop[]) : []
    if (!list.length) return 'nothing'
    return list.map((d) => (d.quantity > 1 ? `${d.name} ×${d.quantity}` : d.name)).join(', ')
}

/** What Dink saw, as the second half of "Foo: …". */
function observed(o: Record<string, unknown>): string {
    switch (o.kind) {
        case 'loot':
            return `${drops(o.items)} from ${o.source}`
        case 'clue':
            return `${o.tier} clue: ${drops(o.items)}`
        case 'kill_count':
            return o.lap ? `ran a lap of ${o.boss}` : `killed ${o.boss}`
        case 'slayer':
            return `finished a slayer task (${o.task})`
        case 'pet':
            return `got the pet ${o.name}`
        case 'combat_achievement':
            return `completed the combat achievement ${o.task}`
        case 'death':
            return o.killer ? `died to ${o.killer}` : 'died'
        default:
            return String(o.kind ?? 'something')
    }
}

/**
 * One journal entry as a sentence. Ship and decoy cells are secret during play,
 * so they only appear when `reveal` is on: an admin who also plays can keep
 * the history spoiler-free.
 */
export function journalLine(entry: JournalEntry, names: JournalNames, reveal: boolean): JournalLine {
    const base = { seq: entry.seq, at: entry.at }
    let c: Record<string, unknown>
    try {
        c = JSON.parse(entry.command) as Record<string, unknown>
    } catch {
        return { ...base, kind: 'other', team: null, text: entry.command }
    }
    const team = typeof c.team === 'number' ? c.team : null
    const t = team === null ? '' : names.team(team)
    const line = (kind: JournalKind, text: string, who: number | null = team): JournalLine => ({ ...base, kind, team: who, text })

    switch (c.type) {
        case 'create_team':
            return line('roster', `Created the team ${c.name}`)
        case 'rename_team':
            return line('roster', `Renamed a team to ${c.name}`)
        case 'set_team_code':
            return line('roster', `New team code for ${t}`)
        case 'add_member':
            return line('roster', `${c.name} joined ${t}`)
        case 'remove_member':
            return line('roster', `${c.name} left ${t}`)
        case 'rename_member':
            return line('roster', `Renamed ${c.member} to ${c.name} (${t})`)
        case 'add_account':
            return line('roster', c.rsn === c.member ? `Registered the account ${c.rsn} (${t})` : `Registered ${c.rsn} as ${c.member}'s account (${t})`)
        case 'remove_account':
            return line('roster', `Unregistered ${c.rsn} (${t})`)
        case 'place_ship': {
            const where = reveal ? ` at ${c.at}, turned ${c.rotation ?? 0}°` : ''
            return line('fleet', `${t} placed the ${names.ship(String(c.ship))}${where}`)
        }
        case 'remove_ship':
            return line('fleet', `${t} took the ${names.ship(String(c.ship))} off the board`)
        case 'start_game':
            return line('game', 'Game started')
        case 'end_game':
            return line('game', 'Game ended by an admin')
        case 'tick':
            return line('game', 'Time ran out: game over')
        case 'set_bullet_cap':
            return line('game', c.cap ? `Bullet cap set to ${c.cap}` : 'Bullet cap lifted')
        case 'complete_task': {
            const credit = c.member ? `, credited to ${c.member}` : ', no credit'
            return line('fix', `Completed ${names.task(String(c.task))} for ${t}${credit}`)
        }
        case 'add_progress': {
            const credit = c.member ? `, credited to ${c.member}` : ', no credit'
            const amount = Number(c.amount)
            // An open-ended task has no item to name, only how much.
            const what = c.key ? `${c.key}${amount > 1 ? ` ×${amount}` : ''}` : String(amount)
            return line('fix', `Added ${what} to ${names.task(String(c.task))} for ${t}${credit}`)
        }
        case 'adjust_gold': {
            const amount = Number(c.amount)
            return line('fix', amount >= 0 ? `Gave ${t} ${amount} gold` : `Took ${-amount} gold from ${t}`)
        }
        case 'reset_shop':
            return line('fix', `Cleared ${possessive(t)} ${RESET_LABELS[c.what as ShopReset] ?? c.what}`)
        case 'buy': {
            // A decoy's cell is the one target that's never public.
            const secret = c.item === 'decoy' && !reveal
            const at = c.target && !secret ? ` at ${c.target}` : ''
            const on = c.category ? ` on ${c.category}` : ''
            const name = itemName(String(c.item))
            return c.free
                ? line('fix', `Gave ${t} a free ${name}${at}${on}`)
                : line('shop', `${t} bought ${name}${at}${on}`)
        }
        case 'fire':
            return line('shot', `${t} fired at ${c.coord}`)
        case 'observe': {
            const rsn = String(c.rsn)
            const o = (c.observation ?? {}) as Record<string, unknown>
            return line('dink', `${rsn}: ${observed(o)}`, names.teamOfRsn(rsn))
        }
        default:
            return line('other', String(c.type ?? entry.command))
    }
}

/** How a member's Dink looks: never posted, gone quiet, or fine. */
export type DinkHealth = 'never' | 'quiet' | 'ok'

/** Hours without a post before a member counts as quiet. */
export const QUIET_HOURS = 24

export function dinkHealth(m: AdminMember, now: number): DinkHealth {
    if (!m.lastDinkPost) return 'never'
    const at = Date.parse(m.lastDinkPost)
    return Number.isNaN(at) || now - at > QUIET_HOURS * 3_600_000 ? 'quiet' : 'ok'
}

const HEALTH_ORDER: Record<DinkHealth, number> = { never: 0, quiet: 1, ok: 2 }

/** Members whose Dink needs a look first, then the rest, each by name. */
export function byDinkHealth(members: AdminMember[], now: number): AdminMember[] {
    return [...members].sort(
        (a, b) => HEALTH_ORDER[dinkHealth(a, now)] - HEALTH_ORDER[dinkHealth(b, now)] || a.name.localeCompare(b.name),
    )
}

/** "2 never posted · 1 quiet for 24h+", or null when everyone is posting. */
export function healthSummary(members: AdminMember[], now: number): string | null {
    const never = members.filter((m) => dinkHealth(m, now) === 'never').length
    const quiet = members.filter((m) => dinkHealth(m, now) === 'quiet').length
    const parts = [never ? `${never} never posted` : '', quiet ? `${quiet} quiet for ${QUIET_HOURS}h+` : ''].filter(Boolean)
    return parts.length ? parts.join(' · ') : null
}

/** Every word of the query appears in the task's name or category, any case. */
export function matchesTask(task: { name: string; category: string | null }, query: string): boolean {
    const hay = `${task.name} ${task.category ?? ''}`.toLowerCase()
    return query
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .every((word) => hay.includes(word))
}

const TIME_FORMAT = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** "Dec 4, 10:32" in the viewer's own time zone. */
export function formatTime(ts: string): string {
    const d = new Date(ts)
    return Number.isNaN(d.getTime()) ? ts : TIME_FORMAT.format(d)
}

/** A key an admin can add a missed drop under, and how much more it still takes. */
export interface ProgressKey {
    name: string
    room: number
}

/**
 * Where a missed drop can go: every item, boss or part that still takes more.
 * Empty for an open-ended task (any drop worth X), which takes an amount alone.
 */
export function progressKeys(task: TaskView): ProgressKey[] {
    const left = task.target - task.done
    return task.parts
        .map((p) => ({ name: p.name, room: p.need === null ? left : p.need - p.count }))
        .filter((k) => k.room > 0)
}

/**
 * Whether adding progress by hand says more than completing it: only when the
 * task, or some part of it, needs more than one more.
 */
export function canAddProgress(task: TaskView): boolean {
    if (task.completed) return false
    const keys = progressKeys(task)
    if (task.parts.length) return keys.length > 0 && (task.target > 1 || keys.some((k) => k.room > 1))
    return task.target - task.done > 1
}

/** What adding `amount` under `key` would show, and whether it finishes the task. */
export function progressPreview(task: TaskView, key: string | null, amount: number): { text: string; completes: boolean } {
    const part = key === null ? undefined : task.parts.find((p) => p.name === key)
    const n = Math.max(0, Math.floor(amount))
    // Any one option finishes an either-or task, so its own count is what moves.
    if (isAlternatives(task) && part && part.need !== null) {
        const after = Math.min(part.count + n, part.need)
        return { text: `${part.name} ${after}/${part.need}`, completes: after >= part.need }
    }
    const done = part && part.need !== null
        ? task.done + Math.min(n, Math.max(0, part.need - part.count))
        : Math.min(task.done + n, task.target)
    return { text: `${done.toLocaleString()}/${task.target.toLocaleString()}`, completes: done >= task.target }
}
