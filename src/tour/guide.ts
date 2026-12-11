// Earl Grey's files (public/guide/, built by scripts/build-guide.mjs), loaded once and shared.
import { decodeAnimation, decodeFramemap, decodeModel, type Animation, type Framemap, type Model } from '@/characters/files'
import type { Gesture } from './script'

const BASE = '/guide/'

export type GuideClip = 'idle' | 'walk' | 'run' | Gesture

interface GuideIndex {
    model: string
    /** Him holding something for a gesture: his cup of tea for his sip. */
    variants?: Partial<Record<Gesture, string>>
    animations: Record<GuideClip, { id: number; framemap: number; ticks: number }>
}

export interface Guide {
    model: Model
    variants: Partial<Record<Gesture, Model>>
    clips: Record<GuideClip, { animation: Animation; skeleton: Framemap }>
}

async function get(path: string) {
    const res = await fetch(BASE + path)
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
    return res.arrayBuffer()
}

let load: Promise<Guide> | null = null

export function loadGuide(): Promise<Guide> {
    load ??= (async () => {
        const index = JSON.parse(new TextDecoder().decode(await get('index.json'))) as GuideIndex
        const entries = Object.entries(index.animations) as [GuideClip, GuideIndex['animations'][GuideClip]][]
        const skeletons = new Map<number, Framemap>()
        for (const id of new Set(entries.map(([, e]) => e.framemap))) skeletons.set(id, decodeFramemap(await get(`framemaps/${id}.bin`)))
        const held = Object.entries(index.variants ?? {}) as [Gesture, string][]
        const variants = Object.fromEntries(
            await Promise.all(held.map(async ([key, name]) => [key, decodeModel(await get(`${name}.bin`))] as const)),
        ) as Guide['variants']
        const [model, ...animations] = await Promise.all([
            get(`${index.model}.bin`).then(decodeModel),
            ...entries.map(([, e]) => get(`anims/${e.id}.bin`).then(decodeAnimation)),
        ])
        const clips = Object.fromEntries(
            entries.map(([key, e], i) => [key, { animation: animations[i]!, skeleton: skeletons.get(e.framemap)! }]),
        ) as Guide['clips']
        return { model, variants, clips }
    })()
    load.catch(() => (load = null))
    return load
}
