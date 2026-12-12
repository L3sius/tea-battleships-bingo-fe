import { describe, expect, it } from 'vitest'
import { planTrain, TIED_LINES, tiedLine, TRAIN_SIZE } from '../train'

const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 209
const TRAIN_LENGTH = 2200
const cell = { x: 500, y: 480, size: 55 }

/** A seed whose train comes from each side. */
const fromLeft = [...Array(50).keys()].find((s) => planTrain(cell, viewport, MODEL_HEIGHT, TRAIN_LENGTH, s).dir === 1)!
const fromRight = [...Array(50).keys()].find((s) => planTrain(cell, viewport, MODEL_HEIGHT, TRAIN_LENGTH, s).dir === -1)!

describe('planTrain', () => {
    it('comes from either side, depending on the seed', () => {
        expect(fromLeft).toBeDefined()
        expect(fromRight).toBeDefined()
    })

    it('starts the train off the side of the screen it comes from', () => {
        expect(planTrain(cell, viewport, MODEL_HEIGHT, TRAIN_LENGTH, fromLeft).startX).toBeLessThan(0)
        expect(planTrain(cell, viewport, MODEL_HEIGHT, TRAIN_LENGTH, fromRight).startX).toBeGreaterThan(viewport.width)
    })

    it('reaches Complex, then clears the cell, then leaves the screen', () => {
        for (const seed of [fromLeft, fromRight]) {
            const plan = planTrain(cell, viewport, MODEL_HEIGHT, TRAIN_LENGTH, seed)
            const frontAt = (ticks: number) => plan.startX + plan.dir * plan.speed * ticks
            const length = TRAIN_LENGTH * TRAIN_SIZE * plan.scale
            // The front is on the cell the tick it strikes.
            expect(Math.abs(frontAt(plan.strikeTicks) - cell.x)).toBeLessThanOrEqual(plan.speed)
            // The tail is past the cell once it's clear, and past the far edge once it's gone.
            expect(plan.dir * (frontAt(plan.clearTicks) - plan.dir * length - cell.x)).toBeGreaterThan(cell.size / 2)
            const tail = frontAt(plan.goneTicks) - plan.dir * length
            expect(plan.dir === 1 ? tail > viewport.width : tail < 0).toBe(true)
            expect(plan.strikeTicks).toBeLessThan(plan.clearTicks)
            expect(plan.clearTicks).toBeLessThan(plan.goneTicks)
        }
    })

    it('is the same for the same shot', () => {
        expect(planTrain(cell, viewport, MODEL_HEIGHT, TRAIN_LENGTH, 42)).toEqual(
            planTrain(cell, viewport, MODEL_HEIGHT, TRAIN_LENGTH, 42),
        )
    })
})

describe('tiedLine', () => {
    it('picks one of his lines, the same for the same shot', () => {
        expect(TIED_LINES).toContain(tiedLine(42))
        expect(tiedLine(42)).toBe(tiedLine(42))
    })
})
