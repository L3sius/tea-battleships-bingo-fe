import { describe, expect, it } from 'vitest'
import {
    aimCannon,
    ballAt,
    flightTicks,
    groundToScreen,
    MAX_FLIGHT_TICKS,
    MIN_FLIGHT_TICKS,
    MUZZLE_HEIGHT,
    normaliseName,
    pickGunner,
    planCannon,
    RESULT_LINES,
    resultLine,
    SETUP_LINES,
    setupLine,
    SWEEP,
    turnsTo,
} from '../cannon'

const PITCH = (22 * Math.PI) / 180
const viewport = { width: 1600, height: 900 }
const MODEL_HEIGHT = 196
const members = { 'Solo H': 'members/solo-h', L3sius: 'members/l3sius', 'Jageris Jr': 'members/jageris-jr' }

describe('pickGunner', () => {
    it('picks the same member of the firing team for the same seed', () => {
        const crew = ['Solo H', 'L3sius', 'Jageris Jr']
        const first = pickGunner(crew, members, 1234)
        expect(first).not.toBeNull()
        expect(pickGunner(crew, members, 1234)).toEqual(first)
        // Roster order doesn't change who it is.
        expect(pickGunner([...crew].reverse(), members, 1234)).toEqual(first)
    })

    it('only picks members who have a look, matching names however they are written', () => {
        for (let seed = 0; seed < 50; seed++) {
            const picked = pickGunner(['Nobody', 'jageris_jr', 'Stranger'], members, seed)
            expect(picked).toEqual({ name: 'jageris_jr', model: 'members/jageris-jr' })
        }
    })

    it('spreads the cannon over the whole team', () => {
        const crew = ['Solo H', 'L3sius', 'Jageris Jr']
        const seen = new Set<string>()
        for (let seed = 0; seed < 200; seed++) seen.add(pickGunner(crew, members, seed)!.name)
        expect(seen.size).toBe(3)
    })

    it('finds nobody when no one on the team has a look', () => {
        expect(pickGunner(['Nobody', 'Stranger'], members, 7)).toBeNull()
        expect(pickGunner([], members, 7)).toBeNull()
    })

    it('normalises spaces, underscores, hyphens and case', () => {
        expect(normaliseName(' Jageris_Jr ')).toBe('jageris jr')
        expect(normaliseName('M8-Zen')).toBe('m8 zen')
    })
})

describe('planCannon', () => {
    it('sets up beside the cell towards the nearer edge, with the gunner behind the cannon', () => {
        const left = planCannon({ x: 400, y: 400, size: 50 }, viewport, MODEL_HEIGHT)
        expect(left.dir).toBe(1)
        expect(left.cannonX).toBeLessThan(400)
        expect(left.standX).toBeLessThan(left.cannonX)
        expect(left.runIn.fromX).toBeLessThan(left.standX)

        const right = planCannon({ x: 1200, y: 400, size: 50 }, viewport, MODEL_HEIGHT)
        expect(right.dir).toBe(-1)
        expect(right.cannonX).toBeGreaterThan(1200)
        expect(right.standX).toBeGreaterThan(right.cannonX)
    })

    it('uses the far side of a cell too close to the edge', () => {
        const plan = planCannon({ x: 60, y: 400, size: 50 }, viewport, MODEL_HEIGHT)
        expect(plan.dir).toBe(-1)
        expect(plan.cannonX).toBeGreaterThan(60)
    })

    it('sets up beside the board, on the side nearer the cell', () => {
        const board = { left: 500, right: 1100 }
        const nearLeft = planCannon({ x: 600, y: 400, size: 60 }, viewport, MODEL_HEIGHT, board)
        expect(nearLeft.dir).toBe(1)
        expect(nearLeft.cannonX).toBeLessThan(board.left)
        expect(nearLeft.standX).toBeLessThan(nearLeft.cannonX)

        const nearRight = planCannon({ x: 1000, y: 400, size: 60 }, viewport, MODEL_HEIGHT, board)
        expect(nearRight.dir).toBe(-1)
        expect(nearRight.cannonX).toBeGreaterThan(board.right)
    })

    it("uses the board's other side when the nearer one has no room", () => {
        const board = { left: 120, right: 900 }
        const plan = planCannon({ x: 200, y: 400, size: 60 }, viewport, MODEL_HEIGHT, board)
        expect(plan.dir).toBe(-1)
        expect(plan.cannonX).toBeGreaterThan(board.right)
    })

    it('sets up among the cells when the board fills the screen', () => {
        const phone = { width: 375, height: 700 }
        const plan = planCannon({ x: 100, y: 300, size: 34 }, phone, MODEL_HEIGHT, { left: 8, right: 367 })
        expect(plan.standX).toBeGreaterThan(0)
        expect(plan.standX).toBeLessThan(phone.width)
        expect(Math.abs(plan.cannonX - 100)).toBeGreaterThan(100)
    })

    it('keeps the gunner on a phone-sized screen', () => {
        const phone = { width: 375, height: 700 }
        for (const x of [20, 100, 187, 300, 355]) {
            const plan = planCannon({ x, y: 300, size: 30 }, phone, MODEL_HEIGHT)
            expect(plan.standX).toBeGreaterThan(0)
            expect(plan.standX).toBeLessThan(phone.width)
        }
    })
})

