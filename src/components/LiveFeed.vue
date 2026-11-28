<template>
    <div class="live-feed" :class="{ detached }">
        <div class="live-feed-header">
            <div class="live-feed-head-left">
                <h3 class="panel-title live-feed-title">Live Feed</h3>
                <span class="live-feed-status">
                    <span class="live-feed-dot" :class="{ off: !connected }" />
                    {{ connected ? 'LIVE' : 'CONNECTING' }}
                </span>
            </div>
            <button v-if="!detached" type="button" class="live-feed-popout"
                title="Open this feed in its own window — handy for a second monitor or a stream overlay" @click="popOut">
                ⧉&nbsp;Pop out
            </button>
        </div>

        <div class="live-feed-tabs" role="tablist">
            <button v-for="t in tabs" :key="t.key" type="button" class="live-feed-tab" role="tab"
                :class="{ active: tab === t.key }" :aria-selected="tab === t.key" @click="tab = t.key">
                {{ t.label }}
                <span v-if="t.count !== null" class="live-feed-tab-count">{{ t.count }}</span>
            </button>
        </div>

        <TaskList v-if="tab === 'tasks'" />

        <!-- Battles: every shot from both teams. Rare, so they get their own tab instead of drowning in drops. -->
        <template v-else-if="tab === 'battle'">
            <div v-if="battle.length === 0" class="feed-empty">No shots fired yet.</div>
            <div v-else class="feed-list">
                <div v-for="s in battle" :key="`${s.attackerTeamId}:${s.coord}`" class="feed-item feed-shot" :class="s.result">
                    <span class="feed-marker">{{ shotMarker(s.result) }}</span>
                    <div class="feed-item-body">
                        <span class="feed-shot-line">
                            <span class="feed-shot-team" :style="{ color: teamColorOf(s.attackerTeamId) }">
                                {{ teamName(s.attackerTeamId) }}
                            </span>
                            <span class="feed-shot-verb"> fired at </span>
                            <span class="feed-shot-coord">{{ s.coord }}</span>
                        </span>
                        <span class="feed-shot-meta">
                            <span class="feed-shot-result" :class="s.result">{{ resultLabel(s) }}</span>
                            <span v-if="salvaged(s)" class="feed-shot-gold"
                                :title="`${teamName(s.attackerTeamId)} salvaged ${salvaged(s)} gold from this shot`"><img
                                    :src="GOLD_ICON" alt="" />+{{ salvaged(s) }}</span>
                            <button v-if="!detached" type="button" class="feed-replay" title="Watch this shot again"
                                @click="emit('replay', s)">▶ Replay</button>
                            <span class="feed-time">{{ formatTime(s.firedAt) }}</span>
                        </span>
                    </div>
                </div>
            </div>
        </template>

        <!-- Live Feed: every team's Dink activity and completed tasks. Thousands of lines, so it filters. -->
        <template v-else>
            <div class="feed-filters">
                <button type="button" class="feed-chip" :class="{ active: teamFilter === null }" @click="teamFilter = null">
                    All
                </button>
                <button v-for="t in teams" :key="t.id" type="button" class="feed-chip"
                    :class="{ active: teamFilter === t.id }" :style="{ '--chip-color': teamColorOf(t.id) }"
                    @click="teamFilter = t.id">
                    {{ t.name }}
                </button>
                <label class="feed-toggle" title="Only drops, kills and so on that moved a task, plus completed tasks">
                    <input v-model="countedOnly" type="checkbox" />
                    Task progress only
                </label>
            </div>
            <div v-if="entries.length === 0" class="feed-empty">
                {{ countedOnly ? 'No task progress yet.' : 'Waiting for the first drop…' }}
            </div>
            <div v-else class="feed-list">
                <template v-for="e in entries" :key="e.key">
                    <div v-if="e.type === 'task'" class="feed-item feed-act completion">
                        <span class="feed-marker">✓</span>
                        <div class="feed-item-body">
                            <span class="feed-message">
                                <strong :style="{ color: teamColorOf(e.team) }">{{ e.by ?? `An admin (${teamName(e.team)})` }}</strong>
                                completed <strong>{{ e.name }}</strong>: {{ e.reward }}
                            </span>
                            <span class="feed-time">{{ formatTime(e.at) }}</span>
                        </div>
                    </div>
                    <div v-else-if="e.type === 'activity'" class="feed-item feed-act" :class="e.line.tone">
                        <span class="feed-marker">{{ e.line.icon }}</span>
                        <div class="feed-item-body">
                            <span class="feed-message">
                                <strong :title="`${e.item.rsn} · ${teamName(e.team)}`" :style="{ color: teamColorOf(e.team) }">
                                    {{ e.item.member ?? e.item.rsn }}
                                </strong>
                                {{ e.line.text }}
                                <span v-if="e.line.detail" class="feed-detail">{{ e.line.detail }}</span>
                                <span v-if="e.item.counted" class="feed-counted" title="This counted towards a task">task progress</span>
                            </span>
                            <span class="feed-time">{{ formatTime(e.at) }}</span>
                        </div>
                    </div>
                </template>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import '@/assets/liveFeed.css'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { Fleet, Shot, Team } from '@/utils/gameModel'
