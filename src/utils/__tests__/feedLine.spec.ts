import { describe, expect, it } from 'vitest'
import { parseFeedLine, type FeedSeg } from '@/utils/feedLine'

// Lines below are in the exact shape the backend writes them.
const parse = (line: string, ok = true) => parseFeedLine(line, ok)
const ofType = (segs: FeedSeg[], t: FeedSeg['t']) => segs.filter((s) => s.t === t)

describe('parseFeedLine', () => {
    it('reads a loot drop, folding repeated items into one row', () => {
        const { kind, segs } = parse('Zezima (Tea) looted Bird nest, Bird nest x2, Coins x500 from Vorkath')
        expect(kind).toBe('loot')
        expect(segs[0]).toEqual({ t: 'player', v: 'Zezima', team: 'Tea' })
        expect(ofType(segs, 'loot')[0]?.items).toEqual([
            { name: 'Bird nest', qty: 3 },
            { name: 'Coins', qty: 500 },
        ])
        expect(ofType(segs, 'boss')[0]?.v).toBe('Vorkath')
    })

    it('tags a drop that matched no tile', () => {
        const { segs } = parse('Zezima (Tea) looted Bones from Goblin - no tile matched')
        expect(ofType(segs, 'outcome').map((s) => s.v)).toEqual(['no tile'])
    })

    it('reads a kill count with a time', () => {
        const { kind, segs } = parse('Woox (Chickens) killed Zulrah (KC 512, 54.6s)')
        expect(kind).toBe('kill')
        expect(ofType(segs, 'boss')[0]).toMatchObject({ v: 'Zulrah', meta: 'Kill count 512 · 54.6s' })
    })

    it('tells a gamble that rolled a pet apart from a pet drop', () => {
        expect(parse('Woox (Chickens) gambled 120 and got Pet penance queen').kind).toBe('loot')
        expect(parse('Woox (Chickens) got the Vorki pet!').kind).toBe('pet')
    })

    it('reads a tile completion with its triggering drop', () => {
        const { kind, segs } = parse('[Zezima (Tea)] completed C4: Dragon axe - looted Dragon axe from Dagannoth Rex')
        expect(kind).toBe('completion')
        expect(ofType(segs, 'coord')[0]?.v).toBe('C4')
        expect(ofType(segs, 'emph')[0]?.v).toBe('Dragon axe')
        expect(ofType(segs, 'boss')[0]?.v).toBe('Dagannoth Rex')
    })

    it('reads tile progress', () => {
        const { kind, segs } = parse('[Zezima (Tea)] J10 progress 3/5')
        expect(kind).toBe('progress')
        expect(ofType(segs, 'outcome')[0]?.v).toBe('3/5')
    })

    it('reads shots, sinks and the win', () => {
        expect(parse("Tea fired at B7 on Chickens's board... miss!").kind).toBe('shot-miss')
        expect(parse("Tea fired at B7 on Chickens's board... HIT!").kind).toBe('shot-hit')
        expect(parse("Tea fired at B7 and SANK Chickens's cargo_ship_1!").kind).toBe('shot-sunk')
        expect(parse('Tea has sunk the entire enemy fleet. Tea WINS!').kind).toBe('win')
    })

    it('falls back to plain text for a line it does not know', () => {
        expect(parse('Something brand new happened', true)).toEqual({
            kind: 'plain',
            segs: [{ t: 'text', v: 'Something brand new happened' }],
        })
        expect(parse('Something went wrong', false).kind).toBe('system')
    })
})
