import { describe, expect, it } from 'vitest'
import { overheadX } from '../overhead'

describe('overheadX', () => {
    it('leaves a line that fits where it is', () => {
        expect(overheadX(500, 'Wakey wakey!', 1000)).toBe(500)
    })

    it('pulls a line in from either edge so all of it shows', () => {
        const text = 'That one is all yours!'
        const half = text.length * 4 + 6
        expect(overheadX(10, text, 1000)).toBe(half)
        expect(overheadX(995, text, 1000)).toBe(1000 - half)
    })
})
