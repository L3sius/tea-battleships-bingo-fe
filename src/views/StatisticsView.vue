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
            <!-- The game's numbers at a glance. -->
            <dl class="stats-facts">
                <div v-for="stat in summaryStats" :key="stat.label" class="stats-fact">
                    <dt>{{ stat.label }}</dt>
                    <dd>{{ stat.value }}</dd>
                </div>
            </dl>

            <!-- Tasks an admin ticked off by hand (Dink missed them): a small stamped note under the numbers. -->
            <p v-if="handFixed > 0" class="stats-hand-fixed">
                <span class="stats-hand-fixed-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></svg>
                </span>
                <span><strong>{{ handFixed }}</strong> {{ handFixed === 1 ? 'task was' : 'tasks were' }} ticked off by hand by an admin</span>
            </p>

            <!-- Pet Bingo: every pet of the event sits in the snow till the end. Hover one for its story. -->
            <section class="stats-section">
                <h2 class="stats-subtitle">Pet Bingo <span class="stats-subtitle-count">{{ pets.length }}</span></h2>
                <div class="stats-shelf" :class="{ empty: !pets.length }">
                    <!-- A snow drift along the bottom, like the page's own, with no falling snow. -->
                    <span class="stats-shelf-snow" aria-hidden="true">
                        <svg viewBox="0 0 1440 60" preserveAspectRatio="none">
                            <defs>
                                <linearGradient id="pet-drift" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0" stop-color="#f4fbff" />
                                    <stop offset="0.55" stop-color="#cfe6f5" />
                                    <stop offset="1" stop-color="#9fc3dc" />
                                </linearGradient>
                            </defs>
                            <path class="back" d="M0 34C60 22 120 20 190 28S330 16 420 22 560 30 640 20 800 12 880 24 1030 30 1110 18 1260 14 1330 24 1410 28 1440 26V60H0Z" />
                            <path fill="url(#pet-drift)" d="M0 44C50 36 100 30 150 38S250 50 320 40 450 28 530 36 640 48 720 42 860 30 940 38 1060 50 1140 42 1260 30 1340 38 1420 46 1440 44V60H0Z" />
                            <path class="rim" d="M0 44C50 36 100 30 150 38S250 50 320 40 450 28 530 36 640 48 720 42 860 30 940 38 1060 50 1140 42 1260 30 1340 38 1420 46 1440 44" />
                        </svg>
                    </span>
                    <p v-if="!pets.length" class="stats-shelf-empty">No pets yet. The first one to drop takes pride of place here.</p>
                    <ul v-else class="stats-pets">
                        <li v-for="p in pets" :key="p.id" class="stats-pet" tabindex="0"
                            :style="{ '--team': teamColor(teams, p.team) }" :aria-label="petLabel(p)"
                            :data-align="cardAlign[p.id]" @pointerenter="alignCard($event, p.id)" @focus="alignCard($event, p.id)">
                            <span class="stats-pet-art">
                                <ItemIcon v-if="!missingArt.has(p.id)" :src="wikiImageUrl(p.name)" alt="" @missing="noArt(p.id)" />
                                <span v-else class="stats-pet-paw" aria-hidden="true">🐾</span>
                            </span>
                            <span class="stats-pet-card" role="tooltip">
                                <b>{{ p.name }}</b>
                                <!-- The player in their team's colour says the team too. -->
                                <span class="stats-pet-who">{{ p.player }}<template v-if="p.alt"> (on {{ p.alt }})</template></span>
                                <time :datetime="p.at">{{ whenFormat.format(new Date(p.at)) }}</time>
                            </span>
                        </li>
                    </ul>
                </div>
            </section>

            <!-- One card per team: its numbers side by side, your own team first. -->
            <section class="stats-section">
                <h2 class="stats-subtitle">By team</h2>
                <div class="stats-teams">
                    <article v-for="row in teamRows" :key="row.teamId" class="stats-team" :style="{ '--team': row.color }">
                        <header class="stats-team-head">
                            <span class="stats-team-name">{{ row.name }}</span>
                            <span v-if="row.teamId === me?.team" class="stats-you">You</span>
                            <span class="stats-team-crew">{{ row.memberCount }} {{ row.memberCount === 1 ? 'sailor' : 'sailors' }}</span>
                        </header>
                        <dl class="stats-team-nums">
                            <div><dt>Tasks done</dt><dd>{{ row.tasksCompleted }}</dd></div>
                            <div><dt>Shots</dt><dd>{{ row.shotsFired }}</dd></div>
                            <div><dt>Hits</dt><dd class="hit">{{ row.hits }}</dd></div>
                            <div><dt>Misses</dt><dd>{{ row.misses }}</dd></div>
                            <div><dt>Accuracy</dt><dd>{{ row.accuracy }}</dd></div>
                            <div title="Time the team's players spent logged in since the start, from Dink's logins and logouts">
                                <dt>Hours</dt><dd>{{ row.hours }}</dd>
                            </div>
                        </dl>
                        <div class="stats-team-fleet">
                            <span class="stats-team-fleet-label">Fleet</span>
                            <span class="stats-team-pips" aria-hidden="true">
                                <i v-for="n in row.shipsTotal" :key="n" :class="{ sunk: n > row.shipsAfloat }" />
                            </span>
                            <span class="stats-team-fleet-count">{{ row.shipsAfloat }} / {{ row.shipsTotal }} afloat</span>
                        </div>
                    </article>
                </div>
            </section>

            <!-- Who finished the most tasks, and who carried or yoinked one. -->
            <section class="stats-section">
                <h2 class="stats-subtitle">Top players</h2>
                <p v-if="!leaders.length" class="stats-hint">No player-credited completions yet.</p>
                <ol v-else class="stats-leaders">
                    <li v-for="(p, i) in leaders" :key="p.teamName + p.name"
                        class="stats-leader" :class="medal(i)" :style="{ '--team': p.color }">
                        <span class="stats-rank">{{ i + 1 }}</span>
                        <span class="stats-leader-who">
                            <b>{{ p.name }}</b>
                            <span class="stats-leader-team">{{ p.teamName }}</span>
                        </span>
                        <span class="stats-leader-tasks">
                            <span v-for="name in p.tasks.slice(0, 3)" :key="name" class="stats-chip">{{ name }}</span>
                            <span v-if="p.tasks.length > 3" class="stats-chip more" :title="p.tasks.slice(3).join(', ')">
                                +{{ p.tasks.length - 3 }} more
                            </span>
                        </span>
                        <span class="stats-leader-banter">
                            <span class="stats-banter" :class="{ none: !p.carried.length }" :title="carriedTip(p.carried)">
                                <b>{{ p.carried.length }}</b>Carried
                            </span>
                            <span class="stats-banter" :class="{ none: !p.yoinked.length }" :title="yoinkedTip(p.yoinked)">
                                <b>{{ p.yoinked.length }}</b>Yoinked
                            </span>
                        </span>
                        <span class="stats-leader-count"><b>{{ p.tasks.length }}</b>{{ p.tasks.length === 1 ? 'task' : 'tasks' }}</span>
                    </li>
                </ol>
            </section>

            <!-- Time logged in since the start, from Dink's logins and logouts. -->
            <section class="stats-section">
                <h2 class="stats-subtitle">Hours at sea</h2>
                <p v-if="!sailors.length" class="stats-hint">
                    No time logged yet. It counts from the start, for every account whose Dink is set up.
                </p>
                <ol v-else class="stats-sailors">
                    <li v-for="(p, i) in sailors" :key="p.teamName + p.name" class="stats-sailor" :class="medal(i)"
                        :style="{ '--team': p.color }">
                        <span class="stats-rank">{{ i + 1 }}</span>
                        <span class="stats-leader-who">
                            <b>{{ p.name }}</b>
                            <span class="stats-leader-team">{{ p.teamName }}</span>
                        </span>
                        <span class="stats-sailor-time">{{ formatPlayed(p.seconds) }}</span>
                    </li>
                </ol>
            </section>

            <section class="stats-section">
                <h2 class="stats-subtitle">Team rosters</h2>
                <p class="stats-hint">Find your name to see which fleet you're sailing with.</p>
                <div class="stats-rosters">
                    <div v-for="t in mineFirst(teams, me?.team, (x) => x.id)" :key="t.id" class="stats-roster"
                        :style="{ '--team': teamColor(teams, t.id) }">
                        <div class="stats-roster-head">
                            <span class="stats-roster-dot" />
                            {{ t.name }} <span class="stats-roster-count">{{ t.members.length }}</span>
                        </div>
                        <ul v-if="t.members.length" class="stats-roster-players">
                            <li v-for="m in t.members" :key="m">{{ m }}</li>
                        </ul>
                        <p v-else class="stats-roster-empty">No players registered.</p>
                    </div>
                </div>
            </section>
        </template>
    </div>
