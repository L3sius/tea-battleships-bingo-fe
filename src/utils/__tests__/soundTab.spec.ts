import { describe, expect, it } from 'vitest'
import { pickSoundTab, type TabPresence } from '../soundTab'

const tab = (id: string, visible: boolean, focused: boolean, lookedAt: number): TabPresence => ({
    id,
    visible,
    focused,
    lookedAt,
})

describe('pickSoundTab', () => {
    it('picks a lone tab, even in the background', () => {
        expect(pickSoundTab([tab('a', false, false, 1)])).toBe('a')
        expect(pickSoundTab([])).toBeNull()
    })

    it('prefers a tab on screen to one in the background, however recent', () => {
        expect(pickSoundTab([tab('hidden', false, false, 900), tab('shown', true, false, 100)])).toBe('shown')
    })

    it('prefers the focused window among those on screen', () => {
        expect(pickSoundTab([tab('side', true, false, 900), tab('front', true, true, 100)])).toBe('front')
    })

    it('picks the one looked at last when none is on screen', () => {
        expect(pickSoundTab([tab('older', false, false, 100), tab('newer', false, false, 200)])).toBe('newer')
    })

    it('picks the one looked at last among unfocused windows on screen', () => {
        // The board on a second screen while the game has the focus.
        expect(pickSoundTab([tab('left', true, false, 300), tab('right', true, false, 200)])).toBe('left')
    })

    it('settles a tie the same way whatever order the tabs are listed in', () => {
        const a = tab('a', false, false, 100)
        const b = tab('b', false, false, 100)
        expect(pickSoundTab([a, b])).toBe('a')
        expect(pickSoundTab([b, a])).toBe('a')
    })
})
