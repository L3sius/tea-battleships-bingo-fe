import { describe, expect, it } from 'vitest'
import type { StateResponse } from '@/api/types'
import { fleetsOf, opponentOf, shotsOf } from '@/utils/gameModel'

const state: StateResponse = {
    seq: 9,
    phase: 'running',
    startedAt: '2027-01-01T00:00:00Z',
    endsAt: null,
    finishedAt: null,
    winner: null,
    finishReason: null,
    teams: [
        {
            id: 0,
            name: 'Red',
            members: ['Alice'],
            bullets: 0,
            bulletsEarned: 0,
            gold: 0,
            frozenShots: 0,
            snowBlind: 0,
            plundered: 0,
            doubleDown: 0,
            lifeboats: 0,
            shields: [],
            whiteouts: [],
            sabotaged: [],
            stock: [],
            completedTasks: [],
            fleet: [
                { key: 'dingy_1', name: 'Dingy', length: 1, image: 'dingy-1.png', shape: ['#'], sunk: true, cells: ['A1'], rotation: 0, sunkAt: '2027-01-01T02:00:00Z' },
            ],
            shotsReceived: [{ coord: 'A1', result: 'sunk', ship: 'dingy_1', at: '2027-01-01T02:00:00Z', seed: 5 }],
        },
        {
            id: 1,
            name: 'Blue',
            members: ['Bob'],
            bullets: 0,
            bulletsEarned: 0,
            gold: 0,
            frozenShots: 0,
            snowBlind: 0,
            plundered: 0,
            doubleDown: 0,
            lifeboats: 0,
            shields: [],
            whiteouts: [],
            sabotaged: [],
            stock: [],
            completedTasks: [],
            fleet: [
                { key: 'dingy_1', name: 'Dingy', length: 1, image: null, shape: ['#'], sunk: false, cells: null, rotation: null, sunkAt: null },
                { key: 'carrier_1', name: 'Carrier', length: 5, image: null, shape: ['#####'], sunk: false, cells: null, rotation: null, sunkAt: null },
            ],
            shotsReceived: [{ coord: 'C3', result: 'miss', ship: null, at: '2027-01-01T01:00:00Z', seed: 7 }],
        },
    ],
    ledger: [],
}

describe('shotsOf', () => {
    it('turns shots received into attacker/target pairs, oldest first', () => {
        expect(shotsOf(state)).toEqual([
            { attackerTeamId: 0, targetTeamId: 1, coord: 'C3', result: 'miss', sunkShipKey: null, firedAt: '2027-01-01T01:00:00Z', animationSeed: 7 },
            { attackerTeamId: 1, targetTeamId: 0, coord: 'A1', result: 'sunk', sunkShipKey: 'dingy_1', firedAt: '2027-01-01T02:00:00Z', animationSeed: 5 },
        ])
    })

    it('is empty before the state loads', () => {
        expect(shotsOf(null)).toEqual([])
    })
})

describe('fleetsOf', () => {
    it('keeps cells only for sunk ships and flags a fully sunk fleet', () => {
        const [red, blue] = fleetsOf(state)
        expect(red!.fleetDestroyed).toBe(true)
        expect(red!.ships[0]).toEqual({ key: 'dingy_1', displayName: 'Dingy', length: 1, sunk: true, image: 'dingy-1.png', shape: ['#'], cells: ['A1'], rotation: 0 })
        expect(blue!.fleetDestroyed).toBe(false)
        expect(blue!.ships[1]).not.toHaveProperty('cells')
    })
})

describe('opponentOf', () => {
    it('is the other team', () => {
        expect(opponentOf(state, 0)).toBe(1)
        expect(opponentOf(state, 1)).toBe(0)
        expect(opponentOf(null, 0)).toBeNull()
    })
})
