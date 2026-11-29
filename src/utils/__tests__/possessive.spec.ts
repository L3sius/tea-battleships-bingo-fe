import { describe, expect, it } from 'vitest'
import { possessive } from '@/utils/possessive'

describe('possessive', () => {
    it('adds ’s to a name that does not end in s', () => {
        expect(possessive('Red')).toBe('Red’s')
        expect(possessive('Frostbite Tea Party')).toBe('Frostbite Tea Party’s')
    })

    it('adds only an apostrophe to a name ending in s, either case', () => {
        expect(possessive('Polar Kettle Pirates')).toBe('Polar Kettle Pirates’')
        expect(possessive('THE KETTLES')).toBe('THE KETTLES’')
    })

    it('ignores trailing spaces', () => {
        expect(possessive('Blue ')).toBe('Blue’s')
        expect(possessive('Pirates  ')).toBe('Pirates’')
    })
})
