// Staging for GodSpells: where the three god wizards stand round the cell, when each casts, and
// what they say. In CSS pixels, game units and client ticks (20 ms), so it can be tested without a
// renderer.
import type { ShotResult } from '@/api/types'
import { seededPick } from './seeded'

export const GODS = ['saradomin', 'guthix', 'zamorak'] as const
export type God = (typeof GODS)[number]

/**
 * Where each wizard stands, in game units east and north of the cell: Saradomin on the left,
 * Guthix behind, Zamorak on the right, a couple of tiles off so the spells land in the open.
 */
export const SPOTS: Record<God, { east: number; north: number }> = {
    saradomin: { east: -260, north: 40 },
    guthix: { east: 0, north: 300 },
    zamorak: { east: 260, north: 40 },
}

export interface Wizard {
    god: God
    x: number
    feetY: number
    /** Facing the cell, as a model turn (0 faces the viewer, π/2 faces right). */
    heading: number
}

export interface GodSpellsPlan {
    /** CSS pixels per game unit, for the wizards and their spells alike. */
    scale: number
    wizards: Wizard[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the attack on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`, for wizards `modelHeight` game units tall seen at camera `pitch`. They are
 * drawn a little over one and a half cells tall, like the prospectors, and kept on screen.
 */
export function planGodSpells(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
    modelHeight: number,
    pitch: number,
): GodSpellsPlan {
    const heightPx = clamp(cell.size * 1.6, 64, 150)
    const scale = heightPx / modelHeight
    const half = heightPx * 0.35
    const wizards = GODS.map((god): Wizard => {
        const spot = SPOTS[god]
        const x = clamp(cell.x + spot.east * scale, half, viewport.width - half)
        const feetY = clamp(cell.y - spot.north * scale * Math.sin(pitch), heightPx, viewport.height - 8)
        // Turned towards the cell: east of them and south (down the screen, foreshortened).
        const heading = Math.atan2(cell.x - x, (cell.y - feetY) / Math.sin(pitch))
        return { god, x, feetY, heading }
    })
    return { scale, wizards }
}

/** What each shouts as they cast. */
export const CAST_LINES: Record<God, readonly string[]> = {
    saradomin: ['Saradomin strike!', 'By Saradomin!', 'For Saradomin!'],
    guthix: ['Claws of Guthix!', 'Guthix, lend me your claws!', 'For balance!'],
    zamorak: ['Flames of Zamorak!', "Burn, in Zamorak's name!", 'Chaos!'],
}

/** Then, once the result is out, the three of them bicker about it in turn. */
export type Exchange = readonly (readonly [God, string])[]

export const EXCHANGES: Record<ShotResult, readonly Exchange[]> = {
    hit: [
        [
            ['guthix', 'Balance is restored.'],
            ['zamorak', 'That was all me.'],
            ['saradomin', 'It was clearly my strike.'],
        ],
        [
            ['zamorak', 'Burn, little boat!'],
            ['saradomin', 'Show some decorum.'],
            ['guthix', 'Both of you, stop.'],
        ],
        [
            ['saradomin', 'Saradomin guides our aim.'],
            ['zamorak', 'Zamorak guided it better.'],
            ['guthix', 'Guthix sighs.'],
        ],
    ],
    sunk: [
        [
            ['zamorak', 'Zamorak claims this wreck.'],
            ['saradomin', 'Saradomin claims it, actually.'],
            ['guthix', 'It belongs to the sea.'],
        ],
        [
            ['saradomin', 'Down it goes!'],
            ['guthix', 'Nature takes it back.'],
            ['zamorak', 'Chaos wins again.'],
        ],
        [
            ['guthix', 'Gz.'],
            ['zamorak', 'Sit.'],
            ['saradomin', 'Zamorak, manners.'],
        ],
    ],
    miss: [
        [
            ['saradomin', "You've doomed us all, Zamorak."],
            ['zamorak', 'Chaos was the plan.'],
            ['guthix', 'Balance means some misses.'],
        ],
        [
            ['zamorak', 'Your strike missed, Saradomin.'],
            ['saradomin', 'My strike never misses.'],
            ['guthix', 'It just did.'],
        ],
        [
            ['guthix', 'Just water.'],
            ['zamorak', 'Lag.'],
            ['saradomin', 'Saradomin forgive us.'],
        ],
    ],
}

/** The lines for the shot with this seed: the same for every viewer. */
export function castLine(god: God, seed: number): string {
    return seededPick(CAST_LINES[god], seed, `cast-${god}`)
}

export function exchange(result: ShotResult, seed: number): Exchange {
    return seededPick(EXCHANGES[result], seed, 'god-exchange')
}
