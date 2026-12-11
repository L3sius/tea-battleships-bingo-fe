import { describe, expect, it } from 'vitest'
import {
    explosiveAt,
    FLEE_LINES,
    fleeLine,
    HAND_HEIGHT,
    KRAKEN_WIDTH,
    MAX_SWIM_TICKS,
    planKraken,
    THROW_LINES,
    throwLine,
    waveAt,
} from '../kraken'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const cell = { x: 500, y: 480, size: 55 }

describe('planKraken', () => {
    it('puts the whirlpool on the roomier side, clear of the cell, and the diver on the other', () => {
        const plan = planKraken(cell, viewport, MODEL_HEIGHT)
        expect(plan.dir).toBe(1)
        const krakenHalf = (KRAKEN_WIDTH * plan.krakenScale * plan.scale) / 2
        expect(plan.whirl.x - krakenHalf).toBeGreaterThan(cell.x + cell.size / 2)
        expect(plan.diver.x).toBeLessThan(cell.x)

        const mirrored = planKraken({ ...cell, x: viewport.width - cell.x }, viewport, MODEL_HEIGHT)
        expect(mirrored.dir).toBe(-1)
        expect(mirrored.whirl.x).toBeCloseTo(viewport.width - plan.whirl.x)
        expect(mirrored.diver.x).toBeCloseTo(viewport.width - plan.diver.x)
    })

    it('draws the Kraken about three cells across', () => {
        const plan = planKraken(cell, viewport, MODEL_HEIGHT)
        expect(KRAKEN_WIDTH * plan.krakenScale * plan.scale).toBeCloseTo(cell.size * 3.2)
    })

    it('keeps the whirlpool and the diver on screen beside a cell at the edge', () => {
        const phone = { width: 390, height: 800 }
        const plan = planKraken({ x: 30, y: 300, size: 40 }, phone, MODEL_HEIGHT)
        const krakenHalf = (KRAKEN_WIDTH * plan.krakenScale * plan.scale) / 2
        expect(plan.whirl.x - krakenHalf).toBeGreaterThanOrEqual(0)
        expect(plan.whirl.x + krakenHalf).toBeLessThanOrEqual(phone.width)
        expect(plan.diver.x).toBeGreaterThan(0)
    })

    it('swims the diver in from the edge behind them, and away the same way', () => {
        const plan = planKraken(cell, viewport, MODEL_HEIGHT)
        const { x, swimIn, flee } = plan.diver
        expect(swimIn.ticks).toBeLessThanOrEqual(MAX_SWIM_TICKS)
        expect(Math.sign(x - swimIn.fromX)).toBe(plan.dir)
        expect(flee.toX).toBeLessThan(0)
    })
})

describe('the flights', () => {
    const plan = planKraken(cell, viewport, MODEL_HEIGHT)

    it("lobs the explosive from the diver's hand into the middle of the whirlpool, over an arc", () => {
        expect(explosiveAt(plan, 0)).toEqual({ x: plan.diver.x, y: plan.diver.feetY, lift: HAND_HEIGHT })
        const end = explosiveAt(plan, 1)
        expect(end.x).toBeCloseTo(plan.whirl.x)
        expect(end.y).toBeCloseTo(plan.whirl.y)
        expect(end.lift).toBeCloseTo(0)
        expect(explosiveAt(plan, 0.5).lift).toBeGreaterThan(HAND_HEIGHT)
    })

    it('brings the water wave down from the Kraken onto the cell', () => {
        expect(waveAt(plan, 0).x).toBe(plan.whirl.x)
        expect(waveAt(plan, 0).lift).toBeGreaterThan(0)
        expect(waveAt(plan, 1)).toEqual({ x: cell.x, y: cell.y, lift: 0 })
    })
})

describe('the diver lines', () => {
    it('are the same for every viewer and come from their pools', () => {
        for (let seed = 0; seed < 30; seed++) {
            expect(throwLine(seed)).toBe(throwLine(seed))
            expect(THROW_LINES).toContain(throwLine(seed))
            expect(FLEE_LINES).toContain(fleeLine(seed))
        }
    })
})
