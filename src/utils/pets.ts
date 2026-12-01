// The Statistics page's pet shelf: every pet anyone got this game, oldest first,
// so the shelf fills up left to right as the event goes on.
import type { ActivityItem } from '@/api/types'

export interface ShelfPet {
    id: number
    name: string
    /** The roster name, or the account that got it when that's since been removed. */
    player: string
    /** The account it dropped on, when that isn't the roster name (an alt). */
    alt: string | null
    team: number
    at: string
}

export function petShelf(items: ActivityItem[]): ShelfPet[] {
    const out: ShelfPet[] = []
    for (const it of items) {
        if (it.observation.kind !== 'pet') continue
        const player = it.member ?? it.rsn
        out.push({
            id: it.id,
            name: it.observation.name,
            player,
            alt: it.member && it.member !== it.rsn ? it.rsn : null,
            team: it.team,
            at: it.at,
        })
    }
    return out.sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id)
}
