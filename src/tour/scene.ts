// How the tour's stage stands at any line, worked out from the script alone, so the tour can go
// back, skip ahead or jump to a chapter and leave the stage as playing up to there would have.
import type { ShotResult } from '@/api/types'
import type { Shot } from '@/utils/gameModel'
import { TOUR, type Action, type Line, type Mark, type Part, type Prop } from './script'
import { ENEMY, OPENING_SHOTS, shot, TARGET_CELLS, TARGET_SHIP, YOU } from './world'

/** Every line of the tour in order, with its chapter and a stable id ("welcome-1") for its voice clip. */
export const LINES: { id: string; chapter: number; line: Line }[] = TOUR.flatMap((c, chapter) =>
    c.lines.map((line, i) => ({ id: `${c.id}-${i + 1}`, chapter, line })),
)

/** The first line of each chapter. */
export const CHAPTER_STARTS: number[] = TOUR.map((_, chapter) => LINES.findIndex((l) => l.chapter === chapter))

export interface Scene {
    parts: Part[]
    waters: 'own' | 'enemy'
    /** The example task whose card is open. */
    task: number | null
    item: string | null
    /** Every shot so far, the battle's opening ones included. */
    shots: Shot[]
    /** Red's sunk ships. */
    sunk: string[]
    /** The picture on the empty stage. */
    prop: Prop | null
    /** Where Earl stands. */
    earl: Mark
}

export const EMPTY_SCENE: Scene = { parts: [], waters: 'own', task: null, item: null, shots: OPENING_SHOTS, sunk: [], prop: null, earl: 'centre' }

/** What a shot at `coord` in Red's waters does, given the shots already there. */
export function shotResult(scene: Scene, coord: string): { result: ShotResult; sinks: string | null } {
    if (!TARGET_CELLS.includes(coord)) return { result: 'miss', sinks: null }
    const struck = new Set(scene.shots.filter((s) => s.targetTeamId === ENEMY).map((s) => s.coord))
    struck.add(coord)
    return TARGET_CELLS.every((c) => struck.has(c)) ? { result: 'sunk', sinks: TARGET_SHIP } : { result: 'hit', sinks: null }
}

/** The scene after `action`. Spotlights, gestures and overhead lines leave it as it was. */
export function apply(scene: Scene, action: Action): Scene {
    switch (action.kind) {
        case 'show':
            return { ...scene, parts: [...new Set([...scene.parts, ...action.parts])] }
        case 'hide':
            return { ...scene, parts: scene.parts.filter((p) => !action.parts.includes(p)) }
        case 'prop':
            return { ...scene, prop: action.prop }
        case 'walk':
            return { ...scene, earl: action.to }
        case 'waters':
            return { ...scene, waters: action.team }
        case 'task':
            return { ...scene, task: action.index }
        case 'item':
            return { ...scene, item: action.key }
        case 'fire': {
            if (scene.shots.some((s) => s.targetTeamId === ENEMY && s.coord === action.coord)) return scene
            const { result, sinks } = shotResult(scene, action.coord)
            return {
                ...scene,
                waters: 'enemy',
                shots: [...scene.shots, shot(YOU, ENEMY, action.coord, result, 0, sinks)],
                sunk: sinks ? [...scene.sunk, sinks] : scene.sunk,
            }
        }
        default:
            return scene
    }
}

/** The scene before our shot at `coord` was fired (a shot carried into the line it lands in). */
export function withoutShot(scene: Scene, coord: string): Scene {
    const fired = scene.shots.find((s) => s.targetTeamId === ENEMY && s.coord === coord)
    if (!fired) return scene
    return {
        ...scene,
        shots: scene.shots.filter((s) => s !== fired),
        sunk: fired.sunkShipKey ? scene.sunk.filter((k) => k !== fired.sunkShipKey) : scene.sunk,
    }
}

/** A line's actions in the order they play. */
export function actionsOf(line: Line): Action[] {
    return [...(line.cues ?? [])].sort((a, b) => a.at - b.at).map((c) => c.action)
}

/** The stage as line `index` begins: every earlier line has played out. */
export function sceneBefore(index: number): Scene {
    return LINES.slice(0, index).reduce((scene, { line }) => actionsOf(line).reduce(apply, scene), EMPTY_SCENE)
}
