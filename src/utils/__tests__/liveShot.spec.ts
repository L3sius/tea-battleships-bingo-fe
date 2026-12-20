import { describe, expect, it } from 'vitest'
import { playsOut, RESUME_GRACE_MS, STALE_SHOT_MS, unseenLandingSound } from '../liveShot'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()

describe('playsOut', () => {
    it('plays a fresh shot', () => {
        expect(playsOut(ago(1000), NOW)).toBe(true)
        expect(playsOut(ago(STALE_SHOT_MS), NOW)).toBe(true)
    })

    it('shows a stale shot at once', () => {
        expect(playsOut(ago(STALE_SHOT_MS + 1), NOW)).toBe(false)
    })

    it('treats what arrives just after a frozen tab wakes as backlog', () => {
        expect(playsOut(ago(1000), NOW, NOW - 200)).toBe(false)
        expect(playsOut(ago(1000), NOW, NOW - RESUME_GRACE_MS + 1)).toBe(false)
    })

    it('plays again once the tab has been awake a moment', () => {
        expect(playsOut(ago(1000), NOW, NOW - RESUME_GRACE_MS)).toBe(true)
        expect(playsOut(ago(1000), NOW, null)).toBe(true)
    })

    it('plays a shot whose time it cannot read rather than dropping it', () => {
        expect(playsOut('not a date', NOW)).toBe(true)
    })
})

describe('unseenLandingSound', () => {
    it('splashes when every shot of the volley missed', () => {
        expect(unseenLandingSound(['miss'])).toBe('/sounds/water-splash.m4a')
        expect(unseenLandingSound(['miss', 'miss', 'miss'])).toBe('/sounds/water-splash.m4a')
    })

    it('explodes when any shot hit or sank a ship', () => {
        expect(unseenLandingSound(['hit'])).toBe('/sounds/explosion.m4a')
        expect(unseenLandingSound(['miss', 'sunk', 'miss'])).toBe('/sounds/explosion.m4a')
    })
})
