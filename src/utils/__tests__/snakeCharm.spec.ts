import { describe, expect, it } from 'vitest'
import { CHARM_LINES, charmLine, CLEAR_ARC, MAX_RUN_TICKS, planCharm } from '../snakeCharm'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const cell = { x: 500, y: 420, size: 55 }

/** The angle from a to b, in (-π, π]. */
const between = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

describe('planCharm', () => {
    it('stands Complex below the cell on the roomier side', () => {
        const plan = planCharm(cell, viewport, MODEL_HEIGHT, 7, 10)
        // More room to the right: he stands right of the cell, facing left.
        expect(plan.dir).toBe(-1)
        expect(plan.complex.x).toBeGreaterThan(cell.x + cell.size)
        expect(plan.complex.feetY).toBeGreaterThan(cell.y)

        const mirrored = planCharm({ ...cell, x: viewport.width - cell.x }, viewport, MODEL_HEIGHT, 7, 10)
        expect(mirrored.dir).toBe(1)
        expect(mirrored.complex.x).toBeCloseTo(viewport.width - plan.complex.x)
    })

    it('runs him in from the bottom corner on his side, at most MAX_RUN_TICKS', () => {
        const plan = planCharm(cell, viewport, MODEL_HEIGHT, 7, 10)
        const { from, x, feetY, runTicks } = plan.complex
        expect(runTicks).toBeLessThanOrEqual(MAX_RUN_TICKS)
        expect(from.x).toBeGreaterThan(x)
        expect(from.y).toBeGreaterThan(feetY)
    })

    it('starts him partway along when the corner is too far to run from in time', () => {
        const far = planCharm({ ...cell, x: 120, y: 120 }, { width: 3000, height: 2000 }, MODEL_HEIGHT, 7, 10)
        expect(far.complex.runTicks).toBe(MAX_RUN_TICKS)
        expect(far.complex.onScreen).toBe(true)
        expect(far.complex.from.x).toBeLessThan(3000)
        expect(far.complex.from.y).toBeLessThan(2000)
    })

    it('brings the snakes in from all round, but never through him', () => {
        const plan = planCharm(cell, viewport, MODEL_HEIGHT, 7, 10)
        expect(plan.snakeAngles).toHaveLength(10)
        const heightPx = 55 * 1.8
        const towardHim = Math.atan2(plan.complex.feetY - heightPx / 2 - cell.y, plan.complex.x - cell.x)
        for (const angle of plan.snakeAngles) {
            expect(Math.abs(between(towardHim, angle))).toBeGreaterThanOrEqual(CLEAR_ARC / 2 - 1e-9)
        }
        // Spread round the rest: no two on top of each other.
        const sorted = [...plan.snakeAngles].sort((a, b) => a - b)
        for (let i = 1; i < sorted.length; i++) expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThan(0.1)
    })

    it('is the same for the same shot', () => {
        expect(planCharm(cell, viewport, MODEL_HEIGHT, 42, 10)).toEqual(planCharm(cell, viewport, MODEL_HEIGHT, 42, 10))
    })
})

describe('charmLine', () => {
    it('picks one of his lines, the same for the same shot', () => {
        expect(CHARM_LINES).toContain(charmLine(42))
        expect(charmLine(42)).toBe(charmLine(42))
    })
})
