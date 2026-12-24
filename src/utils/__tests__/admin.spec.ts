import { describe, expect, it } from 'vitest'
import type { AdminMember, JournalEntry, TaskPart, TaskView } from '@/api/types'
import {
    byDinkHealth,
    canAddProgress,
    dinkHealth,
    healthSummary,
    journalLine,
    matchesTask,
    progressKeys,
    progressPreview,
    type JournalNames,
} from '@/utils/admin'

const names: JournalNames = {
    team: (id) => (id === 1 ? 'Red' : 'Blue'),
    task: (id) => (id === 'zulrah' ? 'Zulrah uniques' : id),
    ship: (key) => (key === 'destroyer' ? 'Destroyer' : key),
    teamOfRsn: (rsn) => (rsn === 'Foo' ? 1 : null),
}

const entry = (command: object): JournalEntry => ({ seq: 7, at: '2026-12-04T10:00:00Z', command: JSON.stringify(command) })

describe('journalLine', () => {
    it('names the team and task of a hand completion', () => {
        const line = journalLine(entry({ type: 'complete_task', team: 1, task: 'zulrah', member: 'Foo' }), names, false)
        expect(line).toMatchObject({ kind: 'fix', team: 1, text: 'Completed Zulrah uniques for Red, credited to Foo' })
    })

    it('says when a hand completion credited nobody', () => {
        const line = journalLine(entry({ type: 'complete_task', team: 2, task: 'zulrah', member: null }), names, false)
        expect(line.text).toBe('Completed Zulrah uniques for Blue, no credit')
    })

    it('says what a hand-added drop added, and to what', () => {
        const two = entry({ type: 'add_progress', team: 1, task: 'zulrah', key: 'Tanzanite fang', amount: 2, member: 'Foo' })
        expect(journalLine(two, names, false)).toMatchObject({
            kind: 'fix',
            text: 'Added Tanzanite fang ×2 to Zulrah uniques for Red, credited to Foo',
        })
        const open = entry({ type: 'add_progress', team: 2, task: 'zulrah', amount: 5, member: null })
        expect(journalLine(open, names, false).text).toBe('Added 5 to Zulrah uniques for Blue, no credit')
    })

    it('says who a member was before a rename', () => {
        const line = journalLine(entry({ type: 'rename_member', team: 1, member: 'l3sius', name: 'L3sius' }), names, false)
        expect(line).toMatchObject({ kind: 'roster', team: 1, text: 'Renamed l3sius to L3sius (Red)' })
    })

    it('hides where a ship went unless revealed', () => {
        const cmd = entry({ type: 'place_ship', team: 1, ship: 'destroyer', at: 'C4', rotation: 90 })
        expect(journalLine(cmd, names, false).text).toBe('Red placed the Destroyer')
        expect(journalLine(cmd, names, true).text).toBe('Red placed the Destroyer at C4, turned 90°')
    })

    it("hides a decoy's cell unless revealed, but not a shield's", () => {
        const decoy = entry({ type: 'buy', team: 1, item: 'decoy', target: 'B2', free: false })
        expect(journalLine(decoy, names, false).text).toBe('Red bought Decoy Buoy')
        expect(journalLine(decoy, names, true).text).toBe('Red bought Decoy Buoy at B2')
        const shield = entry({ type: 'buy', team: 1, item: 'shield', target: 'B2', free: false })
        expect(journalLine(shield, names, false).text).toBe('Red bought Ice Shield at B2')
    })

    it('files a free item under admin fixes', () => {
        const line = journalLine(entry({ type: 'buy', team: 2, item: 'whiteout', category: 'Bosses', free: true }), names, false)
        expect(line).toMatchObject({ kind: 'fix', text: 'Gave Blue a free Whiteout on Bosses' })
    })

    it('reads gold taken as well as given', () => {
        expect(journalLine(entry({ type: 'adjust_gold', team: 1, amount: -30 }), names, false).text).toBe('Took 30 gold from Red')
        expect(journalLine(entry({ type: 'adjust_gold', team: 1, amount: 50 }), names, false).text).toBe('Gave Red 50 gold')
    })

    it("puts a Dink post on its account's team", () => {
        const loot = entry({
            type: 'observe',
            rsn: 'Foo',
            observation: { kind: 'loot', source: 'Zulrah', items: [{ name: 'Tanzanite fang', quantity: 1, priceEach: 1 }, { name: 'Zulrah scales', quantity: 500, priceEach: 1 }] },
        })
        expect(journalLine(loot, names, false)).toMatchObject({
            kind: 'dink',
            team: 1,
            text: 'Foo: Tanzanite fang, Zulrah scales ×500 from Zulrah',
        })
        const stranger = entry({ type: 'observe', rsn: 'Bar', observation: { kind: 'kill_count', boss: 'Vorkath', seconds: null, lap: false } })
        expect(journalLine(stranger, names, false)).toMatchObject({ team: null, text: 'Bar: killed Vorkath' })
    })

    it('falls back to the raw command when it is not JSON', () => {
        expect(journalLine({ seq: 1, at: '', command: 'nope' }, names, false)).toMatchObject({ kind: 'other', text: 'nope' })
    })
})

