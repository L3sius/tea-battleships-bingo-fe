import { describe, expect, it } from 'vitest'
import type { TaskPart } from '@/api/types'
import { localItemImagePath, partIcon, partItems, wikiImageUrl } from '@/utils/itemImage'

const part = (over: Partial<TaskPart>): TaskPart => ({
    name: 'Dragon limbs',
    kind: 'item',
    sources: null,
    count: 0,
    need: null,
    icon: null,
    items: null,
    ...over,
})
const HERBI = 'https://oldschool.runescape.wiki/images/Herbi.png'

describe('partIcon', () => {
    it('uses the icon a compound part brings', () => {
        const casket = part({ name: 'Master casket in the right place', kind: 'part', icon: 'casket.png' })
        expect(partIcon(casket, { icon: HERBI, parts: [casket, part({})] })).toBe('casket.png')
    })

    it('finds items and pets by name', () => {
        expect(partIcon(part({}), { icon: null, parts: [] })).toBe(wikiImageUrl('Dragon limbs'))
        expect(partIcon(part({ name: 'Noon', kind: 'pet' }), { icon: null, parts: [] })).toBe(wikiImageUrl('Noon'))
    })

    it('lists the items under a compound part, without variants or a lone item', () => {
        const weapons = ["Craw's bow (u)", "Thammaron's sceptre (u)", "Viggora's chainmace (u)"]
        expect(partItems(part({ kind: 'option', items: weapons }))).toEqual(weapons)
        expect(partItems(part({ kind: 'part', items: ['Granite hammer', 'Noon'] }))).toEqual(['Granite hammer', 'Noon'])
        expect(partItems(part({ kind: 'part', items: ['Horn of Plenty', 'Horn of Plenty (empty)'] }))).toEqual([])
        expect(partItems(part({ kind: 'part', items: ['Steel ring'] }))).toEqual([])
        expect(partItems(part({ kind: 'part', items: null }))).toEqual([])
    })

    it("borrows the task's icon only when the task is that one part", () => {
        const boss = part({ name: 'Herbiboar', kind: 'boss' })
        expect(partIcon(boss, { icon: HERBI, parts: [boss] })).toBe(HERBI)
        expect(partIcon(boss, { icon: HERBI, parts: [boss, part({ name: 'Vorkath', kind: 'boss' })] })).toBeNull()
    })
})

describe('wikiImageUrl', () => {
    it('turns an item name into its wiki file', () => {
        expect(wikiImageUrl('Odium shard 1')).toBe('https://oldschool.runescape.wiki/images/Odium_shard_1.png')
        expect(wikiImageUrl("Vorkath's head")).toBe("https://oldschool.runescape.wiki/images/Vorkath's_head.png")
        expect(wikiImageUrl('Clue scroll (easy)')).toBe('https://oldschool.runescape.wiki/images/Clue_scroll_(easy).png')
    })

    it('maps onto the same local mirror file as a task icon', () => {
        expect(localItemImagePath(wikiImageUrl('Coin pouch (man & woman)'))).toBe(
            '/images/items/Coin_pouch_(man_&_woman).png',
        )
    })

    it("finds a mirrored file whatever the name's capitals", () => {
        // The game reports "Baby mole"; the mirror has it as Baby_Mole.png.
        expect(localItemImagePath(wikiImageUrl('Baby mole'))).toBe('/images/items/Baby_Mole.png')
    })
})
