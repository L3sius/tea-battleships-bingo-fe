import { describe, expect, it } from 'vitest'
import { cellTip, plainTip, type CellFacts } from '@/utils/cellTip'
import { ITEM_INFO } from '@/utils/portSarim'

const time = (iso: string) => `at ${iso}`

function facts(over: Partial<CellFacts> = {}): CellFacts {
    return {
        shot: null,
        own: null,
        decoy: null,
        wreck: false,
        shieldUntil: null,
        sonar: null,
        ownBoard: false,
        canFire: false,
        canMove: false,
        ...over,
    }
}

describe('cellTip', () => {
    it('keeps the status short and never names a team', () => {
        const shot = (result: 'hit' | 'miss' | 'sunk' | 'decoy') =>
            cellTip(facts({ shot: { result, sunkShipName: 'Carrier' } }), time)
        expect(shot('hit')).toMatchObject({ status: 'Hit', tone: 'hit' })
        expect(shot('miss')).toMatchObject({ status: 'Miss', tone: 'miss' })
        expect(shot('sunk')).toMatchObject({ status: 'Sunk: Carrier', tone: 'sunk' })
        expect(shot('decoy').status).toBe('Hit a decoy buoy')
    })

    it('reads untouched water by whose board it is', () => {
        expect(cellTip(facts(), time).status).toBe('Not fired at yet')
        expect(cellTip(facts({ ownBoard: true }), time).status).toBe('Open water')
    })

    it('puts each effect on its own row with its item icon', () => {
        const tip = cellTip(facts({ ownBoard: true, shieldUntil: 'S', sonar: { count: 2, cells: 9 } }), time)
        expect(tip.status).toBe('Open water')
        expect(tip.rows).toEqual([
            { icon: ITEM_INFO.shield.icon, text: 'Shielded until at S' },
            { icon: ITEM_INFO.sonar.icon, text: 'Sonar: 2 ship cells in the 9 around here' },
        ])
        expect(cellTip(facts({ sonar: { count: 1, cells: 6 } }), time).rows[0]!.text).toBe(
            'Sonar: 1 ship cell in the 6 around here',
        )
    })

    it('keeps effects on a cell that was fired at', () => {
        const tip = cellTip(facts({ shot: { result: 'miss', sunkShipName: null }, sonar: { count: 0, cells: 9 } }), time)
        expect(tip.status).toBe('Miss')
        expect(tip.rows).toHaveLength(1)
    })

    it('shows your own ship and decoy', () => {
        expect(cellTip(facts({ own: { name: 'Carrier', sunk: false } }), time)).toMatchObject({
            status: 'Your Carrier: afloat',
            tone: 'own',
        })
        expect(
            cellTip(facts({ own: { name: 'Carrier', sunk: false }, shot: { result: 'hit', sunkShipName: null } }), time)
                .status,
        ).toBe('Your Carrier: hit')
        expect(cellTip(facts({ own: { name: 'Dingy', sunk: true } }), time).status).toBe('Your Dingy: sunk')
        const decoy = cellTip(facts({ decoy: { hit: true, revealed: false } }), time)
        expect(decoy.status).toBe('Your decoy buoy')
        expect(decoy.rows[0]).toEqual({ icon: ITEM_INFO.decoy.icon, text: 'The enemy thinks it hit a ship' })
    })

    it('only hints at a click that would do something', () => {
        expect(cellTip(facts(), time).hint).toBeNull()
        expect(cellTip(facts({ canFire: true }), time).hint).toBe('Click to fire here')
        expect(cellTip(facts({ own: { name: 'Carrier', sunk: false }, canMove: true }), time).hint).toBe('Click to move it')
    })

    it('has a bare form for the special modes', () => {
        expect(plainTip('Shot incoming…')).toEqual({ status: 'Shot incoming…', tone: 'plain', rows: [], hint: null })
    })
})
