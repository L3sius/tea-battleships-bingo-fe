import { describe, expect, it } from 'vitest'
import { isNewVersion, parseVersion } from '@/utils/appVersion'

describe('appVersion', () => {
    it('reads the version out of version.json', () => {
        expect(parseVersion({ version: ' 53b93dc ' })).toBe('53b93dc')
        expect(parseVersion({ version: '' })).toBeNull()
        expect(parseVersion({ version: 3 })).toBeNull()
        expect(parseVersion(null)).toBeNull()
        expect(parseVersion('<!doctype html>')).toBeNull()
    })

    it('only calls a different, known deploy new', () => {
        expect(isNewVersion('53b93dc', 'cd4f8dc')).toBe(true)
        expect(isNewVersion('53b93dc', '53b93dc')).toBe(false)
        expect(isNewVersion('53b93dc', null)).toBe(false)
        expect(isNewVersion('', 'cd4f8dc')).toBe(false)
    })
})
