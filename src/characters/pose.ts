// Poses a model like the game client's Model.transform, in the client's integer maths so poses
// match the game exactly. Ported from tea-hub's js/members.js (itself from tea-tweetea-fe), plus
// the fading transform (type 5) that spell effects use.
import type { Animation, Framemap, AnimationFrame, Model } from './files'

/** The game runs on 20 ms client ticks; frame lengths are counted in them. */
export const TICK_MS = 20

const SINE = new Int32Array(2048)
const COSINE = new Int32Array(2048)
for (let s = 0; s < 2048; s++) {
    SINE[s] = Math.trunc(65536 * Math.sin((s * Math.PI) / 1024))
    COSINE[s] = Math.trunc(65536 * Math.cos((s * Math.PI) / 1024))
}

interface Origin {
    x: number
    y: number
    z: number
}

/**
 * Writes `frame` of an animation applied to `model` into `positions` and `alphas` (sized like the
 * model's). With no frame, the model's rest pose.
 */
export function pose(
    model: Model,
    skeleton: Framemap | null,
    frame: AnimationFrame | null,
    positions: Int32Array,
    alphas: Uint8Array,
): void {
    positions.set(model.positions)
    alphas.set(model.alphas)
    if (!skeleton || !frame) return
    const origin: Origin = { x: 0, y: 0, z: 0 }
    for (let t = 0; t < frame.entries.length; t++) {
        const entry = frame.entries[t]!
        const labels = skeleton.groups[entry]
        const type = skeleton.types[entry]
        if (!labels || type === undefined) continue
        const dx = frame.deltas[t * 3]!
        const dy = frame.deltas[t * 3 + 1]!
        const dz = frame.deltas[t * 3 + 2]!
        if (type === 5) fade(model, alphas, labels, dx)
        else transform(model.groups, positions, type, labels, dx, dy, dz, origin)
    }
}

/** The client's fade: each labelled face's transparency moves by 8 per step, clamped to 0..255. */
function fade(model: Model, alphas: Uint8Array, labels: number[], dx: number) {
    for (const label of labels) {
        for (const face of model.alphaGroups[label] ?? []) {
            alphas[face] = Math.max(0, Math.min(255, alphas[face]! + dx * 8))
        }
    }
}

function transform(
    groups: number[][],
    v: Int32Array,
    type: number,
    labels: number[],
    dx: number,
    dy: number,
    dz: number,
    origin: Origin,
) {
    if (type === 0) {
        // The pivot for the rotations and scales that follow: the groups' centre, offset by d.
        let count = 0
        let x = 0
        let y = 0
        let z = 0
        for (const label of labels) {
            for (const vertex of groups[label] ?? []) {
                const i = vertex * 3
                x += v[i]!
                y += v[i + 1]!
                z += v[i + 2]!
                count++
            }
        }
        origin.x = count ? dx + Math.trunc(x / count) : dx
        origin.y = count ? dy + Math.trunc(y / count) : dy
        origin.z = count ? dz + Math.trunc(z / count) : dz
        return
    }
    for (const label of labels) {
        for (const vertex of groups[label] ?? []) {
            const i = vertex * 3
            if (type === 1) {
                v[i] = v[i]! + dx
                v[i + 1] = v[i + 1]! + dy
                v[i + 2] = v[i + 2]! + dz
            } else if (type === 2) {
                rotate(v, i, dx, dy, dz, origin)
            } else if (type === 3) {
                v[i] = Math.trunc(((v[i]! - origin.x) * dx) / 128) + origin.x
                v[i + 1] = Math.trunc(((v[i + 1]! - origin.y) * dy) / 128) + origin.y
                v[i + 2] = Math.trunc(((v[i + 2]! - origin.z) * dz) / 128) + origin.z
            }
        }
    }
}

/** Roll (z), then pitch (x), then yaw (y), in 2048ths of a turn. */
function rotate(v: Int32Array, i: number, dx: number, dy: number, dz: number, origin: Origin) {
    let x = v[i]! - origin.x
    let y = v[i + 1]! - origin.y
    let z = v[i + 2]! - origin.z
    const pitch = (dx & 255) * 8
    const yaw = (dy & 255) * 8
    const roll = (dz & 255) * 8
    let n: number
    if (roll) {
        n = (SINE[roll]! * y + COSINE[roll]! * x) >> 16
        y = (COSINE[roll]! * y - SINE[roll]! * x) >> 16
        x = n
    }
    if (pitch) {
        n = (COSINE[pitch]! * y - SINE[pitch]! * z) >> 16
        z = (SINE[pitch]! * y + COSINE[pitch]! * z) >> 16
        y = n
    }
    if (yaw) {
        n = (SINE[yaw]! * z + COSINE[yaw]! * x) >> 16
        z = (COSINE[yaw]! * z - SINE[yaw]! * x) >> 16
        x = n
    }
    v[i] = x + origin.x
    v[i + 1] = y + origin.y
    v[i + 2] = z + origin.z
}

/**
 * The frame index `ticks` into an animation. Looping wraps around; otherwise it holds the last
 * frame once the animation is over.
 */
export function frameAt(animation: Animation, ticks: number, loop: boolean): number {
    if (!animation.frames.length) return 0
    if (!loop && ticks >= animation.ticks) return animation.frames.length - 1
    let t = loop && animation.ticks > 0 ? ticks % animation.ticks : Math.max(0, ticks)
    for (let i = 0; i < animation.frames.length; i++) {
        t -= animation.frames[i]!.ticks
        if (t < 0) return i
    }
    return animation.frames.length - 1
}

/**
 * Where an effect meets the ground over a whole animation, in game units (x east, z as the model
 * has it): the middle of its shown corners within `band` of ground level, or of everything it
 * shows if nothing comes near the ground. The game's spell models aren't all centred on their
 * tile; this is the point to put on the target so they strike its middle.
 */
export function groundCrossing(
    model: Model,
    skeleton: Framemap,
    frames: AnimationFrame[],
    band = 25,
): { x: number; z: number } {
    const positions = new Int32Array(model.positions.length)
    const alphas = new Uint8Array(model.colors.length)
    const near = { x: 0, z: 0, n: 0 }
    const all = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
    for (const frame of frames) {
        pose(model, skeleton, frame, positions, alphas)
        for (let face = 0; face < alphas.length; face++) {
            // Faded all but out: not shown.
            if (alphas[face]! >= 250) continue
            for (let corner = 0; corner < 3; corner++) {
                const v = model.faces[face * 3 + corner]! * 3
                const x = positions[v]!
                const z = positions[v + 2]!
                all.minX = Math.min(all.minX, x)
                all.maxX = Math.max(all.maxX, x)
                all.minZ = Math.min(all.minZ, z)
                all.maxZ = Math.max(all.maxZ, z)
                if (Math.abs(positions[v + 1]!) < band) {
                    near.x += x
                    near.z += z
                    near.n++
                }
            }
        }
    }
    if (near.n) return { x: near.x / near.n, z: near.z / near.n }
    if (all.minX > all.maxX) return { x: 0, z: 0 }
    return { x: (all.minX + all.maxX) / 2, z: (all.minZ + all.maxZ) / 2 }
}
