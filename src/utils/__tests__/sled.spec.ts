import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DROP_AT, GREET_AT, lineTicks, planSled, SLED_LINES, sledAt, SWOOP, type SledLine } from '../sled'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 200
const cell = { x: 500, y: 480, size: 55 }

describe('planSled', () => {
    it('flies in from the far side, high over the cell', () => {
        const left = planSled(cell, viewport, MODEL_HEIGHT, 7)
        // The cell is left of the middle: he comes from the right.
        expect(left.dir).toBe(-1)
        expect(left.fromX).toBeGreaterThan(viewport.width)
        expect(left.skyY).toBeLessThan(cell.y - cell.size)

        const right = planSled({ ...cell, x: 1000 }, viewport, MODEL_HEIGHT, 7)
        expect(right.dir).toBe(1)
        expect(right.fromX).toBeLessThan(0)
    })

    it('reaches the release point at the drop, just behind the cell', () => {
        const plan = planSled(cell, viewport, MODEL_HEIGHT, 7)
        expect(sledAt(plan, DROP_AT).x).toBeCloseTo(plan.releaseX)
        expect(Math.abs(plan.releaseX - cell.x)).toBeLessThan(cell.size)
        // Behind it, so the present drifts forward onto it.
        expect((cell.x - plan.releaseX) * plan.dir).toBeGreaterThan(0)
    })

    it('swoops after his drop line, and crashes on screen past the cell', () => {
        for (const x of [60, 500, 900, 1340]) {
            const plan = planSled({ ...cell, x }, viewport, MODEL_HEIGHT, 7)
            const dropLineEnd = DROP_AT - 20 + Math.ceil(SLED_LINES[plan.dropLine].ms / 20)
            expect(plan.swoopAt).toBeGreaterThan(dropLineEnd)
            expect(plan.crashAt).toBe(plan.swoopAt + SWOOP)
            const end = sledAt(plan, plan.crashAt)
            expect(end).toEqual(plan.crash)
            expect(end.x).toBeGreaterThan(0)
            expect(end.x).toBeLessThan(viewport.width)
            expect((end.x - plan.releaseX) * plan.dir).toBeGreaterThanOrEqual(0)
        }
    })

    it('never turns back or climbs on the way', () => {
        const plan = planSled(cell, viewport, MODEL_HEIGHT, 7)
        let last = sledAt(plan, 0)
        for (let t = 1; t <= plan.crashAt + 20; t++) {
            const at = sledAt(plan, t)
            expect((at.x - last.x) * plan.dir).toBeGreaterThanOrEqual(-1e-9)
            expect(at.y).toBeGreaterThanOrEqual(last.y - 1e-9)
            last = at
        }
    })

    it('says one line at a time', () => {
        const plan = planSled(cell, viewport, MODEL_HEIGHT, 7)
        expect(GREET_AT + lineTicks('ho-ho-ho')).toBeLessThan(DROP_AT - 20)
        expect(plan.swoopAt + lineTicks('whee')).toBeLessThan(plan.crashAt + 30)
    })

    it('is the same for the same shot', () => {
        expect(planSled(cell, viewport, MODEL_HEIGHT, 42)).toEqual(planSled(cell, viewport, MODEL_HEIGHT, 42))
    })
})

describe('his voice', () => {
    it('has a clip of each line', () => {
        for (const id of Object.keys(SLED_LINES) as SledLine[]) {
            expect(existsSync(new URL(`../../../public/voice/sled/${id}.ogg`, import.meta.url)), id).toBe(true)
        }
    })
})
