// Loading and posing what the attack animations draw: an animation with the skeleton it moves,
// and the export's effects and creatures by their keys in scripts/characters.json. Kept apart from
// stage.ts so loading doesn't pull in three.js.
import {
    loadAnimation,
    loadFramemap,
    loadModel,
    loadSkeletal,
    loadSkin,
    type Animation,
    type AnimationEntry,
    type CharacterIndex,
    type Framemap,
    type Model,
    type SkeletalAnimation,
    type SkeletalEntry,
    type Skin,
} from './files'
import { frameAt } from './pose'
import type { Figure } from './stage'

/** An animation and the skeleton it moves. */
export interface Clip {
    animation: Animation
    skeleton: Framemap
}

/** A model with the one animation that poses it, like a spell or an explosion. */
export interface Posed extends Clip {
    figure: Figure
}

/** The value, or an error naming what the export lacks. */
export function need<T>(value: T | null | undefined, what: string): T {
    if (!value) throw new Error(`export lacks ${what}`)
    return value
}

export async function loadClip(entry: { id: number; framemap: number }): Promise<Clip> {
    const [animation, skeleton] = await Promise.all([loadAnimation(entry.id), loadFramemap(entry.framemap)])
    return { animation, skeleton }
}

/** One of the export's animations by its key: a player's, or a prop's or creature's. */
export function loadAnimationClip(index: CharacterIndex, key: string): Promise<Clip> {
    return loadClip(need<AnimationEntry>(index.animations[key], key))
}

/** Several of the export's animations, each under the name the attack uses for it: `{ run: 'staff-run' }`. */
export async function loadAnimationClips<Name extends string>(
    index: CharacterIndex,
    keys: Record<Name, string>,
): Promise<Record<Name, Clip>> {
    const names = Object.keys(keys) as Name[]
    const clips = await Promise.all(names.map((name) => loadAnimationClip(index, keys[name])))
    return Object.fromEntries(names.map((name, i) => [name, clips[i]])) as Record<Name, Clip>
}

/** One of the export's effects (spotanims) by its key: its model, the client's scale for it, and its animation. */
export async function loadEffect(
    index: CharacterIndex,
    key: string,
): Promise<{ model: Model; scale: [number, number] } & Clip> {
    const entry = need(index.effects[key], key)
    const [model, clip] = await Promise.all([
        loadModel(entry.model),
        loadClip(need(entry.animation, `${key}'s animation`)),
    ])
    return { model, scale: entry.scale, ...clip }
}

/** One of the export's creatures by its key: its model and the client's scale for it. */
export async function loadNpc(index: CharacterIndex, key: string): Promise<{ model: Model; scale: [number, number] }> {
    const entry = need(index.npcs?.[key], key)
    return { model: await loadModel(entry.model), scale: entry.scale }
}

/** A skeletal animation, its length in client ticks and the sounds the game plays on it. */
export interface SkeletalClip {
    animation: SkeletalAnimation
    ticks: number
    sounds: [number, number][]
}

/**
 * One of the export's creatures moved by skeletal animations (the Doom of Mokhaiotl): its model,
 * scale and skin, and its animations, each under the name the attack uses for it.
 */
export async function loadSkeletalNpc<Name extends string>(
    index: CharacterIndex,
    key: string,
    keys: Record<Name, string>,
): Promise<{ model: Model; scale: [number, number]; skin: Skin; clips: Record<Name, SkeletalClip> }> {
    const entry = need(index.npcs?.[key], key)
    const names = Object.keys(keys) as Name[]
    const entries = names.map((name) => need<SkeletalEntry>(index.skeletal?.[keys[name]], keys[name]))
    const [model, skin, animations] = await Promise.all([
        loadModel(entry.model),
        loadSkin(need(entry.skin, `${key}'s skin`)),
        Promise.all(entries.map((e) => loadSkeletal(e.id))),
    ])
    const clips = Object.fromEntries(
        names.map((name, i) => [name, { animation: animations[i]!, ticks: entries[i]!.ticks, sounds: entries[i]!.sounds }]),
    ) as Record<Name, SkeletalClip>
    return { model, scale: entry.scale, skin, clips }
}

/** Poses `figure` `ticks` into `clip`, holding the last frame at the end unless it loops. */
export function pose(figure: Figure, clip: Clip, ticks: number, loop: boolean): void {
    figure.show(clip.animation.frames[frameAt(clip.animation, ticks, loop)] ?? null, clip.skeleton)
}
