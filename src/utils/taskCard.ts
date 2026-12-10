// The task hover card's body: every item with its picture, name, how many
// dropped and who got them, so nothing hides behind a hover. A long list is
// cut into sections the way players think of it:
// - a set with owners ("Ahrim's hood", "Ahrim's staff"): one section per owner
// - numbered pieces ("Odium shard 1"…"3"): one section per kind
// - a compound or either-or task: one section per part
// - anything else: one plain list, what's dropped first
import type { TaskCredit, TaskPart, TaskView } from '@/api/types'
import { isAlternatives } from '@/utils/taskProgress'

/** One member's share on a row: a pill with the name and, when it says something, how much. */
export interface Credit {
    name: string
    /** "×2" for items, "90" for amounts; null when the name says it all. */
    count: string | null
}

export interface CardRow {
    /** What the row says: the name, without its section's owner or kind. */
    label: string
    /** The full in-game name, for the picture and the tooltip. */
    name: string
    /** The part this row stands for, when it's a part of its own (pictures and glyphs go by it). */
    part: TaskPart | null
    got: boolean
    /** How many dropped ("×2"), or a part's own progress ("3/5", "✓"); null when there's nothing to say. */
    tally: string | null    /** Who got it, most first. Empty until it drops. */
    who: Credit[]
}

