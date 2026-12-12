// Port Sarim's barrage fires at a cell and the four beside it, and the backend reports each cell
// as its own shot. They all carry the time of the purchase, and a team's single shots never share
// a time (docs/api.md), so a team's shots with one time play together as one barrage: Solo H
// casting Ice Barrage over every cell.
import type { GameEvent, ShotResult } from '@/api/types'
import { formatCoord, parseCoord } from './coord'

interface Fired {
    attackerTeamId: number
    targetTeamId: number
    firedAt: string
}

/** The same for every shot of one barrage, and for no two single shots. */
export function barrageKey(shot: { attackerTeamId: number; firedAt: string }): string {
    return `${shot.attackerTeamId}:${shot.firedAt}`
}

/** The teams that fired more than one shot in one stream update: those shots are a barrage. */
export function barrageAttackers(events: GameEvent[]): Set<number> {
    const counts = new Map<number, number>()
    for (const evt of events) {
        if (evt.type === 'shot_fired') counts.set(evt.attacker, (counts.get(evt.attacker) ?? 0) + 1)
    }
    return new Set([...counts].filter(([, n]) => n > 1).map(([team]) => team))
}

/** Every shot of the barrage `shot` belongs to, itself included; empty when it was a single shot. */
export function barrageOf<S extends Fired>(shot: S, shots: S[]): S[] {
    const key = barrageKey(shot)
    const volley = shots.filter((s) => s.targetTeamId === shot.targetTeamId && barrageKey(s) === key)
    return volley.length > 1 ? volley : []
}

/**
 * The cell a barrage was aimed at: the middle of its plus, which needn't be one of the cells it
 * hit (it skips cells already fired at or shielded). Two cells round a corner fit two middles;
 * either will do to aim at.
 */
export function barrageCentre(coords: string[]): string {
    const cells = coords.map(parseCoord)
    const first = cells[0]
    if (!first) throw new Error('A barrage needs a cell')
    const candidates = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].map(([dr, dc]) => ({ row: first.row + dr!, col: first.col + dc! }))
    const middle = candidates.find(
        (c) => c.row >= 0 && c.col >= 0 && cells.every((x) => Math.abs(x.row - c.row) + Math.abs(x.col - c.col) <= 1),
    )
    return middle ? formatCoord(middle.row, middle.col) : coords[0]!
}

/** A cell a barrage hit, as Solo H's attack takes it. */
export interface BarrageCell {
    coord: string
    el: HTMLElement
    result: ShotResult
}

const STRENGTH: Record<ShotResult, number> = { miss: 0, hit: 1, sunk: 2 }

/** What a barrage did at best, so what's said after it fits. */
export function bestResult(results: ShotResult[]): ShotResult | null {
    return results.reduce<ShotResult | null>((best, r) => (best === null || STRENGTH[r] > STRENGTH[best] ? r : best), null)
}
