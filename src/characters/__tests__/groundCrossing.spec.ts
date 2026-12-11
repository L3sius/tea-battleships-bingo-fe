import { describe, expect, it } from 'vitest'
import type { AnimationFrame, Model } from '../files'
import { groundCrossing } from '../pose'

/** Triangles given as corners in game space (y down), each face its own three vertices. */
function modelOf(triangles: number[][][], alphas: number[] = []): Model {
    const positions = new Int32Array(triangles.flat(2))
    const faceCount = triangles.length
    return {
        positions,
        faces: Uint16Array.from({ length: faceCount * 3 }, (_, i) => i),
        colors: new Uint16Array(faceCount),
        alphas: Uint8Array.from({ length: faceCount }, (_, i) => alphas[i] ?? 0),
        groups: [],
        alphaGroups: [],
    }
}

const still: AnimationFrame[] = [{ ticks: 1, entries: [], deltas: [] }]
const skeleton = { types: [], groups: [] }

describe('groundCrossing', () => {
    it('is the middle of the corners at ground level, wherever the rest of the model reaches', () => {
        // A bolt slanting down from the sky to strike at (40, 10): only its tip is near the ground.
        const bolt = modelOf([
            [
                [-200, -400, 0],
                [-180, -400, 0],
                [40, 10, 10],
            ],
            [
                [40, 10, 10],
                [40, -10, 10],
                [-190, -390, 0],
            ],
        ])
        const at = groundCrossing(bolt, skeleton, still)
        expect(at.x).toBeCloseTo(40)
        expect(at.z).toBeCloseTo(10)
    })

    it('ignores faces that are hidden', () => {
        const model = modelOf(
            [
                [
                    [100, 0, 0],
                    [110, 0, 0],
                    [100, 0, 10],
                ],
                [
                    [-500, 0, 0],
                    [-510, 0, 0],
                    [-500, 0, 10],
                ],
            ],
            [0, 255],
        )
        expect(groundCrossing(model, skeleton, still).x).toBeCloseTo(310 / 3)
    })

    it('falls back to the middle of everything shown when nothing comes near the ground', () => {
        const floating = modelOf([
            [
                [0, -300, 0],
                [100, -300, 0],
                [0, -300, 60],
            ],
        ])
        expect(groundCrossing(floating, skeleton, still)).toEqual({ x: 50, z: 30 })
    })
})
