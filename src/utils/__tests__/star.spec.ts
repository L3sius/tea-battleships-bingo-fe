import { describe, expect, it } from 'vitest'
import {
    FALL_SLANT,
    incomingLine,
    INCOMING_LINES,
    MAX_RUN_TICKS,
    MINING_LINES,
    miningLine,
    planStar,
    sightedMessage,
    SPOTS,
    STAR_HEIGHT,
    STAR_RESULT_LINES,
    starAt,
    starResultLine,
} from '../star'

const PITCH = (22 * Math.PI) / 180
const viewport = { width: 1400, height: 900 }
const MODEL_HEIGHT = 196
const cell = { x: 900, y: 480, size: 55 }

describe('planStar', () => {
    it('lands the star on the middle of the cell', () => {
        const plan = planStar(cell, viewport, MODEL_HEIGHT, PITCH, 7)
        expect(plan.x).toBe(cell.x)
        expect(plan.y).toBe(cell.y)
    })

    it('starts the whole star above the top of the screen', () => {
        const plan = planStar(cell, viewport, MODEL_HEIGHT, PITCH, 7)
        const rise = plan.scale * Math.cos(PITCH)
        const bottom = cell.y - plan.startLift * rise
        expect(bottom + STAR_HEIGHT * rise).toBeLessThan(0)
    })

    it('stands a prospector on every spot, on screen and facing the star', () => {
        const plan = planStar(cell, viewport, MODEL_HEIGHT, PITCH, 7)
        expect(plan.prospectors).toHaveLength(SPOTS.length)
        for (const p of plan.prospectors) {
            expect(p.x).toBeGreaterThan(0)
            expect(p.x).toBeLessThan(viewport.width)
            // Facing the star: turned right when it's to their right, left when it's to their left.
            expect(Math.sign(Math.sin(p.heading))).toBe(Math.sign(cell.x - p.x))
        }
        // The one behind is higher up the screen than the one in front.
        expect(plan.prospectors[0]!.feetY).toBeLessThan(cell.y)
        expect(plan.prospectors[2]!.feetY).toBeGreaterThan(cell.y)
    })

    it('mirrors the prospectors when the star lands on the left half of the screen', () => {
        const right = planStar(cell, viewport, MODEL_HEIGHT, PITCH, 7)
        const left = planStar({ ...cell, x: viewport.width - cell.x }, viewport, MODEL_HEIGHT, PITCH, 7)
        right.prospectors.forEach((p, i) => {
            expect(left.prospectors[i]!.x).toBeCloseTo(viewport.width - p.x)
            expect(left.prospectors[i]!.feetY).toBeCloseTo(p.feetY)
        })
    })

    it('runs each prospector in from the nearer side of the screen, briefly', () => {
        const plan = planStar(cell, viewport, MODEL_HEIGHT, PITCH, 7)
        for (const p of plan.prospectors) {
            expect(p.dir).toBe(p.x < viewport.width / 2 ? 1 : -1)
            expect(p.runIn.ticks).toBeLessThanOrEqual(MAX_RUN_TICKS)
            expect(Math.sign(p.x - p.runIn.fromX)).toBe(p.dir)
            expect(Math.sign(p.walkOut.toX - p.x)).toBe(-p.dir)
        }
    })

    it('keeps prospectors on screen beside a cell at the edge', () => {
        const plan = planStar({ x: 20, y: 300, size: 40 }, { width: 390, height: 800 }, MODEL_HEIGHT, PITCH, 3)
        for (const p of plan.prospectors) {
            expect(p.x).toBeGreaterThan(0)
            expect(p.x).toBeLessThan(390)
        }
    })

    it('brings the star in from the same side for the same seed', () => {
        const froms = new Set<number>()
        for (let seed = 0; seed < 40; seed++) {
            const a = planStar(cell, viewport, MODEL_HEIGHT, PITCH, seed)
            expect(planStar(cell, viewport, MODEL_HEIGHT, PITCH, seed).from).toBe(a.from)
            froms.add(a.from)
        }
        expect(froms).toEqual(new Set([1, -1]))
    })
})

describe('starAt', () => {
    const plan = planStar(cell, viewport, MODEL_HEIGHT, PITCH, 7)

    it('starts high on its slant and ends on the cell', () => {
        expect(starAt(plan, 0)).toEqual({ east: -plan.from * FALL_SLANT * plan.startLift, lift: plan.startLift })
        const end = starAt(plan, 1)
        expect(end.lift).toBe(0)
        expect(Math.abs(end.east)).toBe(0)
    })

    it('speeds up as it falls', () => {
        const drop = (a: number, b: number) => starAt(plan, a).lift - starAt(plan, b).lift
        expect(drop(0.9, 1)).toBeGreaterThan(drop(0, 0.1))
    })
})

describe('the star lines', () => {
    it('are the same for every viewer of a shot', () => {
        expect(incomingLine(42)).toBe(incomingLine(42))
        expect(miningLine(42)).toBe(miningLine(42))
        expect(starResultLine('sunk', 42)).toBe(starResultLine('sunk', 42))
    })

    it('fit the result and come from their pools', () => {
        for (let seed = 0; seed < 50; seed++) {
            expect(INCOMING_LINES).toContain(incomingLine(seed))
            expect(MINING_LINES).toContain(miningLine(seed))
            for (const result of ['hit', 'miss', 'sunk'] as const)
                expect(STAR_RESULT_LINES[result]).toContain(starResultLine(result, seed))
        }
    })

    it('announce the cell in the game message', () => {
        expect(sightedMessage('B7')).toBe('A shooting star has been sighted heading for B7!')
    })
})