export interface CardSection {
    /** "Ahrim's", "Odium", a part's name; null for an untitled list. */
    title: string | null
    /** A part's own progress beside its title ("2/3", "✓"). */
    tally: string | null
    /** A part that is in: all its items, or its count reached. */
    done: boolean
    /** An either-or task: an "or" goes before every section but the first. */
    or: boolean
    rows: CardRow[]
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** How much each member added towards one name. */
function creditsFor(crew: TaskCredit[], name: string): [string, number][] {
    const out: [string, number][] = []
    for (const c of crew) {
        let n = 0
        for (const [k, v] of Object.entries(c.counts)) if (same(k, name)) n += v
        if (n > 0) out.push([c.name, n])
    }
    return out.sort((a, b) => b[1] - a[1])
}

/** Who got an item: a member's own count only once several share it. */
function whoGot(credits: [string, number][]): Credit[] {
    if (credits.length === 1) return [{ name: credits[0]![0], count: null }]
    return credits.map(([name, n]) => ({ name, count: n > 1 ? `×${n}` : null }))
}

/** Who added to a part counted in amounts (5,200 dust, 90 kills); for a part that needs only one, just who. */
function whoAdded(credits: [string, number][], need: number | null): Credit[] {
    return credits.map(([name, n]) => ({ name, count: need === 1 ? null : n.toLocaleString() }))
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The plain item behind a variant: "Black mask (10)" is a "Black mask". */
const base = (name: string) => name.replace(/\s*\([^)]*\)$/, '')

function partTally(p: TaskPart, alternatives: boolean): string | null {
    if (p.need === null) return p.count > 0 ? `×${p.count}` : null
    const done = p.count >= p.need
    if (alternatives) return done ? '✓' : `${Math.min(p.count, p.need).toLocaleString()}/${p.need.toLocaleString()}`
    if (p.need > 1) return `${Math.min(p.count, p.need).toLocaleString()}/${p.need.toLocaleString()}`
    return done ? '✓' : null
}

/** A row per item of a simple list, variants folded into the plain item unless `fold` is off. */
function listRows(task: TaskView, fold = true): CardRow[] {
    const names = task.parts.map((p) => p.name)
    const rows: CardRow[] = []
    const byName = new Map<string, { row: CardRow; credits: Map<string, number>; count: number; part: TaskPart }>()
    for (const p of task.parts) {
        const plain = base(p.name)
        const folded = fold && plain !== p.name && names.some((n) => same(n, plain))
        const shown = folded ? plain : p.name
        let entry = byName.get(shown.toLowerCase())
        if (!entry) {
            const row: CardRow = { label: shown, name: shown, part: p, got: false, tally: null, who: [] }
            entry = { row, credits: new Map(), count: 0, part: p }
            byName.set(shown.toLowerCase(), entry)
            rows.push(row)
        }
        entry.count += p.count
        for (const [who, n] of creditsFor(task.crew, p.name)) entry.credits.set(who, (entry.credits.get(who) ?? 0) + n)
    }
    for (const { row, credits, count, part } of byName.values()) {
        const got = part.need !== null ? count >= part.need : count > 0
        row.got = got || count > 0
        row.tally = part.need === null ? (count > 0 ? `×${count}` : null) : partTally({ ...part, count }, false)
        row.who = credits.size ? whoGot([...credits].sort((a, b) => b[1] - a[1])) : []
    }
    return rows
}

/** "Ahrim's hood" → ["Ahrim's", "Hood"]. */
function owner(name: string): [string, string] | null {
    const m = /^(\S+'s?)\s+(.+)$/.exec(name)
    return m ? [m[1]!, capital(m[2]!)] : null
}

/** "Odium shard 1" → ["Odium", "Shard 1"]. */
function numbered(name: string): [string, string] | null {
    const m = /^(.+)\s+(\S+)\s+(\d+)$/.exec(name)
    return m ? [m[1]!, `${capital(m[2]!)} ${m[3]}`] : null
}

// The game leaves one colour of a set unmarked: "Mystic hat" is the blue one.
const UNMARKED_SET: Record<string, string> = { mystic: 'Blue' }

/**
 * Coloured sets of one kind ("Mystic hat", "Mystic hat (light)", "Mystic hat
 * (dark)"): "Mystic hat (light)" → ["Light mystic", "Hat"]. Null unless every
 * name starts with the same word and some carry a variant.
 */
function variants(names: string[]): ((name: string) => [string, string] | null) | null {
    const words = names.map((n) => n.split(/\s+/)[0]!.toLowerCase())
    if (words.some((w) => w !== words[0]) || names.every((n) => base(n) === n)) return null
    const word = words[0]!
    return (name) => {
        const piece = base(name).split(/\s+/).slice(1).join(' ')
        if (!piece) return null
        const colour = /\(([^)]*)\)$/.exec(name)?.[1]
        return [`${colour ? capital(colour) : (UNMARKED_SET[word] ?? 'Plain')} ${word}`, capital(piece)]
    }
}

/**
 * Sections by a split of each name into a title and a label, when the list
 * really is a set: at least two titles, each with two or more items. Items
 * that don't split go last, untitled.
 */
function grouped(rows: CardRow[], split: (name: string) => [string, string] | null): CardSection[] | null {
    const bySection = new Map<string, CardRow[]>()
    const rest: CardRow[] = []
    for (const row of rows) {
        const s = split(row.name)
        if (!s) {
            rest.push(row)
            continue
        }
        bySection.set(s[0], [...(bySection.get(s[0]) ?? []), { ...row, label: s[1] }])
    }
    const sections = [...bySection]
    if (sections.length < 2 || sections.some(([, r]) => r.length < 2) || rest.length > rows.length / 2) return null
    const out: CardSection[] = sections.map(([title, r]) => ({ title, tally: null, done: false, or: false, rows: r }))
    if (rest.length) out.push({ title: null, tally: null, done: false, or: false, rows: rest })
    return out
}

/**
 * The words every name ends in ("Earth warrior champion scroll", "Ghoul
 * champion scroll"…: "champion scroll"), when there are three or more names
 * and each has something left before it.
 */
function sharedEnding(names: string[]): string | null {
    if (names.length < 3) return null
    const words = names.map((n) => n.toLowerCase().split(/\s+/))
    const first = words[0]!
    let k = 0
    while (words.every((w) => w.length > k + 1 && w[w.length - 1 - k] === first[first.length - 1 - k])) k++
    return k ? first.slice(-k).join(' ') : null
}

/**
 * One section per part of a compound or either-or task, its items credited one
 * by one. A part with nothing to list (kills, 7,500 dust, a single item) is a
 * row of its own instead, saying who added how much; runs of those share one
 * untitled section.
 */
function partSections(task: TaskView): CardSection[] {
    const alternatives = isAlternatives(task)
    const out: CardSection[] = []
    task.parts.forEach((p, i) => {
        const tally = partTally(p, alternatives)
        const done = p.need !== null && p.count >= p.need
        const or = alternatives && i > 0
        const items = (p.items ?? []).filter((n, _, all) => base(n) === n || !all.includes(base(n)))
        if (items.length > 1) {
            const rows = items.map((n): CardRow => {
                const credits = creditsFor(task.crew, n)
                for (const v of p.items ?? []) if (v !== n && base(v) === n) credits.push(...creditsFor(task.crew, v))
                const count = credits.reduce((sum, [, c]) => sum + c, 0)
                return { label: n, name: n, part: null, got: count > 0, tally: count > 0 ? `×${count}` : null,
                    who: count > 0 ? whoGot(credits) : [] }
            })
            out.push({ title: p.name, tally, done, or, rows })
            return
        }
        const row: CardRow = { label: p.name, name: p.name, part: p, got: done || (p.need === null && p.count > 0), tally,
            who: whoAdded(creditsFor(task.crew, items[0] ?? p.name), p.need) }
        const last = out[out.length - 1]
        if (last && last.title === null && !or) last.rows.push(row)
        else out.push({ title: null, tally: null, done: false, or, rows: [row] })
    })
    return out
}

/** The card's body, top to bottom. */
export function cardSections(task: TaskView): CardSection[] {
    if (!task.parts.length) return []
    if (task.parts.some((p) => p.kind === 'part' || p.kind === 'option')) return partSections(task)
    const colours = variants(task.parts.map((p) => p.name))
    const coloured = colours && grouped(listRows(task, false), colours)
    if (coloured) return coloured
    const rows = listRows(task)
    const sets = grouped(rows, owner) ?? grouped(rows, numbered)
    if (sets) return sets
    // A plain list: what's dropped first, so the story is at the top. A shared
    // ending ("… champion scroll") goes up into the title, so the names fit.
    const ordered = [...rows.filter((r) => r.got), ...rows.filter((r) => !r.got)]
    const ending = sharedEnding(rows.map((r) => r.name))
    if (!ending) return [{ title: null, tally: null, done: false, or: false, rows: ordered }]
    const cut = (r: CardRow) => ({ ...r, label: r.name.slice(0, r.name.length - ending.length).trim() })
    const title = capital(ending) + (ending.endsWith('s') ? '' : 's')
    return [{ title, tally: null, done: false, or: false, rows: ordered.map(cut) }]
}

/** The crew line under the card: everyone who helped, with their share when the units match. */
export function crewLine(task: TaskView): { name: string; total: number | null }[] {
    const mixed = task.parts.some((p) => p.kind === 'part')
    return task.crew.map((c) => ({ name: c.name, total: mixed ? null : c.total }))
}
