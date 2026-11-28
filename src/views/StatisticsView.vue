<template>
    <div class="stats-view">
        <h1 class="stats-title">Statistics</h1>

        <div class="stats-tabs" role="tablist">
            <button v-for="t in TABS" :key="t.key" type="button" class="stats-tab" role="tab"
                :class="{ active: tab === t.key }" :aria-selected="tab === t.key" @click="tab = t.key">
                {{ t.label }}
            </button>
        </div>

        <CrewBoard v-if="tab === 'crew'" />

        <template v-else>
            <div class="stats-summary">
                <div v-for="stat in summaryStats" :key="stat.label" class="stats-summary-card">
                    <span class="stats-summary-value">{{ stat.value }}</span>
                    <span class="stats-summary-label">{{ stat.label }}</span>
                </div>
            </div>

            <p v-if="handFixed > 0" class="stats-hand-fixed">
                <strong>{{ handFixed }}</strong> {{ handFixed === 1 ? 'task' : 'tasks' }} had to be completed by hand
                by an admin.
            </p>

            <h2 class="stats-subtitle">By Team</h2>
            <div class="stats-team-table">
                <div class="stats-team-row stats-team-row-head">
                    <span>Team</span>
                    <span>Tasks Done</span>
                    <span>Shots Fired</span>
                    <span>Hits</span>
                    <span>Misses</span>
                    <span>Ships Afloat</span>
                </div>
                <div v-for="row in teamRows" :key="row.teamId" class="stats-team-row">
                    <span class="stats-team-name" :style="{ color: row.color }">
                        {{ row.name }} <span class="stats-team-count">({{ row.memberCount }})</span>
                    </span>
                    <span>{{ row.tasksCompleted }}</span>
                    <span>{{ row.shotsFired }}</span>
                    <span>{{ row.hits }}</span>
                    <span>{{ row.misses }}</span>
                    <span>{{ row.shipsAfloat }} / {{ row.shipsTotal }}</span>
                </div>
            </div>

            <h2 class="stats-subtitle">Team Rosters</h2>
            <p class="stats-hint">Find your name to see which fleet you're sailing with.</p>
            <div class="stats-rosters">
                <div v-for="t in teams" :key="t.id" class="stats-roster">
                    <div class="stats-roster-head" :style="{ '--team-color': teamColor(teams, t.id) }">
                        <span class="stats-roster-dot" />
                        {{ t.name }} <span class="stats-team-count">({{ t.members.length }})</span>
                    </div>
                    <ul v-if="t.members.length" class="stats-roster-players">
                        <li v-for="m in t.members" :key="m">{{ m }}</li>
                    </ul>
                    <p v-else class="stats-roster-empty">No players registered.</p>
                </div>
            </div>

            <h2 class="stats-subtitle">Players</h2>
            <p v-if="!playerStats.some((p) => p.tasks.length)" class="stats-hint">No player-credited completions.</p>
            <div v-else class="stats-team-table">
                <div class="stats-player-row stats-player-row-head">
                    <span>Player</span>
                    <span>Team</span>
                    <span>Tasks</span>
                    <span>Completed</span>
                </div>
                <div v-for="p in playerStats" :key="p.teamName + p.name" class="stats-player-row">
                    <span class="stats-team-name">{{ p.name }}</span>
                    <span :style="{ color: p.color }">{{ p.teamName }}</span>
                    <span>{{ p.tasks.length }}</span>
                    <span class="stats-player-tiles">
                        <span v-for="name in p.tasks" :key="name" class="stats-coord-chip">{{ name }}</span>
                        <template v-if="!p.tasks.length">—</template>
                    </span>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import '@/assets/statisticsView.css'
import { computed, ref } from 'vue'
import { useGameData } from '@/composables/useGameData'
import CrewBoard from '@/components/CrewBoard.vue'
import { teamColor } from '@/utils/teamColors'
import { isHit } from '@/utils/gameModel'

// Masked versions, so a shot's result doesn't show here before its countdown ends.
const { state, teams, visibleFleets: fleets, visibleShots: shots } = useGameData()

// Overview: the game's numbers. Crew: who's playing right now and on what.
const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'crew', label: 'Crew' },
] as const
const tab = ref<(typeof TABS)[number]['key']>('overview')

const completed = computed(() =>
    (state.value?.teams ?? []).flatMap((t) => t.completedTasks.map((c) => ({ teamId: t.id, ...c }))),
)

const summaryStats = computed(() => [
    { label: 'Tasks Completed', value: completed.value.length },
    { label: 'Attacks Made', value: shots.value.length },
    { label: 'Total Hits', value: shots.value.filter((s) => isHit(s.result)).length },
    { label: 'Total Misses', value: shots.value.filter((s) => s.result === 'miss').length },
])

// Completed with no member credited: an admin completed them by hand.
const handFixed = computed(() => completed.value.filter((c) => !c.by).length)

const teamRows = computed(() =>
    teams.value.map((team) => {
        const fleet = fleets.value.find((f) => f.teamId === team.id)
        const teamShots = shots.value.filter((s) => s.attackerTeamId === team.id)
        return {
            teamId: team.id,
            name: team.name,
            memberCount: team.members.length,
            color: teamColor(teams.value, team.id),
            tasksCompleted: completed.value.filter((c) => c.teamId === team.id).length,
            shotsFired: teamShots.length,
            hits: teamShots.filter((s) => isHit(s.result)).length,
            misses: teamShots.filter((s) => s.result === 'miss').length,
            shipsAfloat: fleet?.ships.filter((s) => !s.sunk).length ?? 0,
            shipsTotal: fleet?.ships.length ?? 0,
        }
    }),
)

// Only task completions carry a player name; every shot is fired with the
// shared team code, so there are no per-player attack stats.
const playerStats = computed(() => {
    const rows = teams.value.flatMap((team) =>
        team.members.map((name) => ({
            name,
            teamName: team.name,
            color: teamColor(teams.value, team.id),
            tasks: completed.value
                .filter((c) => c.teamId === team.id && c.by === name)
                .sort((a, b) => a.at.localeCompare(b.at))
                .map((c) => c.name),
        })),
    )
    return rows.sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name))
})
</script>
