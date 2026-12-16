import { describe, expect, it } from 'vitest'
import {
    BRAG_LINES,
    DOOM_ATTACKS,
    DOOM_SIZE,
    doomLines,
    MAX_HOPS,
    MAX_RUN_TICKS,
    MIN_DOOM_SIZE,
    planDoom,
} from '../doom'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const cell = { x: 700, y: 520, size: 55 }

describe('planDoom', () => {
    it('stands Solo H and Chrisog either side of the cell, facing it', () => {
        for (const seed of [1, 2, 3, 4, 5, 6]) {
            const plan = planDoom(cell, viewport, MODEL_HEIGHT, seed)
            expect(plan.chrisog.dir).toBe(-plan.solo.dir)
            // Standing left of the cell (facing right) or right of it (facing left).
            expect(Math.sign(cell.x - plan.solo.x)).toBe(plan.solo.dir)
            expect(Math.sign(cell.x - plan.chrisog.x)).toBe(plan.chrisog.dir)
        }
    })

    it('puts Solo H on either side, by the seed', () => {
        const sides = new Set([...Array(20).keys()].map((seed) => planDoom(cell, viewport, MODEL_HEIGHT, seed).solo.dir))
        expect(sides).toEqual(new Set([1, -1]))
    })

    it('brings each in from his own edge, Solo H at a run and Chrisog in hops', () => {
        const plan = planDoom(cell, viewport, MODEL_HEIGHT, 7)
        expect(plan.solo.ticks).toBeLessThanOrEqual(MAX_RUN_TICKS)
        expect(plan.chrisog.hops).toBeLessThanOrEqual(MAX_HOPS)
        expect(Math.sign(plan.solo.x - plan.solo.fromX)).toBe(plan.solo.dir)
        expect(Math.sign(plan.chrisog.x - plan.chrisog.fromX)).toBe(plan.chrisog.dir)
    })

    it('starts them on screen when their edge is too far', () => {
        const far = planDoom({ ...cell, x: 1500 }, { width: 3000, height: 900 }, MODEL_HEIGHT, 7)
        expect(far.solo.onScreen).toBe(true)
        expect(far.chrisog.onScreen).toBe(true)
        for (const x of [far.solo.fromX, far.chrisog.fromX]) {
            expect(x).toBeGreaterThan(0)
            expect(x).toBeLessThan(3000)
        }
    })

    it('raises Doom behind the cell, up the screen, at full size when there is room', () => {
        const plan = planDoom(cell, viewport, MODEL_HEIGHT, 7)
        expect(plan.doom.x).toBe(cell.x)
        expect(plan.doom.feetY).toBeLessThan(cell.y)
        expect(plan.doom.size).toBe(DOOM_SIZE)
    })

    it('shrinks Doom near the top of the screen, and only then stands him lower', () => {
        const near = planDoom({ ...cell, y: 300 }, viewport, MODEL_HEIGHT, 7)
        expect(near.doom.size).toBeLessThan(DOOM_SIZE)
        expect(near.doom.size).toBeGreaterThanOrEqual(MIN_DOOM_SIZE)

        const top = planDoom({ ...cell, y: 120 }, viewport, MODEL_HEIGHT, 7)
        expect(top.doom.size).toBe(MIN_DOOM_SIZE)
        // His head still fits on screen.
        const headroom = top.doom.size * top.scale * MODEL_HEIGHT * Math.cos((22 * Math.PI) / 180)
        expect(top.doom.feetY - headroom).toBeGreaterThanOrEqual(7.99)
    })

    it('picks either of his attacks, by the seed', () => {
        const attacks = new Set([...Array(20).keys()].map((seed) => planDoom(cell, viewport, MODEL_HEIGHT, seed).attack))
        expect(attacks).toEqual(new Set(DOOM_ATTACKS))
    })

    it('is the same for the same shot', () => {
        expect(planDoom(cell, viewport, MODEL_HEIGHT, 42)).toEqual(planDoom(cell, viewport, MODEL_HEIGHT, 42))
    })
})

describe('doomLines', () => {
    it('picks everyone a line, the same for the same shot', () => {
        const lines = doomLines(42, 'beam')
        expect(BRAG_LINES).toContain(lines.brag)
        expect(doomLines(42, 'beam')).toEqual(lines)
    })

    it("fits Solo H's warning and Chrisog's answer to the attack coming", () => {
        const beam = new Set([...Array(30).keys()].map((seed) => doomLines(seed, 'beam').warning))
        const rocks = new Set([...Array(30).keys()].map((seed) => doomLines(seed, 'rocks').warning))
        expect([...beam].some((line) => rocks.has(line))).toBe(false)
    })
})
