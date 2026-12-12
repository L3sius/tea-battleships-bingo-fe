import { describe, expect, it } from 'vitest'
import {
    CHALLENGE_LINES,
    MAX_WALK_TICKS,
    NEX_SIZE,
    nexRamLines,
    PARTING_LINES,
    planNexRam,
    RAM_LINES,
    TAUNT_LINES,
} from '../nexRam'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const cell = { x: 500, y: 480, size: 55 }

describe('planNexRam', () => {
    it('walks him in from the roomier side onto the cell, with Nex past it facing him', () => {
        const plan = planNexRam(cell, viewport, MODEL_HEIGHT)
        // More room to the right: he comes in from the right, heading left, so Nex is to the left.
        expect(plan.dir).toBe(-1)
        expect(plan.him.fromX).toBeGreaterThan(cell.x)
        expect(plan.him.x).toBe(cell.x)
        expect(plan.him.walkTicks).toBeLessThanOrEqual(MAX_WALK_TICKS)
        expect(plan.nex.x).toBeLessThan(cell.x)

        const mirrored = planNexRam({ ...cell, x: viewport.width - cell.x }, viewport, MODEL_HEIGHT)
        expect(mirrored.dir).toBe(1)
        expect(mirrored.him.fromX).toBeLessThan(mirrored.him.x)
        expect(mirrored.nex.x).toBeGreaterThan(mirrored.him.x)
    })

    it('keeps Nex on screen by a cell at the edge', () => {
        const plan = planNexRam({ ...cell, x: 30 }, viewport, MODEL_HEIGHT)
        const nexHalf = MODEL_HEIGHT * plan.scale * 0.35 * NEX_SIZE
        expect(plan.nex.x - nexHalf).toBeGreaterThanOrEqual(0)
        expect(plan.nex.x + nexHalf).toBeLessThanOrEqual(viewport.width)
    })

    it('runs the ram back the way he came, faster than he walked', () => {
        const plan = planNexRam(cell, viewport, MODEL_HEIGHT)
        expect(plan.ram.toX).toBeGreaterThan(cell.x)
        expect((plan.ram.toX - plan.him.x) / plan.ram.ticks).toBeGreaterThan(
            (plan.him.fromX - plan.him.x) / plan.him.walkTicks,
        )
    })

    it('starts him on screen when the edge is too far to walk from', () => {
        const far = planNexRam({ ...cell, x: 400 }, { width: 4000, height: 900 }, MODEL_HEIGHT)
        expect(far.him.walkTicks).toBe(MAX_WALK_TICKS)
        expect(far.him.onScreen).toBe(true)
    })
})

describe('nexRamLines', () => {
    it('picks one of each, the same for the same shot', () => {
        const lines = nexRamLines(42)
        expect(CHALLENGE_LINES).toContain(lines.challenge)
        expect(TAUNT_LINES).toContain(lines.taunt)
        expect(PARTING_LINES).toContain(lines.parting)
        expect(RAM_LINES).toContain(lines.baa)
        expect(nexRamLines(42)).toEqual(lines)
    })
})
