import { describe, expect, it } from 'vitest'
import type { BoardShape, LedgerEntry, ShopItem, ShopItemKey, TaskView } from '@/api/types'
import {
    aimSpan,
    aimProblem,
    barrageCells,
    buyProblem,
    footprint,
    goldDelta,
    ledgerText,
    powerUpLines,
    sonarBox,
    whiteoutChoices,
    salvageByShot,
    whitedOutUntil,
    type AimContext,
} from '../portSarim'

const board: BoardShape = { width: 6, height: 6, rows: Array(6).fill('######') }

function item(key: ShopItemKey, over: Partial<ShopItem> = {}): ShopItem {
    return {
        key,
        target: 'none',
        bullet: key === 'barrage',
        price: 10,
        stock: 1,
        size: null,
        hours: null,
        shots: null,
        chance: null,
        ...over,
    }
}

function ctx(over: Partial<AimContext> = {}): AimContext {
    return { shape: board, firedAt: new Set(), shielded: new Set(), ownShipCells: new Set(), decoys: new Set(), ...over }
}

const names = { team: (id: number) => (id === 0 ? 'Red' : 'Blue'), ship: () => 'Dingy' }

function entry(over: Partial<LedgerEntry>): LedgerEntry {
    return {
        kind: 'bought',
        team: 0,
        at: '2027-01-01T12:00:00Z',
        item: null,
        coord: null,
        cells: null,
        count: null,
        gold: null,
        won: null,
        ship: null,
        until: null,
        seed: 0,
        ...over,
    }
}

describe('footprint', () => {
    it('centres a sonar on its target and clips it at the edge', () => {
        expect(footprint(item('sonar', { size: 3 }), 'B2', board)).toHaveLength(9)
        expect(footprint(item('sonar', { size: 3 }), 'A1', board).sort()).toEqual(['A1', 'A2', 'B1', 'B2'])
    })

    it('hangs a shield from its top-left cell', () => {
        expect(footprint(item('shield', { size: 2 }), 'C3', board).sort()).toEqual(['C3', 'C4', 'D3', 'D4'])
    })

    it('fires a barrage in a plus', () => {
        expect(footprint(item('barrage'), 'C3', board).sort()).toEqual(['B3', 'C2', 'C3', 'C4', 'D3'])
        expect(footprint(item('barrage'), 'A1', board).sort()).toEqual(['A1', 'A2', 'B1'])
    })

    it('leaves out cells off a shaped board', () => {
        const notched: BoardShape = { width: 3, height: 2, rows: ['#.#', '###'] }
        expect(footprint(item('barrage'), 'B2', notched).sort()).toEqual(['A2', 'B2', 'C2'])
    })
})

describe('aimProblem', () => {
    it('refuses a shield that would hang off the board', () => {
        expect(aimProblem(item('shield', { size: 2 }), 'F6', ctx())).toMatch(/fit/)
        expect(aimProblem(item('shield', { size: 2 }), 'E5', ctx())).toBeNull()
    })

    it('keeps a decoy off ships, fired cells and other decoys', () => {
        const d = item('decoy')
        expect(aimProblem(d, 'A1', ctx({ ownShipCells: new Set(['A1']) }))).toMatch(/ships/)
        expect(aimProblem(d, 'A1', ctx({ firedAt: new Set(['A1']) }))).toMatch(/fired/)
        expect(aimProblem(d, 'A1', ctx({ decoys: new Set(['A1']) }))).toMatch(/already a decoy/)
        expect(aimProblem(d, 'A1', ctx())).toBeNull()
    })

    it('refuses a barrage with nothing left to hit, and skips fired and shielded cells', () => {
        const b = item('barrage')
        const spent = ctx({ firedAt: new Set(['A1', 'A2']), shielded: new Set(['B1']) })
        expect(aimProblem(b, 'A1', spent)).toMatch(/Nothing left/)
        expect(barrageCells(b, 'B2', spent).sort()).toEqual(['B2', 'B3', 'C2'])
    })
})

