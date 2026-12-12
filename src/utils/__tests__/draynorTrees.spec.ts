import { describe, expect, it } from 'vitest'
import { HIT_LINES, hitLine, MAX_WALK_TICKS, planTrees, STROLL_LINES, strollLine, TREES } from '../draynorTrees'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const cell = { x: 500, y: 480, size: 55 }

describe('planTrees', () => {
    it('walks Vyturys in from the roomier side to the middle of the cell', () => {
        const plan = planTrees(cell, viewport, MODEL_HEIGHT, 7)
        // More room to the right: he comes in from the right, heading left.
        expect(plan.dir).toBe(-1)
        expect(plan.vyturys.fromX).toBeGreaterThan(cell.x)
        expect(plan.vyturys.x).toBe(cell.x)
        expect(plan.vyturys.walkTicks).toBeLessThanOrEqual(MAX_WALK_TICKS)

        const mirrored = planTrees({ ...cell, x: viewport.width - cell.x }, viewport, MODEL_HEIGHT, 7)
        expect(mirrored.dir).toBe(1)
        expect(mirrored.vyturys.fromX).toBeLessThan(mirrored.vyturys.x)
    })

    it('starts him on screen when the edge is too far to walk from', () => {
        const far = planTrees({ ...cell, x: 400 }, { width: 4000, height: 900 }, MODEL_HEIGHT, 7)
        expect(far.vyturys.walkTicks).toBe(MAX_WALK_TICKS)
        expect(far.vyturys.onScreen).toBe(true)
    })

    it('stands the trees round the cell, and has each hit him once', () => {
        const plan = planTrees(cell, viewport, MODEL_HEIGHT, 7)
        expect(plan.trees).toHaveLength(TREES)
        for (const tree of plan.trees) expect(Math.hypot(tree.x - cell.x, tree.y - cell.y)).toBeLessThan(cell.size)
        expect(plan.hits.map((h) => h.tree).sort()).toEqual([0, 1, 2])
        for (const hit of plan.hits) {
            expect(hit.damage).toBeGreaterThanOrEqual(1)
            expect(hit.damage).toBeLessThanOrEqual(8)
        }
    })

    it('is the same for the same shot', () => {
        expect(planTrees(cell, viewport, MODEL_HEIGHT, 42)).toEqual(planTrees(cell, viewport, MODEL_HEIGHT, 42))
    })
})

describe('his lines', () => {
    it('picks one of each, the same for the same shot', () => {
        expect(STROLL_LINES).toContain(strollLine(42))
        expect(HIT_LINES).toContain(hitLine(42))
        expect(strollLine(42)).toBe(strollLine(42))
        expect(hitLine(42)).toBe(hitLine(42))
    })
})
