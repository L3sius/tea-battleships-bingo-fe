import { describe, expect, it } from 'vitest'
import { decodeAnimation, decodeFramemap, decodeModel, NO_ALPHA_LABEL } from '../files'
import { frameAt, pose } from '../pose'

/** Little-endian bytes, like scripts/export-characters.mjs writes them. */
function bytes(fill: (w: { u8: (v: number) => void; u16: (v: number) => void; i16: (v: number) => void }) => void) {
    const out: number[] = []
    const u8 = (v: number) => out.push(v & 0xff)
    const u16 = (v: number) => {
        u8(v)
        u8(v >> 8)
    }
    fill({ u8, u16, i16: (v) => u16(v & 0xffff) })
    return Uint8Array.from(out).buffer
}

// Two triangles: face 0 on vertices 0-2 (label 1), face 1 on vertices 3-5 (label 2). Face 0 fades
// with alpha label 7; face 1 belongs to a part without fade groups.
const model = decodeModel(
    bytes(({ u8, u16, i16 }) => {
        u16(6)
        u16(2)
        u8(1 | 2)
        u8(0)
        for (const [x, y, z] of [
            [0, 0, 0],
            [128, 0, 0],
            [0, -128, 0],
            [0, 0, 0],
            [0, 0, 128],
            [0, -64, 0],
        ])
            i16(x!), i16(y!), i16(z!)
        for (const label of [1, 1, 1, 2, 2, 2]) u8(label)
        for (const f of [0, 1, 2, 3, 4, 5]) u16(f)
        u16(37999)
        u16(100)
        u8(144)
        u8(0)
        u8(7)
        u8(NO_ALPHA_LABEL)
    }),
)

// Entries: 0 pivot (label 1), 1 translate (label 1), 2 rotate (label 1), 3 fade (label 7).
const skeleton = decodeFramemap(
    bytes(({ u8, u16 }) => {
        u16(4)
        for (const type of [0, 1, 2, 5]) u8(type)
        for (const labels of [[1], [1], [1], [7]]) {
            u8(labels.length)
            for (const l of labels) u8(l)
        }
    }),
)

const animation = decodeAnimation(
    bytes(({ u16, i16 }) => {
        u16(871)
        u16(2)
        // Frame 0, 3 ticks: move label 1 up by 10 and fade label 7 by -20 steps (-160 alpha).
        u16(3)
        u16(2)
        u16(1), i16(0), i16(-10), i16(0)
        u16(3), i16(-20), i16(0), i16(0)
        // Frame 1, 5 ticks: fade label 7 by +40 steps (+320, clamped).
        u16(5)
        u16(1)
        u16(3), i16(40), i16(0), i16(0)
    }),
)

function posed(frameIndex: number | null) {
    const positions = new Int32Array(model.positions.length)
    const alphas = new Uint8Array(model.alphas.length)
    pose(model, skeleton, frameIndex === null ? null : animation.frames[frameIndex]!, positions, alphas)
    return { positions: [...positions], alphas: [...alphas] }
}

describe('character files', () => {
    it('decodes a model with its vertex groups, alphas and fade groups', () => {
        expect(model.groups[1]).toEqual([0, 1, 2])
        expect(model.groups[2]).toEqual([3, 4, 5])
        expect([...model.colors]).toEqual([37999, 100])
        expect([...model.alphas]).toEqual([144, 0])
        expect(model.alphaGroups[7]).toEqual([0])
        // The unlabelled face is in no fade group.
        expect(model.alphaGroups.flat()).toEqual([0])
    })

    it('decodes a model without alphas or fade groups', () => {
        const plain = decodeModel(
            bytes(({ u8, u16, i16 }) => {
                u16(3)
                u16(1)
                u8(0)
                u8(0)
                for (let i = 0; i < 9; i++) i16(i)
                for (let i = 0; i < 3; i++) u8(0)
                for (let i = 0; i < 3; i++) u16(i)
                u16(5)
            }),
        )
        expect([...plain.alphas]).toEqual([0])
        expect(plain.alphaGroups).toEqual([])
        expect([...plain.positions]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    })

    it('decodes an animation with its skeleton id and length', () => {
        expect(animation.framemap).toBe(871)
        expect(animation.ticks).toBe(8)
        expect(animation.frames[0]!.entries).toEqual([1, 3])
        expect(animation.frames[0]!.deltas).toEqual([0, -10, 0, -20, 0, 0])
    })
})

describe('pose', () => {
    it('leaves the rest pose alone without a frame', () => {
        expect(posed(null).positions).toEqual([...model.positions])
        expect(posed(null).alphas).toEqual([144, 0])
    })

    it('translates only the labelled vertices', () => {
        const { positions } = posed(0)
        expect(positions.slice(0, 9)).toEqual([0, -10, 0, 128, -10, 0, 0, -138, 0])
        expect(positions.slice(9)).toEqual([...model.positions].slice(9))
    })

    it('fades labelled faces by 8 per step, clamped, and never touches unlabelled ones', () => {
        expect(posed(0).alphas).toEqual([0, 0])
        // Fades start from the model's own alphas each frame: 144 + 320 clamps to 255.
        expect(posed(1).alphas).toEqual([255, 0])
    })

    it('rotates a quarter turn about the pivot', () => {
        const turned = decodeAnimation(
            bytes(({ u16, i16 }) => {
                u16(0)
                u16(1)
                u16(1)
                u16(2)
                // Pivot at the group's centre, then yaw a quarter turn (64 * 8 = 512 of 2048).
                u16(0), i16(0), i16(0), i16(0)
                u16(2), i16(0), i16(64), i16(0)
            }),
        )
        const positions = new Int32Array(model.positions.length)
        pose(model, skeleton, turned.frames[0]!, positions, new Uint8Array(2))
        // The centre of label 1 is (42, -42, 0); a yaw swings x into z around it and keeps y.
        expect([...positions.slice(0, 3)]).toEqual([42, 0, 42])
        expect([...positions.slice(3, 6)]).toEqual([42, 0, -86])
    })
})

describe('frameAt', () => {
    it('finds the frame a tick falls in', () => {
        expect(frameAt(animation, 0, false)).toBe(0)
        expect(frameAt(animation, 2, false)).toBe(0)
        expect(frameAt(animation, 3, false)).toBe(1)
    })

    it('wraps when looping and holds the last frame when not', () => {
        expect(frameAt(animation, 8, true)).toBe(0)
        expect(frameAt(animation, 11, true)).toBe(1)
        expect(frameAt(animation, 50, false)).toBe(1)
    })
})
