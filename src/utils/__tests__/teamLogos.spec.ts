import { describe, expect, it } from 'vitest'
import { teamLogo } from '@/utils/teamLogos'

describe('teamLogo', () => {
    it('finds a team’s logo by its name, in any case', () => {
        expect(teamLogo('Morgasm')).toBe('/images/teams/morgasm.webp')
        expect(teamLogo('CUMPLEXERS')).toBe('/images/teams/cumplexers.webp')
    })

    it('ignores spaces around the name', () => {
        expect(teamLogo('  Morgasm ')).toBe('/images/teams/morgasm.webp')
    })

    it('has none for any other team', () => {
        expect(teamLogo('Team A')).toBeNull()
        expect(teamLogo('')).toBeNull()
        expect(teamLogo(undefined)).toBeNull()
    })
})
