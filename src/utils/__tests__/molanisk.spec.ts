import { describe, expect, it } from 'vitest'
import {
    BELL_LINES,
    bellLine,
    CARRIED_LINES,
    carriedLine,
    COLLATERAL_LINES,
    collateralLine,
    hitsplats,
    MAX_WALK_TICKS,
    planMolanisk,
    SWARM,
} from '../molanisk'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const cell = { x: 500, y: 480, size: 55 }

describe('planMolanisk', () => {
    it('stands Parala on the roomier side, facing the cell, and sets him down in its middle', () => {
        const plan = planMolanisk(cell, viewport, MODEL_HEIGHT, 7)
        // More room to the right: he stands right of the cell, facing left.
        expect(plan.dir).toBe(-1)
        expect(plan.parala.x).toBeGreaterThan(cell.x + cell.size)
        expect(plan.parala.drop).toEqual({ x: cell.x, y: cell.y })

        const mirrored = planMolanisk({ ...cell, x: viewport.width - cell.x }, viewport, MODEL_HEIGHT, 7)
        expect(mirrored.dir).toBe(1)
        expect(mirrored.parala.x).toBeCloseTo(viewport.width - plan.parala.x)
    })

    it('walks him in from his own side, at most MAX_WALK_TICKS', () => {
        const plan = planMolanisk(cell, viewport, MODEL_HEIGHT, 7)
        expect(plan.parala.walkIn.fromX).toBeGreaterThan(plan.parala.x)
        expect(plan.parala.walkIn.ticks).toBeLessThanOrEqual(MAX_WALK_TICKS)
    })

    it('brings the swarm in from both sides of the screen and rings the cell with it', () => {
        const plan = planMolanisk(cell, viewport, MODEL_HEIGHT, 7)
        expect(plan.swarm).toHaveLength(SWARM)
        expect(plan.swarm.some((m) => m.from.x < 0)).toBe(true)
        expect(plan.swarm.some((m) => m.from.x > viewport.width)).toBe(true)
        for (const m of plan.swarm) {
            expect(Math.hypot(m.at.x - cell.x, (m.at.y - cell.y) / 0.6)).toBeCloseTo(cell.size * 0.75)
            expect(Math.sign(m.leave.x - viewport.width / 2)).toBe(Math.sign(m.from.x - viewport.width / 2))
        }
    })

    it('is the same for the same shot', () => {
        expect(planMolanisk(cell, viewport, MODEL_HEIGHT, 42)).toEqual(planMolanisk(cell, viewport, MODEL_HEIGHT, 42))
    })
})

describe('hitsplats', () => {
    it('deals the same small hits for the same shot', () => {
        const hits = hitsplats(42, 3)
        expect(hits).toEqual(hitsplats(42, 3))
        for (const d of hits) {
            expect(d).toBeGreaterThanOrEqual(1)
            expect(d).toBeLessThanOrEqual(6)
        }
    })
})

describe("Parala's lines", () => {
    it('are the same for the same shot and come from the pools', () => {
        for (const seed of [1, 7, 42, 1234]) {
            expect(bellLine(seed)).toBe(bellLine(seed))
            expect(BELL_LINES).toContain(bellLine(seed))
            expect(CARRIED_LINES).toContain(carriedLine(seed))
            expect(COLLATERAL_LINES).toContain(collateralLine(seed))
        }
    })
})
