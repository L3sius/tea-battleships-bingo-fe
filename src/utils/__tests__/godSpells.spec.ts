import { describe, expect, it } from 'vitest'
import { CAST_LINES, castLine, exchange, EXCHANGES, GODS, planGodSpells } from '../godSpells'

const PITCH = (22 * Math.PI) / 180
const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 196
const cell = { x: 700, y: 480, size: 55 }

describe('planGodSpells', () => {
    it('puts Saradomin on the left, Guthix behind and Zamorak on the right', () => {
        const [saradomin, guthix, zamorak] = planGodSpells(cell, viewport, MODEL_HEIGHT, PITCH).wizards
        expect(saradomin!.god).toBe('saradomin')
        expect(saradomin!.x).toBeLessThan(cell.x)
        expect(guthix!.feetY).toBeLessThan(cell.y)
        expect(zamorak!.x).toBeGreaterThan(cell.x)
    })

    it('turns every wizard towards the cell', () => {
        for (const w of planGodSpells(cell, viewport, MODEL_HEIGHT, PITCH).wizards) {
            const toCell = { east: cell.x - w.x, south: (cell.y - w.feetY) / Math.sin(PITCH) }
            const facing = { east: Math.sin(w.heading), south: Math.cos(w.heading) }
            expect(toCell.east * facing.east + toCell.south * facing.south).toBeGreaterThan(0)
        }
    })

    it('keeps the wizards on screen beside a cell at the edge', () => {
        const plan = planGodSpells({ x: 15, y: 120, size: 40 }, { width: 390, height: 800 }, MODEL_HEIGHT, PITCH)
        for (const w of plan.wizards) {
            expect(w.x).toBeGreaterThan(0)
            expect(w.x).toBeLessThan(390)
            expect(w.feetY).toBeLessThanOrEqual(800)
        }
    })
})

describe('the wizards lines', () => {
    it('are the same for every viewer of a shot', () => {
        for (const god of GODS) expect(castLine(god, 99)).toBe(castLine(god, 99))
        expect(exchange('miss', 99)).toBe(exchange('miss', 99))
    })

    it("give each god their own call", () => {
        for (let seed = 0; seed < 30; seed++)
            for (const god of GODS) expect(CAST_LINES[god]).toContain(castLine(god, seed))
    })

    it('fit the result, with each god speaking once', () => {
        for (const result of ['hit', 'miss', 'sunk'] as const) {
            for (let seed = 0; seed < 30; seed++) expect(EXCHANGES[result]).toContain(exchange(result, seed))
            for (const lines of EXCHANGES[result]) {
                expect(lines.map(([god]) => god).sort()).toEqual([...GODS].sort())
            }
        }
    })
})
