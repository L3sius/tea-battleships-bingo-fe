import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AFTER_LINE_MS, FIRE_LINES, fireCallFor, fireVoiceSrc, LONGEST_WARNING_MS } from '@/utils/fireVoice'

describe('fireCallFor', () => {
    it('gives every viewer the same call for a shot', () => {
        for (const seed of [1, 42, 123456, 987654321]) expect(fireCallFor(seed)).toEqual(fireCallFor(seed))
    })

    it('uses every line across many shots', () => {
        const heard = new Set(Array.from({ length: 500 }, (_, seed) => fireCallFor(seed).line.id))
        expect([...heard].sort()).toEqual(FIRE_LINES.map((l) => l.id).sort())
    })

    it('starts the attack just after he finishes, so each line has its own window', () => {
        for (let seed = 0; seed < 200; seed++) {
            const { line, warningMs } = fireCallFor(seed)
            expect(warningMs).toBe(line.ms + AFTER_LINE_MS)
            expect(warningMs).toBeLessThanOrEqual(LONGEST_WARNING_MS)
        }
        expect(new Set(FIRE_LINES.map((l) => l.ms)).size).toBe(FIRE_LINES.length)
    })
})

describe('FIRE_LINES', () => {
    it('has a clip for every line, with FIRE! inside it', () => {
        for (const line of FIRE_LINES) {
            expect(existsSync(path.resolve('public', `.${fireVoiceSrc(line)}`))).toBe(true)
            if (line.fireAtMs !== null) expect(line.fireAtMs).toBeLessThan(line.ms)
        }
    })
})
