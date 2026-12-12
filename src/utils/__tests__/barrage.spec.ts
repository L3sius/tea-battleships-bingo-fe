import { describe, expect, it } from 'vitest'
import type { GameEvent } from '@/api/types'
import { barrageAttackers, barrageCentre, barrageOf, bestResult } from '../barrage'

const shot = (attackerTeamId: number, coord: string, firedAt: string, targetTeamId = 9) => ({
    attackerTeamId,
    targetTeamId,
    coord,
    firedAt,
})

const fired = (attacker: number, coord: string): GameEvent => ({
    type: 'shot_fired',
    attacker,
    target: 9,
    coord,
    result: 'miss',
    ship: null,
    cells: null,
    seed: 1,
    at: 'T',
})

describe('barrageAttackers', () => {
    it('picks the teams with more than one shot in the update', () => {
        const events: GameEvent[] = [
            { type: 'team_updated', team: 1 },
            fired(1, 'C3'),
            fired(1, 'C2'),
            fired(2, 'A1'),
        ]
        expect([...barrageAttackers(events)]).toEqual([1])
    })
})

describe('barrageOf', () => {
    const shots = [
        shot(1, 'C3', '12:00'),
        shot(1, 'C2', '12:00'),
        shot(1, 'D3', '12:00'),
        shot(1, 'A1', '11:00'),
        shot(2, 'C3', '12:00'),
        shot(1, 'B1', '12:00', 8),
    ]

    it('gathers the shots one team fired at one target at one time', () => {
        expect(barrageOf(shots[1]!, shots).map((s) => s.coord)).toEqual(['C3', 'C2', 'D3'])
    })

    it('leaves a single shot alone', () => {
        expect(barrageOf(shots[3]!, shots)).toEqual([])
        expect(barrageOf(shots[4]!, shots)).toEqual([])
    })
})

describe('barrageCentre', () => {
    it('is the middle of a whole plus, whichever cell comes first', () => {
        expect(barrageCentre(['C2', 'B3', 'C3', 'D3', 'C4'])).toBe('C3')
        expect(barrageCentre(['C4', 'C2', 'B3', 'D3'])).toBe('C3')
    })

    it('fits arms on opposite sides', () => {
        expect(barrageCentre(['B3', 'D3'])).toBe('C3')
        expect(barrageCentre(['C2', 'C4'])).toBe('C3')
    })

    it('is a lone cell itself', () => {
        expect(barrageCentre(['E5'])).toBe('E5')
    })

    it('stays on the board', () => {
        expect(barrageCentre(['A1', 'B1', 'A2'])).toBe('A1')
    })
})

describe('bestResult', () => {
    it('is the strongest result', () => {
        expect(bestResult(['miss', 'hit', 'miss'])).toBe('hit')
        expect(bestResult(['hit', 'sunk'])).toBe('sunk')
        expect(bestResult(['miss'])).toBe('miss')
        expect(bestResult([])).toBeNull()
    })
})
