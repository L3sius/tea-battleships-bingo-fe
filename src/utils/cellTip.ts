// What a board cell's hover card says. The board decides the facts; this turns
// them into a short status, one row per Port Sarim effect, and an action hint.
// Team names are left out on purpose: the board's caption already says whose
// waters these are, and a shot in them can only have come from the other team.

import type { BoardShotResult } from '@/api/types'
import { ITEM_INFO } from '@/utils/portSarim'

export type TipTone = 'hit' | 'sunk' | 'miss' | 'own' | 'plain'

export interface TipRow {
    /** An item's wiki image, or null for a plain line. */
    icon: string | null
    text: string
}

export interface CellTip {
    status: string
    tone: TipTone
    rows: TipRow[]
    /** What a click would do, when it would do something. */
    hint: string | null
}

export interface CellFacts {
    shot: { result: BoardShotResult; sunkShipName: string | null } | null
    /** One of your own ships covers this cell. */
    own: { name: string; sunk: boolean } | null
    /** Your own decoy sits here. */
    decoy: { hit: boolean; revealed: boolean } | null
    /** Part of a sunk ship's drawn hull. */
    wreck: boolean
    shieldUntil: string | null
    sonar: { count: number; cells: number } | null
    /** These are the viewer's own waters. */
    ownBoard: boolean
    /** A click here would aim a shot. */
    canFire: boolean
    /** A click here would pick the ship up to move it. */
    canMove: boolean
}

/** Just a line of text, for the board's special modes (placing, aiming, a shot in flight). */
export function plainTip(status: string): CellTip {
    return { status, tone: 'plain', rows: [], hint: null }
}

export function cellTip(f: CellFacts, time: (iso: string) => string): CellTip {
    const tip: CellTip = { status: '', tone: 'plain', rows: [], hint: null }

    if (f.own) {
        tip.tone = 'own'
        tip.status = `Your ${f.own.name}: ${f.own.sunk ? 'sunk' : f.shot ? 'hit' : 'afloat'}`
        if (f.canMove) tip.hint = 'Click to move it'
    } else if (f.decoy) {
        tip.tone = 'own'
        tip.status = 'Your decoy buoy'
        tip.rows.push({
            icon: ITEM_INFO.decoy.icon,
            text: f.decoy.revealed
                ? 'Hit, and revealed as a decoy'
                : f.decoy.hit
                  ? 'The enemy thinks it hit a ship'
                  : 'Only your team knows it’s here',
        })
    } else if (f.shot) {
        switch (f.shot.result) {
            case 'sunk':
                tip.tone = 'sunk'
                tip.status = `Sunk: ${f.shot.sunkShipName ?? 'a ship'}`
                break
            case 'hit':
                tip.tone = 'hit'
                tip.status = 'Hit'
                break
            case 'decoy':
                tip.tone = 'miss'
                tip.status = 'Hit a decoy buoy'
                break
            case 'miss':
                tip.tone = 'miss'
                tip.status = 'Miss'
                break
        }
    } else if (f.wreck) {
        tip.tone = 'sunk'
        tip.status = 'Part of a sunk ship'
    } else {
        tip.status = f.ownBoard ? 'Open water' : 'Not fired at yet'
    }

    if (f.shieldUntil) tip.rows.push({ icon: ITEM_INFO.shield.icon, text: `Shielded until ${time(f.shieldUntil)}` })
    if (f.sonar) {
        const cells = f.sonar.count === 1 ? 'ship cell' : 'ship cells'
        tip.rows.push({ icon: ITEM_INFO.sonar.icon, text: `Sonar: ${f.sonar.count} ${cells} in the ${f.sonar.cells} around here` })
    }
    if (f.canFire) tip.hint = 'Click to fire here'
    return tip
}
