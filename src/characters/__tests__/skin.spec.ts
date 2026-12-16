import { describe, expect, it } from 'vitest'
import { decodeSkeletal, decodeSkin, SKELETAL_ROTATION, SKELETAL_TRANSLATION, type Model, type SkeletalAnimation, type Skin } from '../files'
import { skeletalFrameAt, skinPose } from '../skin'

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

/** A 3x4 bone matrix as the export stores it: the rotation's columns, then the translation. */
type Bone = { rotation: number[]; translation: [number, number, number] }
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const still: Bone = { rotation: IDENTITY, translation: [0, 0, 0] }
const moved = (x: number, y: number, z: number): Bone => ({ rotation: IDENTITY, translation: [x, y, z] })
// A quarter turn about the (y up) vertical: x goes to -z, z to x.
const turned: Bone = { rotation: [0, 0, -1, 0, 1, 0, 1, 0, 0], translation: [0, 0, 0] }

function animationOf(frames: Bone[][], step = 2): SkeletalAnimation {
    const matrices = frames.flatMap((bones) => bones.flatMap((b) => [...b.rotation, ...b.translation]))
    return { boneCount: frames[0]!.length, frameCount: frames.length, step, matrices: Float32Array.from(matrices) }
}

function skinOf(vertices: [number, number][][]): Skin {
    const starts = [0]
    for (const bones of vertices) starts.push(starts.at(-1)! + bones.length)
    return {
        starts: Uint32Array.from(starts),
        bones: Uint8Array.from(vertices.flat().map(([bone]) => bone)),
        weights: Float32Array.from(vertices.flat().map(([, weight]) => weight)),
    }
}

/** Vertices in game space (y down); the faces don't matter to posing. */
function modelOf(vertices: [number, number, number][]): Model {
    return {
        positions: Int32Array.from(vertices.flat()),
        faces: new Uint16Array(0),
        colors: new Uint16Array(0),
        alphas: new Uint8Array(0),
        groups: [],
        alphaGroups: [],
    }
}

function posed(model: Model, skin: Skin, animation: SkeletalAnimation, ticks: number, loop = false) {
    const out = new Int32Array(model.positions.length)
    skinPose(model, skin, animation, ticks, loop, out)
    return Array.from(out)
}

describe('decodeSkin', () => {
    it('reads each vertex its bones and weights, a vertex with none left out', () => {
        const skin = decodeSkin(
            bytes(({ u8 }) => {
                u8(2), u8(3), u8(255), u8(7), u8(51)
                u8(0)
                u8(1), u8(1), u8(102)
            }),
        )
        expect(Array.from(skin.starts)).toEqual([0, 2, 2, 3])
        expect(Array.from(skin.bones)).toEqual([3, 7, 1])
        expect(Array.from(skin.weights).map((w) => +w.toFixed(2))).toEqual([1, 0.2, 0.4])
    })
})

describe('decodeSkeletal', () => {
    it('reads the bone matrices back out of their i16s', () => {
        const animation = decodeSkeletal(
            bytes(({ u8, u16, i16 }) => {
                u16(1), u16(1), u8(2), u8(0)
                for (const v of [0, 0, -1, 0, 1, 0, 1, 0, 0]) i16(v * SKELETAL_ROTATION)
                for (const v of [10, -20.5, 300]) i16(v * SKELETAL_TRANSLATION)
            }),
        )
        expect(animation).toMatchObject({ boneCount: 1, frameCount: 1, step: 2 })
        expect(Array.from(animation.matrices)).toEqual([0, 0, -1, 0, 1, 0, 1, 0, 0, 10, -20.5, 300])
    })
})

describe('skeletalFrameAt', () => {
    const animation = animationOf([[still], [still], [still]], 2)

    it('blends between the frames either side', () => {
        expect(skeletalFrameAt(animation, 3, false)).toEqual({ from: 1, to: 2, blend: 0.5 })
    })

    it('holds the last frame once it is over, unless it loops', () => {
        expect(skeletalFrameAt(animation, 40, false)).toEqual({ from: 2, to: 2, blend: 0 })
        // Six ticks of three frames: tick 5 is halfway from the last back to the first.
        expect(skeletalFrameAt(animation, 5, true)).toEqual({ from: 2, to: 0, blend: 0.5 })
    })
})

describe('skinPose', () => {
    const model = modelOf([
        [10, -100, 0],
        [0, -50, 20],
    ])

    it('moves each vertex by its bone, in game space with y down', () => {
        const skin = skinOf([[[0, 1]], [[1, 1]]])
        const animation = animationOf([[moved(5, 30, 0), turned]])
        // Bone 0 lifts the first vertex 30 up (y down: -30); bone 1 turns the second a quarter.
        expect(posed(model, skin, animation, 0)).toEqual([15, -130, 0, 20, -50, 0])
    })

    it('mixes a vertex between its bones by their weights', () => {
        const skin = skinOf([[[0, 0.5], [1, 0.5]], []])
        const animation = animationOf([[moved(0, 0, 0), moved(40, 0, 0)]])
        expect(posed(model, skin, animation, 0).slice(0, 3)).toEqual([30, -100, 0])
    })

    it('leaves a vertex with no bones where it is', () => {
        const skin = skinOf([[], [[0, 1]]])
        const animation = animationOf([[moved(1000, 1000, 1000)]])
        expect(posed(model, skin, animation, 0).slice(0, 3)).toEqual([10, -100, 0])
    })

    it('blends the bones between frames', () => {
        const skin = skinOf([[[0, 1]], [[0, 1]]])
        const animation = animationOf([[still], [moved(0, 0, 100)]], 4)
        expect(posed(model, skin, animation, 1)).toEqual([10, -100, 25, 0, -50, 45])
    })
})
