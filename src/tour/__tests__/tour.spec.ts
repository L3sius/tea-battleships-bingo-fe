import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { placementProblem } from '@/utils/board'
import { isAlternatives } from '@/utils/taskProgress'
import { actionsOf, CHAPTER_STARTS, LINES, sceneBefore, withoutShot } from '../scene'
import { TOUR } from '../script'
import recorded from '../voice.json'
import { BOARD, ENEMY, FIRING, OPENING_SHOTS, OUR_SHIPS, SHOP, TARGET_SHIP, TASKS, YOU } from '../world'

const root = new URL('../../../', import.meta.url)

describe('the script', () => {
    it('gives every line its own id, for its voice clip', () => {
        expect(new Set(LINES.map((l) => l.id)).size).toBe(LINES.length)
        expect(CHAPTER_STARTS).toHaveLength(TOUR.length)
    })

    it('is the script recorded for his voice, word for word and in order', () => {
        const doc = readFileSync(new URL('docs/earl-grey-script.md', root), 'utf8')
        const take = /```text\n([\s\S]*?)\n```/.exec(doc)?.[1]
        // Regenerate with: node scripts/write-tour-script.mjs
        expect(take?.split('\n\n')).toEqual(LINES.map((l) => l.line.text))
    })

    it('only asks Earl for gestures he has', () => {
        const guide = JSON.parse(readFileSync(new URL('public/guide/index.json', root), 'utf8'))
        const gestures = LINES.flatMap(({ line }) => [
            ...(line.gesture ? [line.gesture] : []),
            ...actionsOf(line).flatMap((a) => (a.kind === 'gesture' ? [a.gesture] : [])),
        ])
        for (const g of gestures) expect(guide.animations).toHaveProperty(g)
    })

    it('shows only the shop items it talks about', () => {
        const shown = LINES.flatMap(({ line }) => actionsOf(line).flatMap((a) => (a.kind === 'item' && a.key && a.key !== 'secret' ? [a.key] : [])))
        expect(new Set(shown)).toEqual(new Set(SHOP.map((i) => i.key)))
        expect(SHOP.map((i) => i.key)).toEqual(['sonar', 'shield', 'decoy', 'frozen_powder', 'snow_blind', 'lifeboat'])
    })

    it('opens every example task once', () => {
        const opened = LINES.flatMap(({ line }) => actionsOf(line).flatMap((a) => (a.kind === 'task' && a.index !== null ? [a.index] : [])))
        expect(opened).toEqual(TASKS.map((_, i) => i))
    })
})

describe('the scene', () => {
    it('starts as an empty sea', () => {
        const s = sceneBefore(0)
        expect(s.parts).toEqual([])
        expect(s.shots).toEqual(OPENING_SHOTS)
    })

    it('shows the whole game before his farewell, after a miss, a hit and a sinking', () => {
        const s = sceneBefore(LINES.length - 1)
        expect(new Set(s.parts)).toEqual(new Set(['board', 'fleets', 'tasks', 'feed']))
        expect(s.prop).toBeNull()
        expect(s.earl).toBe('home')
        const ours = s.shots.slice(OPENING_SHOTS.length)
        expect(ours.map((x) => [x.coord, x.result, x.sunkShipKey])).toEqual([
            [FIRING.miss, 'miss', null],
            [FIRING.hit, 'hit', null],
            [FIRING.sink, 'sunk', TARGET_SHIP],
        ])
        expect(ours.every((x) => x.attackerTeamId === YOU && x.targetTeamId === ENEMY)).toBe(true)
        expect(s.sunk).toEqual([TARGET_SHIP])
    })

    it('ends on the rules page alone', () => {
        expect(sceneBefore(LINES.length).parts).toEqual(['rules'])
    })

    it('has Earl out on the stage only while it is empty, and home once the board is in', () => {
        for (let i = 0; i <= LINES.length; i++) {
            const s = sceneBefore(i)
            if (s.parts.includes('board')) expect(s.earl, LINES[i]?.id).toBe('home')
            // The Dink popup floats over the stage, not on it.
            if (s.earl !== 'home') expect(s.parts.filter((p) => p !== 'dink-setup'), LINES[i]?.id).toEqual([])
        }
    })

    it('shuts the Dink popup and sends the organisers off before the next chapter', () => {
        for (const chapter of CHAPTER_STARTS) {
            const s = sceneBefore(chapter)
            expect(s.parts).not.toContain('dink-setup')
            expect(s.parts).not.toContain('organisers')
        }
    })

    it('shows the enemy’s waters from the firing chapter on', () => {
        const firing = TOUR.findIndex((c) => c.id === 'firing')
        expect(sceneBefore(CHAPTER_STARTS[firing]!).waters).toBe('own')
        expect(sceneBefore(CHAPTER_STARTS[firing]! + 1).waters).toBe('enemy')
    })
})

describe('a shot carried into the next line', () => {
    const carrying = LINES.findIndex(({ line }) => actionsOf(line).some((a) => a.kind === 'fire' && a.carries))

    it('is never the last line, and its next line fires nothing of its own', () => {
        expect(carrying).toBeGreaterThan(-1)
        expect(actionsOf(LINES[carrying + 1]!.line).some((a) => a.kind === 'fire')).toBe(false)
    })

    it('is left out of the next line’s scene until it is fired', () => {
        const fire = actionsOf(LINES[carrying]!.line).find((a) => a.kind === 'fire')!
        if (fire.kind !== 'fire') throw new Error('no shot')
        const next = sceneBefore(carrying + 1)
        expect(next.shots.some((s) => s.targetTeamId === ENEMY && s.coord === fire.coord)).toBe(true)
        expect(withoutShot(next, fire.coord)).toEqual({ ...next, shots: sceneBefore(carrying).shots })
    })
})

describe('the tour’s game', () => {
    it('places our fleet as the server would allow', () => {
        const placed: { key: string; cells: string[] }[] = []
        for (const s of OUR_SHIPS) {
            expect(placementProblem(BOARD, placed, s, s.bow!, s.orientation!)).toBeNull()
            placed.push({ key: s.key, cells: s.cells! })
        }
    })

    it('has an example of each kind of task', () => {
        expect(TASKS.some((t) => t.target === 1 && t.parts.length === 1 && t.parts[0]!.kind === 'item')).toBe(true)
        expect(TASKS.some(isAlternatives)).toBe(true)
        expect(TASKS.some((t) => t.parts.length > 1 && t.parts.every((p) => p.kind === 'part'))).toBe(true)
        expect(TASKS.some((t) => t.riddles.length > 0)).toBe(true)
        expect(TASKS.some((t) => t.crew.length > 1)).toBe(true)
    })
})

describe('his voice', () => {
    const clips: Record<string, { text: string; ms: number }> = recorded

    it('says every line as written: a reworded line needs recording again (tools/voice)', () => {
        for (const { id, line } of LINES) if (clips[id]) expect(clips[id].text, id).toBe(line.text)
        expect(Object.keys(clips).filter((id) => !LINES.some((l) => l.id === id))).toEqual([])
    })

    it('has a clip on disk for every recorded line', () => {
        for (const id of Object.keys(clips)) expect(existsSync(new URL(`public/voice/tour/${id}.ogg`, root)), id).toBe(true)
    })
})
