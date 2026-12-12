import { describe, expect, it } from 'vitest'
import { EGG_LINES, eggLine, GODS, MAX_HOPS, planEggs, THROWS } from '../eggs'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const cell = { x: 500, y: 480, size: 55 }

describe('planEggs', () => {
    it('stands Chrisog a few cells off on the roomier side', () => {
        const plan = planEggs(cell, viewport, MODEL_HEIGHT, 7)
        // More room to the right: he stands right of the cell, facing left.
        expect(plan.dir).toBe(-1)
        expect(plan.chrisog.x).toBeGreaterThan(cell.x + cell.size * 2)

        const mirrored = planEggs({ ...cell, x: viewport.width - cell.x }, viewport, MODEL_HEIGHT, 7)
        expect(mirrored.dir).toBe(1)
        expect(mirrored.chrisog.x).toBeCloseTo(viewport.width - plan.chrisog.x)
    })

    it('hops him in from his own edge, at most MAX_HOPS hops', () => {
        const plan = planEggs(cell, viewport, MODEL_HEIGHT, 7)
        expect(plan.chrisog.hops).toBeLessThanOrEqual(MAX_HOPS)
        expect(plan.chrisog.fromX).toBeGreaterThan(plan.chrisog.x)
    })

    it('starts him on screen when the edge is too far to hop from', () => {
        const far = planEggs({ ...cell, x: 200 }, { width: 3000, height: 900 }, MODEL_HEIGHT, 7)
        expect(far.chrisog.hops).toBe(MAX_HOPS)
        expect(far.chrisog.onScreen).toBe(true)
        expect(far.chrisog.fromX).toBeLessThan(3000)
    })

    it('lands every egg on the cell, cycling through the gods', () => {
        const plan = planEggs(cell, viewport, MODEL_HEIGHT, 7)
        expect(plan.eggs).toHaveLength(THROWS)
        for (const egg of plan.eggs) {
            expect(Math.abs(egg.x - cell.x)).toBeLessThanOrEqual(cell.size / 4)
            expect(Math.abs(egg.y - cell.y)).toBeLessThanOrEqual(cell.size / 4)
        }
        const start = GODS.indexOf(plan.eggs[0]!.god)
        plan.eggs.forEach((egg, i) => expect(egg.god).toBe(GODS[(start + i) % GODS.length]))
    })

    it('is the same for the same shot', () => {
        expect(planEggs(cell, viewport, MODEL_HEIGHT, 42)).toEqual(planEggs(cell, viewport, MODEL_HEIGHT, 42))
    })
})

describe('eggLine', () => {
    it('picks one of his lines, the same for the same shot', () => {
        expect(EGG_LINES).toContain(eggLine(42))
        expect(eggLine(42)).toBe(eggLine(42))
    })
})
