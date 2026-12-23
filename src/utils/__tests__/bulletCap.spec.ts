import { describe, expect, it } from 'vitest'
import { bulletCount, wouldLose } from '@/utils/bulletCap'

describe('bulletCount', () => {
    it('counts out of the cap while there is one', () => {
        expect(bulletCount(1, 3)).toBe('1/3 bullets')
        expect(bulletCount(1, null)).toBe('1 bullet')
        expect(bulletCount(2, undefined)).toBe('2 bullets')
    })
})

describe('wouldLose', () => {
    it('says when what is earned next does not fit', () => {
        expect(wouldLose(2, 3)).toBe(false)
        expect(wouldLose(3, 3)).toBe(true)
        expect(wouldLose(2, 3, 2)).toBe(true)
        expect(wouldLose(9, null)).toBe(false)
    })
})
