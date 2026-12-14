// The shapes the board, fleets panel, feed and stats work with, derived from
// the public /state. The API groups shots by the board they landed on; the
// components think in attacker/target pairs, so they're flattened here.

import type { BoardShotResult, Rotation, StateResponse } from '@/api/types'

export interface Team {
    id: number
    name: string
    members: string[]
}

export interface Shot {
    attackerTeamId: number
    targetTeamId: number
    coord: string
    result: BoardShotResult
    /** Only set when the shot sank the ship. */
    sunkShipKey: string | null
    firedAt: string
    /** Every client resolves it to the same attack animation. */
    animationSeed: number
}

export interface FleetShip {
    key: string
    displayName: string
    length: number
    sunk: boolean
    image: string | null
    /** Its footprint at rotation 0 (see ShipSpec). Missing on older payloads: a straight line. */
    shape?: string[]
    /** Only present once the ship is sunk, never while it's afloat. */
    cells?: string[]
    /** How it lay, with `cells`. */
    rotation?: Rotation
}

export interface Fleet {
    teamId: number
    teamName: string
    fleetDestroyed: boolean
    ships: FleetShip[]
}

export function teamsOf(state: StateResponse | null): Team[] {
    return (state?.teams ?? []).map((t) => ({ id: t.id, name: t.name, members: t.members }))
}

/** The other team. The game has exactly two. */
export function opponentOf(state: StateResponse | null, teamId: number): number | null {
    return state?.teams.find((t) => t.id !== teamId)?.id ?? null
}

/** Every shot fired by anyone, oldest first. */
export function shotsOf(state: StateResponse | null): Shot[] {
    if (!state) return []
    const shots: Shot[] = []
    for (const target of state.teams) {
        const attacker = opponentOf(state, target.id)
        if (attacker === null) continue
        for (const s of target.shotsReceived) {
            shots.push({
                attackerTeamId: attacker,
                targetTeamId: target.id,
                coord: s.coord,
                result: s.result,
                sunkShipKey: s.ship,
                firedAt: s.at,
                animationSeed: s.seed,
            })
        }
    }
    return shots.sort((a, b) => Date.parse(a.firedAt) - Date.parse(b.firedAt))
}

export function fleetsOf(state: StateResponse | null): Fleet[] {
    return (state?.teams ?? []).map((t) => ({
        teamId: t.id,
        teamName: t.name,
        fleetDestroyed: t.fleet.length > 0 && t.fleet.every((s) => s.sunk),
        ships: t.fleet.map((s) => ({
            key: s.key,
            displayName: s.name,
            length: s.length,
            sunk: s.sunk,
            image: s.image,
            shape: s.shape,
            ...(s.cells ? { cells: s.cells } : {}),
            ...(s.rotation !== null && s.rotation !== undefined ? { rotation: s.rotation } : {}),
        })),
    }))
}

/** A shot that struck a real ship. A revealed decoy is neither a hit nor a miss. */
export function isHit(result: BoardShotResult): boolean {
    return result === 'hit' || result === 'sunk'
}