import { teamColor } from '@/utils/teamColors'
import { shipDisplayName } from '@/utils/wrecks'
import { feedEntries, type TeamCompletion } from '@/utils/feedEntries'
import TaskList from '@/components/TaskList.vue'
import { useActivity } from '@/composables/useActivity'
import { useGameData } from '@/composables/useGameData'
import { GOLD_ICON, salvageByShot } from '@/utils/portSarim'

const props = defineProps<{
    shots: Shot[]
    teams: Team[]
    /** Fleets per team, for naming the ship a shot sank. */
    fleets: Fleet[]
    connected?: boolean
    /** true when rendered in the standalone /feed popup window */
    detached?: boolean
}>()

const emit = defineEmits<{ replay: [shot: Shot] }>()

const router = useRouter()
const { state } = useGameData()
const { activity, teamFilter, countedOnly } = useActivity()

type Tab = 'feed' | 'battle' | 'tasks'
const tab = ref<Tab>('feed')

// Activity comes filtered from the server; completions are on /state already.
const completions = computed<TeamCompletion[]>(() =>
    (state.value?.teams ?? [])
        .filter((t) => teamFilter.value === null || t.id === teamFilter.value)
        .flatMap((t) => t.completedTasks.map((c) => ({ ...c, team: t.id }))),
)
const entries = computed(() => feedEntries(activity.value, completions.value))

// Gold found on each shot, from Port Sarim's public ledger.
const salvage = computed(() => salvageByShot(state.value?.ledger ?? []))

function salvaged(s: Shot): number {
    return salvage.value.get(`${s.attackerTeamId}:${s.coord}`) ?? 0
}

// Shots arrive oldest-first; the tab reads newest-first.
const battle = computed(() => [...props.shots].reverse())

const tabs = computed(() => [
    { key: 'feed' as const, label: 'Live Feed', count: null },
    { key: 'battle' as const, label: 'Battles', count: String(battle.value.length) },
    { key: 'tasks' as const, label: 'Tasks', count: null },
])

function teamName(id: number): string {
    return props.teams.find((t) => t.id === id)?.name ?? `Team ${id}`
}

function teamColorOf(id: number): string {
    return props.teams.length ? teamColor(props.teams, id) : 'var(--color-fg)'
}

function shotMarker(result: Shot['result']): string {
    return result === 'sunk' ? '☠' : result === 'hit' ? '✕' : result === 'decoy' ? '◇' : '◌'
}

function resultLabel(s: Shot): string {
    if (s.result === 'sunk' && s.sunkShipKey) {
        return `SUNK · ${shipDisplayName(props.fleets, s.targetTeamId, s.sunkShipKey)}`
    }
    return s.result.toUpperCase()
}

// Built once: `toLocaleTimeString` with options constructs a fresh Intl
// formatter on every call, and this runs for every row on every re-render.
const TIME_FORMAT = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' })

function formatTime(ts: string): string {
    const d = new Date(ts)
    return Number.isNaN(d.getTime()) ? ts : TIME_FORMAT.format(d)
}

function popOut() {
    const href = router.resolve({ name: 'Feed' }).href
    window.open(href, 'battleships-feed', 'popup,width=460,height=860')
}
</script>