</template>

<script setup lang="ts">
import '@/assets/statisticsView.css'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import * as api from '@/api/client'
import type { ActivityItem, HoursView, TaskView } from '@/api/types'
import CrewBoard from '@/components/CrewBoard.vue'
import ItemIcon from '@/components/ItemIcon.vue'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { carries, formatPlayed } from '@/utils/carries'
import { isHit } from '@/utils/gameModel'
import { wikiImageUrl } from '@/utils/itemImage'
import { mineFirst } from '@/utils/mineFirst'
import { petShelf, type ShelfPet } from '@/utils/pets'
import { teamColor } from '@/utils/teamColors'

// Masked versions, so a shot's result doesn't show here before its countdown ends.
const { state, teams, visibleFleets: fleets, visibleShots: shots } = useGameData()
const { me } = useSession()

// Overview: the game's numbers. Crew: who's playing right now and on what.
const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'crew', label: 'Crew' },
] as const
const tab = ref<(typeof TABS)[number]['key']>('overview')

const completed = computed(() =>
    (state.value?.teams ?? []).flatMap((t) => t.completedTasks.map((c) => ({ teamId: t.id, ...c }))),
)

// ── Pets: every one of the game, from the feed filtered to pets (one call, however long the event). ──

const petItems = ref<ActivityItem[]>([])
async function loadPets() {
    try {
        petItems.value = await api.getFeed({ kind: 'pet', limit: 500 })
    } catch {
        // Keep the shelf as it was; the next refresh tries again.
    }
}
loadPets()
// A pet is Dink activity, which the stream doesn't announce: look again now and then, and on any game change.
const petTimer = setInterval(() => document.visibilityState === 'visible' && loadPets(), 30000)
onBeforeUnmount(() => clearInterval(petTimer))
watch(() => state.value?.seq, loadPets)

