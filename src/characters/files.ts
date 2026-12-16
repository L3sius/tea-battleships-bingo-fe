// The files scripts/export-characters.mjs writes into public/characters/, decoded. Layouts are
// documented beside the encoders there; everything is little-endian.

/** A merged model in game space: y points down and a tile is 128 units. */
export interface Model {
    positions: Int32Array
    faces: Uint16Array
    /** 16-bit HSL per face. */
    colors: Uint16Array
    /** Per face: 0 opaque, 255 hidden. */
    alphas: Uint8Array
    /** Vertex indices per vertex label: the groups a skeleton entry moves. */
    groups: number[][]
    /** Face indices per alpha label: the groups a fading entry (type 5) changes. Empty without. */
    alphaGroups: number[][]
}

/** A skeleton: per entry, its transform type and the labels it moves. */
export interface Framemap {
    types: number[]
    groups: number[][]
}

export interface AnimationFrame {
    /** Length in client ticks (20 ms). */
    ticks: number
    /** Skeleton entry per transform. */
    entries: number[]
    /** dx, dy, dz per transform, flattened. */
    deltas: number[]
}

export interface Animation {
    framemap: number
    frames: AnimationFrame[]
    /** One loop, in client ticks. */
    ticks: number
}

export interface AnimationEntry {
    id: number
    framemap: number
    ticks: number
}

/**
 * index.json: what the export holds, by the keys scripts/characters.json gives them. A character's
 * `variants` name, per animation key, the model to show during it (holding what it puts in hand).
 */
export interface CharacterIndex {
    characters: Record<string, { name: string; model: string; variants?: Record<string, string> }>
    animations: Record<string, AnimationEntry>
    effects: Record<string, { model: string; animation: AnimationEntry | null; scale: [number, number] }>
    /** Every member with a tea-hub look, by name, to the model of them as they are. */
    members?: Record<string, string>
    /** Worn items on their own, drawn over a character in their pose: Earl Grey's sled. */
    items?: Record<string, { model: string }>
    /** Objects from the game world (locs), like the parts of a dwarf multicannon. */
    props?: Record<string, { model: string }>
    /**
     * The game's creatures, with the client's scale for them (x/z then y, out of 128). One moved by
     * skeletal animations has a skin too: the bones that move each of its vertices.
     */
    npcs?: Record<string, { model: string; scale: [number, number]; skin?: string }>
    /** Skeletal (maya) animations, the newer kind that moves a skinned model by its bones. */
    skeletal?: Record<string, SkeletalEntry>
}

export interface SkeletalEntry {
    id: number
    /** Length in client ticks. */
    ticks: number
    /** The sounds the game plays on it: [client tick, sound id]. */
    sounds: [number, number][]
}

/** Per vertex, the bones that move it and how much each does (weights out of 1). */
export interface Skin {
    /** Where each vertex's bones start in `bones` and `weights`; one more entry than vertices. */
    starts: Uint32Array
    bones: Uint8Array
    weights: Float32Array
}

/**
 * A skeletal animation baked to its bones' skinning matrices, `step` client ticks apart: per
 * frame per bone 12 numbers, the 3x4 matrix column by column. They work on (x, -y, z) of a vertex
 * in game space and give (x, -y, z) back.
 */
export interface SkeletalAnimation {
    boneCount: number
    frameCount: number
    step: number
    matrices: Float32Array
}

/** How encodeSkeletal in scripts/export-characters.mjs stores the matrices as i16. */
export const SKELETAL_ROTATION = 16384
export const SKELETAL_TRANSLATION = 16

/** A face that no fading entry touches. */
export const NO_ALPHA_LABEL = 255

function reader(buffer: ArrayBuffer) {
    const view = new DataView(buffer)
    let at = 0
    return {
        u8: () => view.getUint8(at++),
        u16: () => {
            const v = view.getUint16(at, true)
            at += 2
            return v
        },
        i16: () => {
            const v = view.getInt16(at, true)
            at += 2
            return v
        },
        done: () => at >= view.byteLength,
    }
}

