import { describe as group, expect, it } from 'vitest'
import type { ActivityItem } from '@/api/types'
import { compactLine, describe, feedEntries, rewardText, withFeedItem, type TeamCompletion } from '@/utils/feedEntries'

group('describe', () => {
    it('lists loot with its source and total value', () => {
        expect(
            describe({
                kind: 'loot',
                source: 'Zulrah',
                items: [
                    { name: "Zulrah's scales", quantity: 200, priceEach: 150 },
                    { name: 'Tanzanite fang', quantity: 1, priceEach: 1_500_000 },
                ],
            }),
        ).toEqual({
            icon: '◆',
            tone: 'loot',
            text: "got 200× Zulrah's scales, Tanzanite fang from Zulrah",
            detail: '1.5M gp',
        })
    })

    it('shortens long drops and leaves out a worthless value', () => {
        const items = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, quantity: 1, priceEach: 0 }))
        expect(describe({ kind: 'loot', source: 'Barrows', items })).toMatchObject({
            text: 'got A, B, C +2 more from Barrows',
            detail: null,
        })
    })

    it('shows a timed kill as minutes and seconds', () => {
        expect(describe({ kind: 'kill_count', boss: 'TzTok-Jad', seconds: 1560, lap: false }).detail).toBe('26:00')
        expect(describe({ kind: 'kill_count', boss: 'Vorkath', seconds: null, lap: false }).detail).toBeNull()
    })

    it('says an agility lap was run, not killed', () => {
        expect(describe({ kind: 'kill_count', boss: 'Ardougne Rooftop', seconds: null, lap: true }).text).toBe(
            'ran a lap of Ardougne Rooftop',
        )
    })

    it('names the killer of a death when Dink knows it', () => {
        expect(describe({ kind: 'death', killer: 'Vorkath', pvp: false }).text).toBe('was killed by Vorkath')
        expect(describe({ kind: 'death', killer: null, pvp: false }).text).toBe('died')
    })
})

group('compactLine', () => {
    it('splits a drop into the item and where it came from', () => {
        const items = [{ name: 'Zenyte shard', quantity: 1, priceEach: 1_500_000 }]
        expect(compactLine({ kind: 'loot', source: 'Demonic gorilla', items })).toEqual({
            what: 'Zenyte shard',
            where: 'Demonic gorilla',
        })
    })

    it('keeps each other kind of event to a few words, with no place', () => {
        expect(compactLine({ kind: 'combat_achievement', task: 'Perfect Olm (Solo)' })).toEqual({ what: 'CA: Perfect Olm (Solo)', where: null })
        expect(compactLine({ kind: 'death', killer: "Vet'ion", pvp: false }).what).toBe("killed by Vet'ion")
        expect(compactLine({ kind: 'death', killer: null, pvp: false }).what).toBe('died')
        expect(compactLine({ kind: 'kill_count', boss: 'Vorkath', seconds: null, lap: false }).what).toBe('Vorkath kill')
    })

    it('calls an agility lap a lap, not a kill', () => {
        expect(compactLine({ kind: 'kill_count', boss: 'Ardougne Rooftop', seconds: null, lap: true }).what).toBe('Ardougne Rooftop lap')
    })
})

group('feedEntries', () => {
    const activity: ActivityItem = {
        id: 7,
        at: '2027-01-01T11:00:00Z',
        team: 1,
        rsn: 'Alice',
        member: 'Alice',
        observation: { kind: 'pet', name: 'Olmlet' },
        counted: true,
    }
    const completion: TeamCompletion = { team: 0, task: 'raid-pet', name: 'Raid Pet', by: 'Bob', at: '2027-01-01T11:00:01Z', bullets: 1, plundered: 0 }

    it('merges every team’s activity and completed tasks newest first', () => {
        const entries = feedEntries([activity], [completion])
        expect(entries.map((e) => e.key)).toEqual(['task:0:raid-pet', 'act:7'])
        expect(entries.map((e) => e.team)).toEqual([0, 1])
    })

    it('keeps two teams completing the same task apart', () => {
        const entries = feedEntries([], [completion, { ...completion, team: 1 }])
        expect(new Set(entries.map((e) => e.key)).size).toBe(2)
    })
})

group('rewardText', () => {
    it('says what a completion actually paid', () => {
        expect(rewardText({ bullets: 1, plundered: 0 })).toBe('+1 bullet')
        expect(rewardText({ bullets: 2, plundered: 0 })).toBe('+2 bullets')
        expect(rewardText({ bullets: 0, plundered: 1 })).toBe('plundered')
        expect(rewardText({ bullets: 1, plundered: 1 })).toBe('+1 bullet, 1 plundered')
        expect(rewardText({ bullets: 0, plundered: 0, lost: 1 })).toBe('bullet lost')
        expect(rewardText({ bullets: 1, plundered: 0, lost: 1 })).toBe('+1 bullet, 1 lost')
        expect(rewardText({ bullets: 0, plundered: 1, lost: 1 })).toBe('1 plundered, 1 lost')
    })
})

group('withFeedItem', () => {
    const item = (id: number) => ({ id }) as ActivityItem
    const ids = (items: ActivityItem[]) => items.map((i) => i.id)

    it('puts a pushed item in id order, newest first', () => {
        expect(ids(withFeedItem([item(9), item(5)], item(12), 10))).toEqual([12, 9, 5])
        expect(ids(withFeedItem([item(9), item(5)], item(7), 10))).toEqual([9, 7, 5])
        expect(ids(withFeedItem([item(9), item(5)], item(2), 10))).toEqual([9, 5, 2])
    })

    it('skips an item it already has, and keeps to the limit', () => {
        const items = [item(9), item(5)]
        expect(withFeedItem(items, item(5), 10)).toBe(items)
        expect(ids(withFeedItem(items, item(12), 2))).toEqual([12, 9])
    })
})
