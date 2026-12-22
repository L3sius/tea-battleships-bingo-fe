import { describe, expect, it } from 'vitest'
import type { CrewActivity, CrewPlayer, CrewTeam } from '@/api/types'
import { activityTitle, focusPlayers, playingCount, splitHelps, teamFocus, timeAgo } from '@/utils/crew'

const NOW = Date.parse('2027-01-01T12:00:00Z')

const activity = (label: string, helps: string[], kind: CrewActivity['kind'] = 'source'): CrewActivity => ({
    kind,
    label,
    count: 3,
    since: '2027-01-01T11:40:00Z',
    at: '2027-01-01T11:58:00Z',
    helps: helps.map((id) => ({ id, name: id, done: 0, target: 1 })),
})

const help = (id: string) => ({ id, name: id, done: 0, target: 1 })

const player = (name: string, status: CrewPlayer['status'], doing: CrewActivity[] = []): CrewPlayer => ({
    name,
    accounts: [name],
    status,
    lastSeen: '2027-01-01T11:58:00Z',
    world: null,
    activities: doing,
    last: null,
    credits: [],
})

describe('crew', () => {
    it('says how long ago', () => {
        expect(timeAgo('2027-01-01T11:59:30Z', NOW)).toBe('just now')
        expect(timeAgo('2027-01-01T11:56:00Z', NOW)).toBe('4 min ago')
        expect(timeAgo('2027-01-01T09:00:00Z', NOW)).toBe('3 h ago')
        expect(timeAgo('2026-12-29T12:00:00Z', NOW)).toBe('3 d ago')
        expect(timeAgo(null, NOW)).toBeNull()
    })

    it('names caskets by tier and anything else as Dink does', () => {
        expect(activityTitle(activity('hard', [], 'clue'))).toBe('Hard caskets')
        expect(activityTitle(activity('Duke Sucellus', []))).toBe('Duke Sucellus')
    })

    it('shows the first few tasks and keeps the rest for later', () => {
        const { chips, more } = splitHelps(activity('Duke Sucellus', ['a', 'b', 'c', 'd', 'e']).helps)
        expect(chips.map((h) => h.id)).toEqual(['a', 'b', 'c'])
        expect(more.map((h) => h.id)).toEqual(['d', 'e'])
    })

    it('sums up where the active players are, busiest spot first', () => {
        const team: CrewTeam = {
            id: 0,
            name: 'Red',
            players: [
                player('Lynx', 'active', [activity('Duke Sucellus', ['orbs', 'vestige'])]),
                player('Zezima', 'active', [activity('Duke Sucellus', ['vestige', 'quartz'])]),
                player('Woox', 'active', [activity('Revenant knight', ['revs'])]),
                player('Idle', 'online', [activity('Vorkath', ['heads'])]),
                player('Gone', 'offline'),
            ],
        }
        expect(teamFocus(team)).toEqual([
            { title: 'Duke Sucellus', players: ['Lynx', 'Zezima'], tasks: 3, helps: [help('orbs'), help('vestige'), help('quartz')], tier: null },
            { title: 'Revenant knight', players: ['Woox'], tasks: 1, helps: [help('revs')], tier: null },
        ])
        expect(playingCount(team)).toBe(4)
        expect(focusPlayers(teamFocus(team))).toBe(3)
    })

    it('counts nobody at a spot when the only player online is idle', () => {
        const team: CrewTeam = { id: 0, name: 'Red', players: [player('Idle', 'online'), player('Gone', 'offline')] }
        expect(playingCount(team)).toBe(1)
        expect(focusPlayers(teamFocus(team))).toBe(0)
    })

    it('puts the spot helping the most tasks first, and spots helping none last', () => {
        const team: CrewTeam = {
            id: 1,
            name: 'Blue',
            players: [
                player('Katute', 'active', [activity('Yama', ['yama'])]),
                player('Jageris', 'active', [activity('Yama', ['oath'])]),
                player('Complex', 'active', [activity('Leviathan', ['a', 'b', 'c', 'd', 'e', 'f'])]),
                player('BS 7671', 'active', [activity('hard', [], 'clue')]),
                player('Parala', 'active', [activity('Tormented Demon', ['td'])]),
            ],
        }
        expect(teamFocus(team).map((f) => [f.title, f.tasks, f.helps.map((h) => h.id).join(), f.tier])).toEqual([
            ['Leviathan', 6, 'a,b,c,d,e,f', null],
            ['Yama', 2, 'yama,oath', null],
            ['Tormented Demon', 1, 'td', null],
            ['Hard caskets', 0, '', 'hard'],
        ])
    })
})
