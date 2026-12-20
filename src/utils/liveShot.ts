// Whether a shot arriving on the stream plays out (countdown, voice call, attack animation) or
// just shows its result.

/**
 * A shot older than this when it reaches us (replayed after a reconnect) is
 * history, not news: it shows at once, without the countdown and animation.
 */
export const STALE_SHOT_MS = 30000

/** How long after a tab comes back to the front what reaches it counts as backlog. */
export const RESUME_GRACE_MS = 1500

/**
 * A tab the browser froze in the background gets the messages it missed in one burst as it comes
 * back, already visible by then. Shots arriving in that first moment are backlog, not news.
 */
export function catchingUp(now: number, shownAt: number | null): boolean {
    return shownAt !== null && now - shownAt < RESUME_GRACE_MS
}

/**
 * A shot plays out only if it's fresh and someone can see it. A tab in the background can't play
 * anything: the browser slows its timers and freezes its animations, so shots would pile up and all
 * go off together when the tab comes back, and with several board tabs open the hidden ones would
 * talk over the one being watched. So a hidden tab treats every shot as already landed.
 */
export function playsOut(firedAt: string, now: number, hidden: boolean, shownAt: number | null = null): boolean {
    if (hidden || catchingUp(now, shownAt)) return false
    const at = Date.parse(firedAt)
    return Number.isNaN(at) || now - at <= STALE_SHOT_MS
}
