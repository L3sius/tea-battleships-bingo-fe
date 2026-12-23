import { describe, expect, it } from 'vitest'
import type { ShopItemKey } from '@/api/types'
import { powerUpRules, rulesFor } from '@/utils/powerUpRules'

const ALL: ShopItemKey[] = [
    'sonar', 'shield', 'decoy', 'barrage', 'frozen_powder', 'snow_blind', 'plunder',
    'double_down', 'lifeboat', 'whiteout', 'sabotage',
]

describe('powerUpRules', () => {
    it('lists nothing for an event with no shop', () => {
        expect(powerUpRules([])).toEqual([])
    })

    it('only names items the event sells', () => {
        const rules = powerUpRules(['barrage', 'plunder'])
        expect(rules.map((r) => r.lead)).toEqual(['barrage', 'plunder'])
        expect(rules.every((r) => r.about.every((k) => k === 'barrage' || k === 'plunder'))).toBe(true)
        expect(rules[0]!.text).not.toContain('Frozen Powder')
        expect(rules[1]!.text).not.toContain('Double Down')
    })

    it('explains the bullet cap only when there is one', () => {
        expect(powerUpRules(ALL, 3).filter((r) => r.text.includes('3 bullets')).map((r) => r.lead)).toEqual(['plunder', 'double_down'])
        expect(powerUpRules(ALL, null)).toEqual(powerUpRules(ALL))
    })

    it('every rule is about its lead item', () => {
        for (const r of powerUpRules(ALL)) expect(r.about).toContain(r.lead)
    })
})

describe('rulesFor', () => {
    const rules = powerUpRules(ALL)

    it('gives a card every rule that names its item, not just the ones it leads', () => {
        const snow = rulesFor('snow_blind', rules).map((r) => r.lead)
        expect(snow).toEqual(['frozen_powder', 'snow_blind', 'barrage'])
        expect(rulesFor('double_down', rules).map((r) => r.lead)).toEqual(['plunder'])
        expect(rulesFor('decoy', rules).map((r) => r.lead)).toEqual(['snow_blind', 'sonar'])
    })

    it('gives every item on a full shop at least one rule', () => {
        for (const k of ALL) expect(rulesFor(k, rules).length).toBeGreaterThan(0)
    })
})