const pets = computed(() => petShelf(petItems.value))
const missingArt = ref(new Set<number>())
function noArt(id: number) {
    missingArt.value = new Set(missingArt.value).add(id)
}

const whenFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// A pet near the screen edge opens its card towards the middle, so it never runs off.
const cardAlign = ref<Record<number, 'left' | 'right' | undefined>>({})
function alignCard(e: Event, id: number) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const mid = r.left + r.width / 2
    const half = 110
    cardAlign.value = { ...cardAlign.value, [id]: mid < half + 8 ? 'left' : mid > window.innerWidth - half - 8 ? 'right' : undefined }
}

function teamName(id: number) {
    return teams.value.find((t) => t.id === id)?.name ?? 'A team'
}

function petLabel(p: ShelfPet) {
    return `${p.name}: ${p.player}${p.alt ? ` (on ${p.alt})` : ''}, ${teamName(p.team)}, ${whenFormat.format(new Date(p.at))}`
}

// ── Numbers ──

const summaryStats = computed(() => [
    { label: 'Tasks completed', value: completed.value.length },
    { label: 'Attacks made', value: shots.value.length },
    { label: 'Hits', value: shots.value.filter((s) => isHit(s.result)).length },
    { label: 'Misses', value: shots.value.filter((s) => s.result === 'miss').length },
    { label: 'Pets', value: pets.value.length },
])

