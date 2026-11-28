import { describe, expect, it } from 'vitest'
import type { CrewActivity, CrewPlayer, CrewTeam } from '@/api/types'
import { activityTitle, playingCount, splitHelps, teamFocus, timeAgo } from '@/utils/crew'

const NOW = Date.parse('2027-01-01T12:00:00Z')

const activity = (label: string, helps: string[], kind: CrewActivity['kind'] = 'source'): CrewActivity => ({
    kind,
    label,
    count: 3,
    since: '2027-01-01T11:40:00Z',
    at: '2027-01-01T11:58:00Z',
    helps: helps.map((id) => ({ id, name: id, done: 0, target: 1 })),
})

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
            { title: 'Duke Sucellus', players: ['Lynx', 'Zezima'], tasks: 3 },
            { title: 'Revenant knight', players: ['Woox'], tasks: 1 },
        ])
        expect(playingCount(team)).toBe(4)
    })
})
