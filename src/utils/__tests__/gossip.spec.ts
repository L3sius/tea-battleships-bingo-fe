import { describe, expect, it } from 'vitest'
import { dayLabel, gossipPieces } from '@/utils/gossip'

describe('dayLabel', () => {
    const now = new Date(2026, 11, 1, 20, 36).getTime()

    it('says today and yesterday by calendar day, not by 24 hours', () => {
        expect(dayLabel(new Date(2026, 11, 1, 0, 5).toISOString(), now)).toBe('Today')
        expect(dayLabel(new Date(2026, 10, 30, 23, 59).toISOString(), now)).toBe('Yesterday')
    })

    it('gives a short date further back', () => {
        expect(dayLabel(new Date(2026, 10, 28, 12, 0).toISOString(), now, 'en-GB')).toBe('Sat 28 Nov')
    })
})

describe('gossipPieces', () => {
    it('marks board coordinates', () => {
        expect(gossipPieces('aimed at A2, but a gust of snow sent the shot to J10')).toEqual([
            { text: 'Aimed at ', coord: false },
            { text: 'A2', coord: true },
            { text: ', but a gust of snow sent the shot to ', coord: false },
            { text: 'J10', coord: true },
        ])
    })

    it('leaves plain text whole, capitalised', () => {
        expect(gossipPieces('blew snow in Blue’s gunners’ eyes')).toEqual([{ text: 'Blew snow in Blue’s gunners’ eyes', coord: false }])
    })

    it('does not take a time or a word with digits for a coordinate', () => {
        expect(gossipPieces('until Wed 20:36').every((p) => !p.coord)).toBe(true)
        expect(gossipPieces('bought it for 15 gold').every((p) => !p.coord)).toBe(true)
    })
})
