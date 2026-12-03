import { describe, expect, it } from 'vitest'
import { MAX_RUN_TICKS, planSoloH, RUN_UNITS_PER_TICK, soloHLine, WALK_OUT_TICKS, WALK_UNITS_PER_TICK } from '../soloH'

const viewport = { width: 1600, height: 900 }
const MODEL_HEIGHT = 200
const ICE_WIDTH = 176

describe('planSoloH', () => {
    it('stands between a cell and the nearer edge, and comes and goes by that edge', () => {
        const right = planSoloH({ x: 1200, y: 400, size: 50 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        expect(right.dir).toBe(-1)
        expect(right.standX).toBeGreaterThan(1200)
        expect(right.runIn.fromX).toBeGreaterThan(viewport.width)
        expect(right.walkOut.toX).toBeGreaterThan(right.standX)

        const left = planSoloH({ x: 300, y: 400, size: 50 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        expect(left.dir).toBe(1)
        expect(left.standX).toBeLessThan(300)
        expect(left.runIn.fromX).toBeLessThan(0)
        expect(left.walkOut.toX).toBeLessThan(left.standX)
    })

    it('stands on the far side of a cell too close to the edge to fit him', () => {
        const plan = planSoloH({ x: 40, y: 400, size: 50 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        expect(plan.dir).toBe(-1)
        expect(plan.standX).toBeGreaterThan(40)
    })

    it('runs in at the game pace from off screen on a desktop-sized window', () => {
        const plan = planSoloH({ x: 400, y: 400, size: 50 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        const run = RUN_UNITS_PER_TICK * plan.scale
        expect(Math.abs(plan.standX - plan.runIn.fromX)).toBeCloseTo(plan.runIn.ticks * run)
        expect(plan.runIn.onScreen).toBe(false)
        expect(plan.runIn.fromX).toBeLessThan(0)
    })

    it('caps a long run and starts it on screen, to fade in', () => {
        const wide = { width: 4000, height: 900 }
        const plan = planSoloH({ x: 1900, y: 400, size: 50 }, wide, MODEL_HEIGHT, ICE_WIDTH)
        expect(plan.runIn.ticks).toBe(MAX_RUN_TICKS)
        expect(plan.runIn.onScreen).toBe(true)
        expect(plan.runIn.fromX).toBeGreaterThan(0)
    })

    it('walks off at walking pace', () => {
        const plan = planSoloH({ x: 400, y: 400, size: 50 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        expect(plan.walkOut.ticks).toBe(WALK_OUT_TICKS)
        expect(plan.standX - plan.walkOut.toX).toBeCloseTo(WALK_OUT_TICKS * WALK_UNITS_PER_TICK * plan.scale)
    })

    it('keeps him on screen next to a cell at the very edge', () => {
        const plan = planSoloH({ x: 1590, y: 890, size: 50 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        const heightPx = plan.scale * MODEL_HEIGHT
        expect(plan.standX).toBeLessThanOrEqual(viewport.width - heightPx * 0.35)
        expect(plan.standX).toBeGreaterThanOrEqual(heightPx * 0.35)
        expect(plan.feetY).toBeLessThanOrEqual(viewport.height - 8)
    })

    it('sizes him from the cell, within limits, and fits the ice over one cell', () => {
        const small = planSoloH({ x: 800, y: 400, size: 20 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        const big = planSoloH({ x: 800, y: 400, size: 200 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        expect(small.scale * MODEL_HEIGHT).toBeCloseTo(120)
        expect(big.scale * MODEL_HEIGHT).toBeCloseTo(230)
        const mid = planSoloH({ x: 800, y: 400, size: 60 }, viewport, MODEL_HEIGHT, ICE_WIDTH)
        expect(ICE_WIDTH * mid.iceScale * mid.scale).toBeCloseTo(60 * 1.15)
    })
})

describe('soloHLine', () => {
    it('picks a line that fits the result', () => {
        expect(soloHLine('hit', 0)).toBe('Ice and easy.')
        expect(soloHLine('sunk', 0)).toBe('Put it on ice.')
        expect(soloHLine('miss', 0)).toBe('Just a warning shot.')
        expect(soloHLine(null, 0)).toBe('Ice to meet you.')
    })

    it('stays in range at the top of the roll', () => {
        expect(soloHLine('hit', 0.9999)).toBe("That'll keep.")
        expect(soloHLine('hit', 1)).toBe("That'll keep.")
    })
})
