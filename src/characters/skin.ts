// Poses a model by a skeletal (maya) animation, the newer kind the game moves its recent bosses
// with: each vertex goes where a weighted mix of a few bones' matrices takes it, as the client's
// (and osrscachereader's) loadMayaAnimation does it. The frames come baked a couple of client
// ticks apart (scripts/export-characters.mjs); between two, the matrices are blended.
import type { Model, SkeletalAnimation, Skin } from './files'

/**
 * Where `ticks` falls among the frames: the two either side and how far from the first to the
 * second. Looping wraps round to the first frame; otherwise it holds the last once it's over.
 */
export function skeletalFrameAt(
    animation: SkeletalAnimation,
    ticks: number,
    loop: boolean,
): { from: number; to: number; blend: number } {
    const count = animation.frameCount
    if (count <= 1) return { from: 0, to: 0, blend: 0 }
    let at = Math.max(0, ticks) / animation.step
    if (loop) at %= count
    else if (at >= count - 1) return { from: count - 1, to: count - 1, blend: 0 }
    const from = Math.floor(at)
    return { from, to: loop ? (from + 1) % count : from + 1, blend: at - from }
}

/**
 * Writes `model` posed `ticks` into `animation` into `positions` (game space, sized like the
 * model's). `scratch` holds the blended bone matrices, 12 numbers a bone, so a pose allocates
 * nothing.
 */
export function skinPose(
    model: Model,
    skin: Skin,
    animation: SkeletalAnimation,
    ticks: number,
    loop: boolean,
    positions: Int32Array,
    scratch: Float32Array = new Float32Array(animation.boneCount * 12),
): void {
    const { from, to, blend } = skeletalFrameAt(animation, ticks, loop)
    const size = animation.boneCount * 12
    const a = from * size
    const b = to * size
    const m = animation.matrices
    for (let i = 0; i < size; i++) scratch[i] = m[a + i]! + (m[b + i]! - m[a + i]!) * blend

    const rest = model.positions
    const vertexCount = rest.length / 3
    for (let v = 0; v < vertexCount; v++) {
        const i = v * 3
        const start = skin.starts[v] ?? 0
        const end = skin.starts[v + 1] ?? start
        if (end === start) {
            positions[i] = rest[i]!
            positions[i + 1] = rest[i + 1]!
            positions[i + 2] = rest[i + 2]!
            continue
        }
        // The bones' matrices, each by its weight, summed into one.
        let m0 = 0, m1 = 0, m2 = 0, m4 = 0, m5 = 0, m6 = 0, m8 = 0, m9 = 0, m10 = 0, m12 = 0, m13 = 0, m14 = 0
        for (let k = start; k < end; k++) {
            const bone = skin.bones[k]!
            if (bone >= animation.boneCount) continue
            const w = skin.weights[k]!
            const at = bone * 12
            m0 += scratch[at]! * w
            m1 += scratch[at + 1]! * w
            m2 += scratch[at + 2]! * w
            m4 += scratch[at + 3]! * w
            m5 += scratch[at + 4]! * w
            m6 += scratch[at + 5]! * w
            m8 += scratch[at + 6]! * w
            m9 += scratch[at + 7]! * w
            m10 += scratch[at + 8]! * w
            m12 += scratch[at + 9]! * w
            m13 += scratch[at + 10]! * w
            m14 += scratch[at + 11]! * w
        }
        // The matrices work with y up; the game's y points down.
        const x = rest[i]!
        const y = -rest[i + 1]!
        const z = rest[i + 2]!
        positions[i] = Math.round(m0 * x + m4 * y + m8 * z + m12)
        positions[i + 1] = -Math.round(m1 * x + m5 * y + m9 * z + m13)
        positions[i + 2] = Math.round(m2 * x + m6 * y + m10 * z + m14)
    }
}
