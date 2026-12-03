import { describe, expect, it } from 'vitest'
import type { TaskView } from '@/api/types'
import { parsePins, splitPinned, togglePin } from '@/utils/pinnedTasks'

const task = (id: string): TaskView => ({
    id,
    name: id,
    description: '',
    riddles: [],
    icon: null,
    category: null,
    tags: [],
    target: 1,
    done: 0,
    counts: {},
    parts: [],
    crew: [],
    completed: false,
    completedBy: null,
    completedAt: null,
    sabotaged: false,
})

describe('pinnedTasks', () => {
    it('reads stored pins and drops anything malformed', () => {
        expect(parsePins('{"0":["zulrah","vorkath"]}')).toEqual({ 0: ['zulrah', 'vorkath'] })
        expect(parsePins('{"0":["zulrah",5],"1":"nope"}')).toEqual({ 0: ['zulrah'] })
        expect(parsePins('[1,2]')).toEqual({})
        expect(parsePins('not json')).toEqual({})
        expect(parsePins(null)).toEqual({})
    })

    it('pins on top and unpins, per team', () => {
        let pins = togglePin({}, 0, 'zulrah')
        pins = togglePin(pins, 0, 'vorkath')
        pins = togglePin(pins, 1, 'nex')
        expect(pins).toEqual({ 0: ['vorkath', 'zulrah'], 1: ['nex'] })
        expect(togglePin(pins, 0, 'vorkath')).toEqual({ 0: ['zulrah'], 1: ['nex'] })
    })

    it('lifts pinned tasks out in pin order and skips ones no longer open', () => {
        const todo = [task('a'), task('b'), task('c')]
        const { pinned, rest } = splitPinned(todo, ['c', 'done-already', 'a'])
        expect(pinned.map((t) => t.id)).toEqual(['c', 'a'])
        expect(rest.map((t) => t.id)).toEqual(['b'])
    })
})
