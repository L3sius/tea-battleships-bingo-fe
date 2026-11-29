import { describe, expect, it } from 'vitest'
import { timeLeft } from '../timeLeft'

const now = Date.parse('2026-11-29T12:00:00Z')
const at = (mins: number) => new Date(now + mins * 60_000).toISOString()

describe('timeLeft', () => {
    it('says minutes in the last hour, and flags it as soon', () => {
        expect(timeLeft(at(45), now)).toEqual({ text: '45m', soon: true })
        expect(timeLeft(at(0.2), now)).toEqual({ text: '1m', soon: true })
    })

    it('says hours and minutes under a day', () => {
        expect(timeLeft(at(11 * 60 + 20), now)).toEqual({ text: '11h 20m', soon: false })
        expect(timeLeft(at(3 * 60), now)).toEqual({ text: '3h', soon: false })
    })

    it('says days and hours beyond a day', () => {
        expect(timeLeft(at(27 * 60 + 5), now)).toEqual({ text: '1d 3h', soon: false })
        expect(timeLeft(at(48 * 60), now)).toEqual({ text: '2d', soon: false })
    })

    it('handles the end and bad input', () => {
        expect(timeLeft(at(-5), now)).toEqual({ text: 'ending', soon: true })
        expect(timeLeft('not a date', now)).toBeNull()
    })
})