describe('aimCannon', () => {
    const plan = planCannon({ x: 400, y: 400, size: 50 }, viewport, MODEL_HEIGHT)

    it('sets the cannon down turned so a short sweep of the barrels ends on the cell', () => {
        for (const [dx, dy] of [[200, -40], [130, -170], [-90, -300], [50, 80], [-200, 0], [0, 150]]) {
            const target = { x: plan.cannonX + dx!, y: plan.feetY + dy! }
            const aim = aimCannon(plan, target, PITCH)
            expect(aim.compass).toBe(SWEEP)
            expect(Math.abs(aim.offset)).toBeLessThanOrEqual(Math.PI)
            // Where the barrels end up, the cannon's own compass point plus how it was set down.
            const angle = aim.compass * (Math.PI / 4) + aim.offset
            const length = Math.hypot(aim.target.east, aim.target.north)
            expect(Math.sin(angle)).toBeCloseTo(aim.target.east / length)
            expect(Math.cos(angle)).toBeCloseTo(aim.target.north / length)
            // The target's ground point is the cell on screen.
            const back = groundToScreen(plan, aim.target, PITCH)
            expect(back.x).toBeCloseTo(target.x)
            expect(back.y).toBeCloseTo(target.y)
        }
    })

    it('reads up the screen as further north on the ground', () => {
        const aim = aimCannon(plan, { x: plan.cannonX, y: plan.feetY - 200 }, PITCH)
        expect(aim.target.east).toBeCloseTo(0)
        expect(aim.target.north).toBeGreaterThan(200 / plan.scale)
    })

    it('lobs the ball from the muzzle down onto the cell', () => {
        const aim = aimCannon(plan, { x: plan.cannonX + 300, y: plan.feetY - 100 }, PITCH)
        expect(ballAt(aim, 0)).toEqual({ ground: aim.muzzle, lift: MUZZLE_HEIGHT })
        const end = ballAt(aim, 1)
        expect(end.ground.east).toBeCloseTo(aim.target.east)
        expect(end.ground.north).toBeCloseTo(aim.target.north)
        expect(end.lift).toBe(0)
        expect(ballAt(aim, 0.5).lift).toBeGreaterThan(MUZZLE_HEIGHT)
    })
})

describe('flightTicks', () => {
    const plan = planCannon({ x: 400, y: 400, size: 50 }, viewport, MODEL_HEIGHT)

    it('flies quickly, a little longer the further the cell', () => {
        const near = flightTicks(aimCannon(plan, { x: plan.cannonX + 120, y: plan.feetY }, PITCH))
        const far = flightTicks(aimCannon(plan, { x: plan.cannonX + 1000, y: plan.feetY - 300 }, PITCH))
        expect(near).toBe(MIN_FLIGHT_TICKS)
        expect(far).toBeGreaterThan(near)
        expect(far).toBeLessThanOrEqual(MAX_FLIGHT_TICKS)
    })
})

describe('turnsTo', () => {
    it('turns clockwise from north through every compass point on the way', () => {
        expect(turnsTo(0)).toEqual([])
        expect(turnsTo(2)).toEqual([1, 2])
        expect(turnsTo(7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    })
})

describe('the gunner\'s lines', () => {
    it('are the same for every viewer of a shot', () => {
        expect(setupLine(4242)).toBe(setupLine(4242))
        expect(resultLine('miss', 4242)).toBe(resultLine('miss', 4242))
    })

    it('fit the result', () => {
        for (let seed = 0; seed < 50; seed++) {
            expect(SETUP_LINES).toContain(setupLine(seed))
            expect(RESULT_LINES.hit).toContain(resultLine('hit', seed))
            expect(RESULT_LINES.miss).toContain(resultLine('miss', seed))
            expect(RESULT_LINES.sunk).toContain(resultLine('sunk', seed))
        }
    })
})