const member = (name: string, lastDinkPost: string | null): AdminMember => ({ name, accounts: [name], lastDinkPost, dinkPosts: 0 })
const NOW = Date.parse('2026-12-04T12:00:00Z')

describe('Dink health', () => {
    it('tells never, quiet and fine apart', () => {
        expect(dinkHealth(member('a', null), NOW)).toBe('never')
        expect(dinkHealth(member('a', '2026-12-03T11:00:00Z'), NOW)).toBe('quiet')
        expect(dinkHealth(member('a', '2026-12-04T11:00:00Z'), NOW)).toBe('ok')
    })

    it('puts the members that need a look first', () => {
        const sorted = byDinkHealth(
            [member('Zed', '2026-12-04T11:00:00Z'), member('Amy', '2026-12-01T11:00:00Z'), member('Bob', null), member('Al', '2026-12-04T11:30:00Z')],
            NOW,
        )
        expect(sorted.map((m) => m.name)).toEqual(['Bob', 'Amy', 'Al', 'Zed'])
    })

    it('sums up only what needs attention', () => {
        expect(healthSummary([member('a', null), member('b', null), member('c', '2026-12-01T00:00:00Z')], NOW)).toBe(
            '2 never posted · 1 quiet for 24h+',
        )
        expect(healthSummary([member('a', '2026-12-04T11:00:00Z')], NOW)).toBeNull()
    })
})

describe('matchesTask', () => {
    const task = { name: 'Zulrah uniques', category: 'Bosses' }

    it('matches every word anywhere in the name or category', () => {
        expect(matchesTask(task, 'zul boss')).toBe(true)
        expect(matchesTask(task, '  ')).toBe(true)
        expect(matchesTask(task, 'zul raids')).toBe(false)
    })
})

const part = (name: string, count: number, need: number | null, kind: TaskPart['kind'] = 'item'): TaskPart => ({
    name,
    kind,
    sources: null,
    count,
    need,
    icon: null,
    items: null,
})

const task = (target: number, done: number, parts: TaskPart[]): TaskView => ({
    id: 't',
    name: 'T',
    description: '',
    riddles: [],
    icon: null,
    category: null,
    tags: [],
    target,
    done,
    counts: {},
    parts,
    crew: [],
    completed: false,
    completedBy: null,
    completedAt: null,
    sabotaged: false,
})

describe('adding progress by hand', () => {
    it('lets any item of an any-mix task take what the task still needs', () => {
        const barrows = task(10, 1, [part("Ahrim's hood", 1, null), part("Dharok's axe", 0, null)])
        expect(progressKeys(barrows)).toEqual([
            { name: "Ahrim's hood", room: 9 },
            { name: "Dharok's axe", room: 9 },
        ])
        expect(progressPreview(barrows, "Dharok's axe", 1)).toEqual({ text: '2/10', completes: false })
        expect(progressPreview(barrows, "Dharok's axe", 9)).toEqual({ text: '10/10', completes: true })
    })

    it('skips the parts that are full and caps what a part can add', () => {
        const day = task(3, 1, [part('Kills', 1, 1, 'part'), part('Hard casket', 0, 1, 'part'), part('Slayer', 0, 1, 'part')])
        expect(progressKeys(day).map((k) => k.name)).toEqual(['Hard casket', 'Slayer'])
        expect(progressPreview(day, 'Hard casket', 5)).toEqual({ text: '2/3', completes: false })
    })

    it("goes by the option's own count on an either-or task", () => {
        const either = task(1, 0, [part('Ring', 0, 1, 'option'), part('Coffins', 0, 2, 'option')])
        expect(progressPreview(either, 'Coffins', 1)).toEqual({ text: 'Coffins 1/2', completes: false })
        expect(progressPreview(either, 'Coffins', 2)).toEqual({ text: 'Coffins 2/2', completes: true })
        expect(canAddProgress(either)).toBe(true)
        // One coffin short: adding it is the same as completing the task.
        expect(canAddProgress(task(1, 0, [part('Ring', 0, 1, 'option'), part('Coffins', 1, 2, 'option')]))).toBe(false)
    })

    it('offers nothing a completion would not already do', () => {
        expect(canAddProgress(task(1, 0, [part('Dragon pickaxe', 0, null)]))).toBe(false)
        expect(canAddProgress(task(1, 0, []))).toBe(false)
        expect(canAddProgress(task(50, 48, []))).toBe(true)
        expect(progressPreview(task(50, 48, []), null, 1)).toEqual({ text: '49/50', completes: false })
    })
})
