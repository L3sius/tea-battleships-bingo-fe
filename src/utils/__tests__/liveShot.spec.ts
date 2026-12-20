import { describe, expect, it } from 'vitest'
import { playsOut, RESUME_GRACE_MS, STALE_SHOT_MS } from '../liveShot'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()

describe('playsOut', () => {
    it('plays a fresh shot in a visible tab', () => {
        expect(playsOut(ago(1000), NOW, false)).toBe(true)
        expect(playsOut(ago(STALE_SHOT_MS), NOW, false)).toBe(true)
    })

    it('shows a stale shot at once', () => {
        expect(playsOut(ago(STALE_SHOT_MS + 1), NOW, false)).toBe(false)
    })

    it('never plays in a hidden tab, however fresh', () => {
        expect(playsOut(ago(0), NOW, true)).toBe(false)
        expect(playsOut(ago(1000), NOW, true)).toBe(false)
    })

    it('treats what arrives just after the tab comes back as backlog', () => {
        expect(playsOut(ago(1000), NOW, false, NOW - 200)).toBe(false)
        expect(playsOut(ago(1000), NOW, false, NOW - RESUME_GRACE_MS + 1)).toBe(false)
    })

    it('plays again once the tab has been back a moment', () => {
        expect(playsOut(ago(1000), NOW, false, NOW - RESUME_GRACE_MS)).toBe(true)
        expect(playsOut(ago(1000), NOW, false, null)).toBe(true)
    })

    it('plays a shot whose time it cannot read rather than dropping it', () => {
        expect(playsOut('not a date', NOW, false)).toBe(true)
    })
})
