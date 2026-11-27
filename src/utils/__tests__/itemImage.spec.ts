import { describe, expect, it } from 'vitest'
import { localItemImagePath, wikiImageUrl } from '@/utils/itemImage'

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
})