// Completed with no member credited: an admin completed them by hand.
const handFixed = computed(() => completed.value.filter((c) => !c.by).length)

const teamRows = computed(() =>
    mineFirst(teams.value, me.value?.team, (t) => t.id).map((team) => {
        const fleet = fleets.value.find((f) => f.teamId === team.id)
        const teamShots = shots.value.filter((s) => s.attackerTeamId === team.id)
        const hits = teamShots.filter((s) => isHit(s.result)).length
        return {
            teamId: team.id,
            name: team.name,
            memberCount: team.members.length,
            color: teamColor(teams.value, team.id),
            tasksCompleted: completed.value.filter((c) => c.teamId === team.id).length,
            shotsFired: teamShots.length,
            hits,
            misses: teamShots.filter((s) => s.result === 'miss').length,
            accuracy: teamShots.length ? `${Math.round((hits / teamShots.length) * 100)}%` : '–',
            hours: Math.floor((hours.value?.teams.find((h) => h.id === team.id)?.seconds ?? 0) / 3600),
            shipsAfloat: fleet?.ships.filter((s) => !s.sunk).length ?? 0,
            shipsTotal: fleet?.ships.length ?? 0,
        }
    }),
)

// ── Carried and Yoinked: from every team's task list, whose crew shares say who did the most. ──

const taskLists = ref<Record<number, TaskView[]>>({})
let tasksRequest = 0
async function loadTasks() {
    const id = ++tasksRequest
    try {
        const lists = await Promise.all(teams.value.map(async (t) => [t.id, await api.getTeamTasks(t.id)] as const))
        if (id === tasksRequest) taskLists.value = Object.fromEntries(lists)
    } catch {
        // Keep what we had; the next game change tries again.
    }
}
// Any completion moves the game's seq, so that's when the stats can change.
watch([() => state.value?.seq, () => teams.value.length], loadTasks, { immediate: true })

const teamCarries = computed(() => new Map(Object.entries(taskLists.value).map(([id, list]) => [Number(id), carries(list)])))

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
            carried: teamCarries.value.get(team.id)?.get(name)?.carried ?? [],
            yoinked: teamCarries.value.get(team.id)?.get(name)?.yoinked ?? [],
        })),
    )
    return rows.sort((a, b) => b.tasks.length - a.tasks.length || b.carried.length - a.carried.length || a.name.localeCompare(b.name))
})

// A player who only ever carried still makes the list: that's the point of the stat.
const leaders = computed(() => playerStats.value.filter((p) => p.tasks.length || p.carried.length))

function carriedTip(tasks: string[]) {
    const what = 'Carried: did the most work on a task, but a teammate landed the final drop.'
    return tasks.length ? `${what}\n${tasks.join(', ')}` : what
}

function yoinkedTip(tasks: string[]) {
    const what = 'Yoinked: landed the final drop on a task a teammate did most of the work for.'
    return tasks.length ? `${what}\n${tasks.join(', ')}` : what
}

// ── Hours at sea: polled, since logins and logouts aren't on the stream. ──

const hours = ref<HoursView | null>(null)
async function loadHours() {
    try {
        hours.value = await api.getHours()
    } catch {
        // Keep the last numbers; the next poll tries again.
    }
}
loadHours()
const hoursTimer = setInterval(() => document.visibilityState === 'visible' && loadHours(), 60000)
onBeforeUnmount(() => clearInterval(hoursTimer))

const sailors = computed(() =>
    (hours.value?.teams ?? [])
        .flatMap((t) =>
            t.players.map((p) => ({ ...p, teamName: t.name, color: teamColor(teams.value, t.id) })),
        )
        .filter((p) => p.seconds >= 60)
        .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name)),
)

function medal(i: number) {
    return ['gold', 'silver', 'bronze'][i] ?? ''
}
</script>
