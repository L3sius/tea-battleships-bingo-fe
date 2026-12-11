import { describe, expect, it } from 'vitest'
import { CAST_LINES, castLine, CLOUD_WIDTH, planStorm, SINK_LINES, sinkLine, TEMPOROSS_WIDTH } from '../tempoross'

const viewport = { width: 1400, height: 900 }
const cell = { x: 500, y: 480, size: 55 }

describe('planStorm', () => {
    it('surfaces Tempoross on the roomier side, clear of the cell', () => {
        const plan = planStorm(cell, viewport)
        expect(plan.dir).toBe(1)
        const half = (TEMPOROSS_WIDTH * plan.scale) / 2
        expect(plan.boss.x - half).toBeGreaterThan(cell.x + cell.size / 2)
        expect(plan.boss.y).toBe(cell.y)

        const mirrored = planStorm({ ...cell, x: viewport.width - cell.x }, viewport)
        expect(mirrored.dir).toBe(-1)
        expect(mirrored.boss.x).toBeCloseTo(viewport.width - plan.boss.x)
    })

    it('draws Tempoross about three and a half cells across and its cloud two, over the cell', () => {
        const plan = planStorm(cell, viewport)
        expect(TEMPOROSS_WIDTH * plan.scale).toBeCloseTo(cell.size * 3.4)
        expect(CLOUD_WIDTH * plan.cloudScale * plan.scale).toBeCloseTo(cell.size * 2)
        expect(plan.cell).toEqual({ x: cell.x, y: cell.y })
    })

    it('keeps Tempoross on screen beside a cell at the edge', () => {
        const phone = { width: 390, height: 800 }
        const plan = planStorm({ x: 30, y: 300, size: 40 }, phone)
        const half = (TEMPOROSS_WIDTH * plan.scale) / 2
        expect(plan.boss.x - half).toBeGreaterThanOrEqual(0)
        expect(plan.boss.x + half).toBeLessThanOrEqual(phone.width)
    })

    it('keeps Tempoross a sensible size on tiny and huge cells', () => {
        expect(TEMPOROSS_WIDTH * planStorm({ ...cell, size: 20 }, viewport).scale).toBeCloseTo(130)
        expect(TEMPOROSS_WIDTH * planStorm({ ...cell, size: 200 }, viewport).scale).toBeCloseTo(380)
    })
})

describe("Tempoross's lines", () => {
    it('are the same for the same shot and come from the pools', () => {
        for (const seed of [1, 7, 42, 1234]) {
            expect(castLine(seed)).toBe(castLine(seed))
            expect(CAST_LINES).toContain(castLine(seed))
            expect(SINK_LINES).toContain(sinkLine(seed))
        }
    })

    it('vary between shots', () => {
        const seen = new Set(Array.from({ length: 40 }, (_, i) => castLine(i)))
        expect(seen.size).toBeGreaterThan(1)
    })
})
