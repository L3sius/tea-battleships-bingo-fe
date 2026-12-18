import { describe, expect, it } from 'vitest'
import type { TaskCredit, TaskPart, TaskView } from '@/api/types'
import { cardSections, crewLine } from '@/utils/taskCard'

const part = (name: string, over: Partial<TaskPart> = {}): TaskPart => ({
    name,
    kind: 'item',
    sources: null,
    count: 0,
    need: null,
    icon: null,
    items: null,
    ...over,
})

const task = (parts: TaskPart[], crew: TaskCredit[] = [], over: Partial<TaskView> = {}): TaskView => ({
    id: 't',
    name: 'T',
    description: '',
    riddles: [],
    icon: null,
    category: null,
    tags: [],
    target: 10,
    done: 0,
    counts: {},
    parts,
    crew,
    completed: false,
    completedBy: null,
    completedAt: null,
    sabotaged: false,
    ...over,
})

const BROTHERS = ['Ahrim', 'Dharok', 'Guthan']
const PIECES = ['helm', 'body', 'legs', 'weapon']

describe('cardSections', () => {
    it('splits a set with owners into a section per owner, with who got each piece', () => {
        const parts = BROTHERS.flatMap((b) =>
            PIECES.map((p) => part(`${b}'s ${p}`, { count: b === 'Ahrim' && p === 'body' ? 2 : 0 })),
        )
        const crew = [
            { name: 'Zezima', total: 1, counts: { "Ahrim's body": 1 }, share: 0.5 },
            { name: 'Woox', total: 1, counts: { "Ahrim's body": 1 }, share: 0.5 },
        ]
        const sections = cardSections(task(parts, crew))
        expect(sections.map((s) => s.title)).toEqual(["Ahrim's", "Dharok's", "Guthan's"])
        const body = sections[0]!.rows[1]!
        expect(body).toMatchObject({ label: 'Body', name: "Ahrim's body", got: true, tally: '×2', who: [{ name: 'Zezima', count: null }, { name: 'Woox', count: null }] })
        expect(sections[1]!.rows[0]).toMatchObject({ label: 'Helm', got: false, who: [] })
    })

    it('splits numbered pieces by kind', () => {
        const parts = ['Odium', 'Malediction'].flatMap((k) => [1, 2, 3].map((n) => part(`${k} shard ${n}`)))
        const sections = cardSections(task(parts))
        expect(sections.map((s) => s.title)).toEqual(['Odium', 'Malediction'])
        expect(sections[0]!.rows.map((r) => r.label)).toEqual(['Shard 1', 'Shard 2', 'Shard 3'])
    })

    it('keeps a mixed list whole, what dropped first, and folds variants into the plain item', () => {
        const parts = [
            part('Abyssal whip', { sources: ['Abyssal demon'] }),
            part('Black mask (10)', { sources: ['Cave horror'] }),
            part('Black mask', { sources: ['Cave horror'] }),
            part("Drake's tooth", { sources: ['Drake'], count: 1 }),
            part("Drake's claw", { sources: ['Drake'] }),
        ]
        const crew = [{ name: 'Woox', total: 2, counts: { "Drake's tooth": 1, 'Black mask (10)': 1 }, share: 0.5 }]
        parts[1]!.count = 1
        const [list] = cardSections(task(parts, crew))
        expect(list!.title).toBeNull()
        expect(list!.rows.map((r) => r.label)).toEqual(['Black mask', "Drake's tooth", 'Abyssal whip', "Drake's claw"])
        expect(list!.rows[0]).toMatchObject({ got: true, tally: '×1', who: [{ name: 'Woox', count: null }] })
        expect(list!.rows[2]).toMatchObject({ got: false, who: [] })
    })

    it('moves an ending every name shares into the title', () => {
        const parts = ['Earth warrior', 'Ghoul', 'Imp'].map((k) => part(`${k} champion scroll`))
        const [list] = cardSections(task(parts))
        expect(list!.title).toBe('Champion scrolls')
        expect(list!.rows.map((r) => r.label)).toEqual(['Earth warrior', 'Ghoul', 'Imp'])
    })

    it('does not double the plural of an ending that already ends in s', () => {
        const parts = ['Bronze', 'Iron', 'Steel'].map((k) => part(`${k} boots`))
        expect(cardSections(task(parts))[0]!.title).toBe('Boots')
    })

    it('splits coloured sets of one kind into a section per colour instead of folding them', () => {
        const pieces = ['hat', 'robe top', 'boots']
        const parts = ['', ' (light)', ' (dark)'].flatMap((c) => pieces.map((p) => part(`Mystic ${p}${c}`)))
        parts[4]!.count = 1
        const sections = cardSections(task(parts))
        expect(sections.map((s) => s.title)).toEqual(['Blue mystic', 'Light mystic', 'Dark mystic'])
        expect(sections[1]!.rows.map((r) => [r.label, r.name, r.got])).toEqual([
            ['Hat', 'Mystic hat (light)', false],
            ['Robe top', 'Mystic robe top (light)', true],
            ['Boots', 'Mystic boots (light)', false],
        ])
    })

    it('gives a compound task a section per part, its items credited one by one', () => {
        const artefacts = ['Ancient emblem', 'Ancient relic']
        const parts = [
            part('Revenant weapon', { kind: 'option', need: 1, items: ["Craw's bow (u)", "Thammaron's sceptre (u)"] }),
            part('Ancient artefacts', { kind: 'option', need: 2, count: 1, items: artefacts }),
            part('Rune dragon kills', { kind: 'option', need: 400, count: 30 }),
        ]
        const crew: TaskCredit[] = [
            { name: 'Zezima', total: 21, counts: { 'Ancient relic': 1, 'Rune dragon kills': 20 }, share: 0.5 },
            { name: 'Woox', total: 10, counts: { 'Rune dragon kills': 10 }, share: 0.5 },
        ]
        const sections = cardSections(task(parts, crew, { target: 1 }))
        expect(sections.map((s) => [s.title, s.tally, s.or])).toEqual([
            ['Revenant weapon', '0/1', false],
            ['Ancient artefacts', '1/2', true],
            [null, null, true],
        ])
        expect(sections[1]!.rows[1]).toMatchObject({ name: 'Ancient relic', got: true, who: [{ name: 'Zezima', count: null }] })
        // Nothing to list: the part is a row of its own, saying who added how much.
        expect(sections[2]!.rows).toMatchObject([{ label: 'Rune dragon kills', tally: '30/400', who: [{ name: 'Zezima', count: '20' }, { name: 'Woox', count: '10' }] }])
    })

    it('puts the itemless parts of an each-of task together, a row each', () => {
        const parts = [part('Hallowfell', { kind: 'part', need: 2, items: ['Hallowfell'] }), part('Granite dust', { kind: 'part', need: 7500, count: 40 })]
        const crew: TaskCredit[] = [{ name: 'Woox', total: 40, counts: { 'Granite dust': 40 }, share: 0.5 }]
        const sections = cardSections(task(parts, crew))
        expect(sections).toHaveLength(1)
        expect(sections[0]!.rows.map((r) => [r.label, r.tally, r.who])).toEqual([
            ['Hallowfell', '0/2', []],
            // Tallies use the viewer's locale, so build the expected separator the same way.
            ['Granite dust', `40/${(7500).toLocaleString()}`, [{ name: 'Woox', count: '40' }]],
        ])
    })

    it('names who did a part that needs only one, without a count', () => {
        const parts = [part('Casket', { kind: 'part', need: 1, count: 1 }), part('Kills', { kind: 'part', need: 250 })]
        const crew: TaskCredit[] = [{ name: 'Zezima', total: 1, counts: { Casket: 1 }, share: 0.5 }]
        expect(cardSections(task(parts, crew))[0]!.rows[0]!.who).toEqual([{ name: 'Zezima', count: null }])
    })
})

describe('crewLine', () => {
    it('gives totals only when every count is in the same units', () => {
        const crew = [{ name: 'Zezima', total: 5201, counts: { 'Granite hammer': 1, 'Granite dust': 5200 }, share: 0.5 }]
        expect(crewLine(task([part('Unique', { kind: 'part' })], crew))).toEqual([{ name: 'Zezima', total: null }])
        expect(crewLine(task([part('Whip')], crew))).toEqual([{ name: 'Zezima', total: 5201 }])
    })
})