describe('buyProblem', () => {
    const purse = { gold: 20, bullets: 1, stock: [{ item: 'sonar' as const, left: 1 }] }

    it('allows a purchase the server would accept', () => {
        expect(buyProblem(item('sonar'), purse)).toBeNull()
    })

    it('says what is missing', () => {
        expect(buyProblem(item('sonar', { price: 25 }), purse)).toBe('Need 5 more gold')
        expect(buyProblem(item('sonar'), { ...purse, stock: [{ item: 'sonar', left: 0 }] })).toBe('Already bought')
        expect(buyProblem(item('barrage'), { ...purse, stock: [{ item: 'barrage', left: 1 }], bullets: 0 })).toMatch(
            /bullet/,
        )
    })

    it('sells a plunder even when the enemy holds no bullets, since it waits for the next one', () => {
        expect(buyProblem(item('plunder'), { ...purse, stock: [{ item: 'plunder', left: 1 }] })).toBeNull()
    })
})

describe('the ledger', () => {
    it('picks the same flavour for the same seed', () => {
        const find = entry({ kind: 'salvage', coord: 'C4', gold: 6, won: false, seed: 12345 })
        expect(ledgerText(find, names)).toBe(ledgerText({ ...find }, names))
        expect(ledgerText(find, names)).toContain('6 gold')
    })

    it('names the sunk ship in a payout', () => {
        expect(ledgerText(entry({ kind: 'sink_payout', ship: 'dingy_1', gold: 30 }), names)).toMatch(/Dingy/)
    })

    it('never says where a decoy was set', () => {
        expect(ledgerText(entry({ item: 'decoy', gold: 25 }), names)).not.toMatch(/[A-J]\d/)
    })

    it('reads a sonar result and the enemy for targeted items', () => {
        expect(ledgerText(entry({ item: 'sonar', coord: 'H8', count: 1 }), names)).toBe('sounded around H8: 1 ship cell below')
        expect(ledgerText(entry({ item: 'plunder', team: 1 }), names)).toBe('lay in wait for Red’s next bullet')
    })

    it('says where a snow-blind shot was aimed and where it went', () => {
        for (let seed = 0; seed < 8; seed++) {
            const astray = ledgerText(entry({ kind: 'snow_blind', coord: 'B4', cells: ['G7'], seed }), names)
            expect(astray).toContain('B4')
            expect(astray).toContain('G7')
            // Landing where it was aimed reads as luck, not as going astray.
            expect(ledgerText(entry({ kind: 'snow_blind', coord: 'B4', cells: ['B4'], seed }), names)).toMatch(/luck|all the same/)
        }
        expect(ledgerText(entry({ item: 'snow_blind', team: 1 }), names)).toBe('blew snow in Red’s gunners’ eyes')
    })

    it('names the plundered team when the bullet is taken', () => {
        expect(ledgerText(entry({ kind: 'plundered', team: 0, seed: 3 }), names)).toMatch(/Blue/)
    })

    it('marks an admin gift and reads admin changes', () => {
        expect(ledgerText(entry({ item: 'double_down', gold: 0 }), names)).toMatch(/on the house/)
        expect(ledgerText(entry({ item: 'double_down', gold: 30 }), names)).not.toMatch(/on the house/)
        expect(ledgerText(entry({ kind: 'admin_gold', gold: -5 }), names)).toMatch(/handed 5 gold/)
        expect(ledgerText(entry({ kind: 'admin_cleared', item: 'shield' }), names)).toMatch(/Ice Shield cleared/)
        expect(goldDelta(entry({ kind: 'admin_gold', gold: 50 }))).toBe(50)
    })

    it('counts gold in and out', () => {
        expect(goldDelta(entry({ item: 'sonar', gold: 15 }))).toBe(-15)
        expect(goldDelta(entry({ kind: 'salvage', gold: 4 }))).toBe(4)
        expect(goldDelta(entry({ kind: 'misfire' }))).toBe(0)
    })
})

const task = (id: string, category: string, completed = false): TaskView => ({
    id,
    name: id,
    description: '',
    riddles: [],
    icon: null,
    category,
    tags: [],
    target: 1,
    done: 0,
    counts: {},
    parts: [],
    crew: [],
    completed,
    completedBy: null,
    completedAt: null,
    sabotaged: false,
})

