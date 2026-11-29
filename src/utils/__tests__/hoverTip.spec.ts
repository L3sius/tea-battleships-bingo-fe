import { describe, expect, it } from 'vitest'
import { tipPosition } from '../hoverTip'

const viewport = { width: 1000, height: 800 }
const tip = { width: 200, height: 40 }

describe('tipPosition', () => {
    it('sits centred above the element', () => {
        expect(tipPosition({ left: 400, top: 300, width: 100, height: 20 }, tip, viewport)).toEqual({ left: 350, top: 252, below: false })
    })

    it('flips below when there is no room above', () => {
        expect(tipPosition({ left: 400, top: 20, width: 100, height: 20 }, tip, viewport)).toEqual({ left: 350, top: 48, below: true })
    })

    it('stays on screen at either side', () => {
        expect(tipPosition({ left: 0, top: 300, width: 40, height: 20 }, tip, viewport).left).toBe(8)
        expect(tipPosition({ left: 980, top: 300, width: 20, height: 20 }, tip, viewport).left).toBe(792)
    })
})
