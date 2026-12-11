// Picks that every viewer of a shot must agree on (who mans the cannon, what's said over their
// head) come from the shot's animation seed, never Math.random.

/**
 * A number in [0, 1) from `seed`, different for each `salt`. The attack style already takes the
 * seed modulo its count, so it is mixed first: without that, the same few picks would always come
 * with the same style, and two picks from one seed would move together.
 */
export function seededRoll(seed: number, salt: string): number {
    let h = Math.trunc(seed) >>> 0
    for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 0x9e3779b1) >>> 0
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
    h = (h ^ (h >>> 16)) >>> 0
    return h / 2 ** 32
}

/** One of `pool`, picked by `seededRoll`. */
export function seededPick<T>(pool: readonly T[], seed: number, salt: string): T {
    return pool[Math.min(pool.length - 1, Math.floor(seededRoll(seed, salt) * pool.length))]!
}
