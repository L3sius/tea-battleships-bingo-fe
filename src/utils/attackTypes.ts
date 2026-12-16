// Every attack animation, in the order the backend's per-shot `animationSeed`
// indexes into. Add new styles at the end, with the time they go live in ADDED_AT;
// never reorder, or past shots replay as something else.
// 'nuke' is now the shooting star (StarCrash.vue), 'laser' the god wizards (GodSpells.vue),
// 'kraken' the diver waking the Kraken (KrakenAttack.vue) and 'storm' Tempoross's lightning
// (TemporossStorm.vue); the keys stay so past shots keep their style.
export const ATTACK_TYPES = ['cannon', 'nuke', 'laser', 'kraken', 'storm', 'snake', 'seamen', 'molanisk', 'solo-h', 'egg', 'train', 'tree', 'ram', 'sled', 'doom'] as const

export type AttackType = (typeof ATTACK_TYPES)[number]

/**
 * When each style joined the pool; the rest were there from the start. A shot only picks from
 * the styles that existed when it was fired, so it replays as the animation everyone saw live,
 * however many styles have been added since.
 */
export const ADDED_AT: Partial<Record<AttackType, string>> = {
    'solo-h': '2026-12-03T00:00:00Z',
    egg: '2026-12-12T11:15:00Z',
    train: '2026-12-12T11:30:00Z',
    tree: '2026-12-12T11:43:00Z',
    ram: '2026-12-12T12:25:00Z',
    sled: '2026-12-12T12:55:00Z',
    doom: '2026-12-15T18:00:00Z',
}

/**
 * Every client maps the same seed to the same style, so all viewers see one animation. Without
 * `firedAt` (a shot happening now), every style is in the pool.
 */
export function attackTypeForSeed(seed: number, firedAt?: string): AttackType {
    const fired = firedAt === undefined ? Infinity : Date.parse(firedAt)
    const pool = ATTACK_TYPES.filter((type) => {
        const added = ADDED_AT[type]
        return added === undefined || Date.parse(added) <= fired
    })
    const n = pool.length
    return pool[((Math.trunc(seed) % n) + n) % n]!
}