export function decodeModel(buffer: ArrayBuffer): Model {
    const r = reader(buffer)
    const vertexCount = r.u16()
    const faceCount = r.u16()
    const flags = r.u8()
    r.u8()
    const positions = new Int32Array(vertexCount * 3)
    for (let i = 0; i < positions.length; i++) positions[i] = r.i16()
    const labels = new Uint8Array(vertexCount)
    for (let i = 0; i < vertexCount; i++) labels[i] = r.u8()
    const faces = new Uint16Array(faceCount * 3)
    for (let i = 0; i < faces.length; i++) faces[i] = r.u16()
    const colors = new Uint16Array(faceCount)
    for (let i = 0; i < faceCount; i++) colors[i] = r.u16()
    const alphas = new Uint8Array(faceCount)
    if (flags & 1) for (let i = 0; i < faceCount; i++) alphas[i] = r.u8()

    const groups: number[][] = Array.from({ length: 256 }, () => [])
    labels.forEach((label, vertex) => groups[label]!.push(vertex))
    const alphaGroups: number[][] = []
    if (flags & 2) {
        for (let i = 0; i < 256; i++) alphaGroups.push([])
        for (let face = 0; face < faceCount; face++) {
            const label = r.u8()
            if (label !== NO_ALPHA_LABEL) alphaGroups[label]!.push(face)
        }
    }
    return { positions, faces, colors, alphas, groups, alphaGroups }
}

export function decodeFramemap(buffer: ArrayBuffer): Framemap {
    const r = reader(buffer)
    const count = r.u16()
    const types: number[] = []
    for (let i = 0; i < count; i++) types.push(r.u8())
    const groups: number[][] = []
    for (let i = 0; i < count; i++) {
        const labels: number[] = []
        for (let n = r.u8(); n > 0; n--) labels.push(r.u8())
        groups.push(labels)
    }
    return { types, groups }
}

export function decodeAnimation(buffer: ArrayBuffer): Animation {
    const r = reader(buffer)
    const framemap = r.u16()
    const frames: AnimationFrame[] = []
    let ticks = 0
    for (let count = r.u16(); count > 0; count--) {
        const frame: AnimationFrame = { ticks: r.u16(), entries: [], deltas: [] }
        for (let t = r.u16(); t > 0; t--) {
            frame.entries.push(r.u16())
            frame.deltas.push(r.i16(), r.i16(), r.i16())
        }
        ticks += frame.ticks
        frames.push(frame)
    }
    return { framemap, frames, ticks }
}

export function decodeSkin(buffer: ArrayBuffer): Skin {
    const r = reader(buffer)
    const starts: number[] = [0]
    const bones: number[] = []
    const weights: number[] = []
    while (!r.done()) {
        for (let n = r.u8(); n > 0; n--) {
            bones.push(r.u8())
            weights.push(r.u8() / 255)
        }
        starts.push(bones.length)
    }
    return { starts: Uint32Array.from(starts), bones: Uint8Array.from(bones), weights: Float32Array.from(weights) }
}

export function decodeSkeletal(buffer: ArrayBuffer): SkeletalAnimation {
    const r = reader(buffer)
    const boneCount = r.u16()
    const frameCount = r.u16()
    const step = r.u8()
    r.u8()
    const matrices = new Float32Array(frameCount * boneCount * 12)
    for (let at = 0; at < matrices.length; at += 12) {
        for (let k = 0; k < 9; k++) matrices[at + k] = r.i16() / SKELETAL_ROTATION
        for (let k = 9; k < 12; k++) matrices[at + k] = r.i16() / SKELETAL_TRANSLATION
    }
    return { boneCount, frameCount, step, matrices }
}

// --- Loading: each file once, shared; a failed load is retried next time ---

const BASE = '/characters/'
const loads = new Map<string, Promise<unknown>>()

function once<T>(path: string, decode: (buffer: ArrayBuffer) => T): Promise<T> {
    let load = loads.get(path) as Promise<T> | undefined
    if (!load) {
        load = fetch(BASE + path)
            .then((r) => {
                if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
                return r.arrayBuffer()
            })
            .then(decode)
        load.catch(() => loads.delete(path))
        loads.set(path, load)
    }
    return load
}

export const loadIndex = () =>
    once('index.json', (buffer) => JSON.parse(new TextDecoder().decode(buffer)) as CharacterIndex)
export const loadModel = (name: string) => once(`models/${name}.bin`, decodeModel)
export const loadFramemap = (id: number) => once(`framemaps/${id}.bin`, decodeFramemap)
export const loadAnimation = (id: number) => once(`anims/${id}.bin`, decodeAnimation)
export const loadSkin = (name: string) => once(`models/${name}.skin.bin`, decodeSkin)
export const loadSkeletal = (id: number) => once(`skeletal/${id}.bin`, decodeSkeletal)
