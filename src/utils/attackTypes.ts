// Every attack animation, in the order the backend's per-shot `animationSeed`
// indexes into. Appending a style is safe; reordering changes which animation
// past shots replay as.
export const ATTACK_TYPES = ['cannon', 'nuke', 'laser', 'kraken', 'storm', 'snake', 'seamen', 'molanisk'] as const

export type AttackType = (typeof ATTACK_TYPES)[number]

/** Every client maps the same seed to the same style, so all viewers see one animation. */
export function attackTypeForSeed(seed: number): AttackType {
    const n = ATTACK_TYPES.length
    return ATTACK_TYPES[((Math.trunc(seed) % n) + n) % n]!
}