describe('whiteout', () => {
    it('offers the enemy categories with open tasks that are not buried yet', () => {
        const tasks = [
            task('a', 'Raids'),
            task('b', 'Bosses'),
            task('c', 'Bosses'),
            task('d', 'Clues', true),
            task('e', 'Slayer'),
        ]
        const active = [{ category: 'Slayer', until: '2027-01-02T12:00:00Z' }]
        expect(whiteoutChoices(tasks, active)).toEqual([
            { name: 'Bosses', open: 2 },
            { name: 'Raids', open: 1 },
        ])
    })

    it('says until when a category is whited out, and only while it is', () => {
        const ws = [{ category: 'Bosses', until: '2027-01-02T12:00:00Z' }]
        const now = Date.parse('2027-01-02T00:00:00Z')
        expect(whitedOutUntil(ws, 'Bosses', now)).toBe('2027-01-02T12:00:00Z')
        expect(whitedOutUntil(ws, 'Raids', now)).toBeNull()
        expect(whitedOutUntil(ws, 'Bosses', Date.parse('2027-01-02T12:00:00Z'))).toBeNull()
        expect(whitedOutUntil(ws, null, now)).toBeNull()
    })

    it('logs the buried category', () => {
        const line = ledgerText(
            entry({ item: 'whiteout', category: 'Bosses', until: '2027-01-02T12:00:00Z', gold: 40 }),
            names,
        )
        expect(line).toMatch(/^buried Blue’s Bosses tasks in a whiteout until /)
    })
})

describe('lifeboat', () => {
    it('logs the escape without saying where to', () => {
        const line = ledgerText(entry({ kind: 'lifeboat', team: 1, ship: 'dingy_1', item: 'lifeboat' }), names)
        expect(line).toContain('Dingy')
        expect(line).not.toMatch(/[A-Z]\d/)
    })
})

describe('sonarBox', () => {
    it('spans the patch, and shrinks where it meets the edge', () => {
        expect(sonarBox([{ row: 2, col: 3 }, { row: 4, col: 5 }, { row: 3, col: 4 }])).toEqual({ row: 2, col: 3, rows: 3, cols: 3 })
        expect(sonarBox([{ row: 0, col: 0 }, { row: 1, col: 1 }])).toEqual({ row: 0, col: 0, rows: 2, cols: 2 })
        expect(sonarBox([])).toBeNull()
    })
})

describe('powerUpLines', () => {
    it('keeps purchases and their effects, newest first, and drops gold lines', () => {
        const lines = powerUpLines([
            entry({ kind: 'bought', item: 'sonar', team: 0 }),
            entry({ kind: 'salvage', team: 0, gold: 5 }),
            entry({ kind: 'misfire', team: 1 }),
            entry({ kind: 'sink_payout', team: 1, gold: 15 }),
            entry({ kind: 'admin_gold', team: 0, gold: 10 }),
            entry({ kind: 'plundered', team: 1 }),
        ])
        expect(lines.map((l) => [l.entry.kind, l.item])).toEqual([
            ['plundered', 'plunder'],
            ['misfire', 'frozen_powder'],
            ['bought', 'sonar'],
        ])
    })
})

describe('salvageByShot', () => {
    it('keys each find by the shooter and cell', () => {
        const found = salvageByShot([
            entry({ kind: 'salvage', team: 0, coord: 'B4', gold: 5, won: false }),
            entry({ kind: 'salvage', team: 1, coord: 'B4', gold: 7, won: true }),
            entry({ kind: 'sink_payout', team: 0, gold: 15 }),
        ])
        expect([...found]).toEqual([
            ['0:B4', 5],
            ['1:B4', 7],
        ])
    })
})

describe('sabotage', () => {
    it('logs how many enemy tasks it doubled', () => {
        expect(ledgerText(entry({ item: 'sabotage', count: 10, gold: 50 }), names)).toBe(
            'sabotaged 10 of Blue’s tasks: they need twice as much now',
        )
    })
})

describe('aimSpan', () => {
    it('names a full patch by its corners', () => {
        expect(aimSpan(['D5', 'E5', 'F5', 'D6', 'E6', 'F6', 'D7', 'E7', 'F7'])).toBe('3×3 patch D5–F7')
        expect(aimSpan(['A1', 'B1', 'A2', 'B2'])).toBe('2×2 patch A1–B2')
    })

    it('says a patch cut short by the board edge as it is', () => {
        expect(aimSpan(['A1', 'B1', 'A2', 'B2', 'A3', 'B3'])).toBe('2×3 patch A1–B3')
    })

    it('counts a scattered aim instead', () => {
        expect(aimSpan(['E5', 'E7', 'G6'])).toBe('3 cells')
    })

    it('says nothing extra for one cell', () => {
        expect(aimSpan(['E6'])).toBeNull()
    })
})
