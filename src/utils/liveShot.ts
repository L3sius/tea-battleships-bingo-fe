// Whether a shot arriving on the stream plays out (countdown, voice call, attack animation) or
// just shows its result.

import type { ShotResult } from '@/api/types'

/**
 * A shot older than this when it reaches us (replayed after a reconnect) is
 * history, not news: it shows at once, without the countdown and animation.
 */
export const STALE_SHOT_MS = 30000

/** How long after the browser wakes a frozen tab what reaches it counts as backlog. */
export const RESUME_GRACE_MS = 1500

/**
 * A tab the browser froze in the background gets the messages it missed in one burst as it wakes.
 * Shots arriving in that first moment are backlog, not news.
 */
export function catchingUp(now: number, wokeAt: number | null): boolean {
    return wokeAt !== null && now - wokeAt < RESUME_GRACE_MS
}

/**
 * A shot plays out only if it's fresh. A tab in the background plays it out too: its call is how a
 * player in another tab hears it coming. It just can't animate it (useGameData lands it unseen).
 */
export function playsOut(firedAt: string, now: number, wokeAt: number | null = null): boolean {
    if (catchingUp(now, wokeAt)) return false
    const at = Date.parse(firedAt)
    return Number.isNaN(at) || now - at <= STALE_SHOT_MS
}

/**
 * The sound of a volley landing in a tab that can't show it: the browser freezes a background tab's
 * animations, so there the attack is skipped and this plays in its place. A hit anywhere in the
 * volley explodes; all misses splash.
 */
export function unseenLandingSound(results: ShotResult[]): string {
    return results.some((r) => r !== 'miss') ? '/sounds/explosion.m4a' : '/sounds/water-splash.m4a'
}
