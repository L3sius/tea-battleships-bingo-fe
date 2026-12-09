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
            <button v-if="!detached" type="button" class="live-feed-popout" aria-label="Pop out"
                title="Pop out: open this feed in its own window, handy for a second monitor or a stream overlay" @click="popOut">
                ⧉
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

        <!-- Battles: every shot and power-up from both teams. Rare, so they get their own tab instead of drowning in drops. -->
        <template v-else-if="tab === 'battle'">
            <div class="feed-filters">
                <div class="feed-segments neutral" role="group" aria-label="Show in battles">
                    <button v-for="f in battleFilters" :key="f.key" type="button" class="feed-segment"
                        :aria-pressed="battleFilter === f.key" @click="battleFilter = f.key">
                        {{ f.label }} <span class="feed-segment-count">{{ f.count }}</span>
                    </button>
                </div>
            </div>
            <div v-if="battleRows.length === 0" class="feed-empty">
                {{ battleFilter === 'powerups' ? 'No power-ups used yet.' : 'No shots fired yet.' }}</div>
            <div v-else class="feed-list">
                <template v-for="row in battleRows" :key="row.key">
                <div v-if="row.type === 'power'" class="feed-item feed-line feed-power"
                    :class="{ open: openLine === row.key }" :title="`${teamName(row.line.entry.team)} ${powerText(row.line)}`"
                    tabindex="0" role="button" :aria-expanded="openLine === row.key" @click="toggleLine(row.key)"
                    @keydown.enter.prevent="toggleLine(row.key)" @keydown.space.prevent="toggleLine(row.key)">
                    <img class="feed-power-icon" :src="ITEM_INFO[row.line.item].icon" alt="" />
                    <span class="feed-message">
                        <strong :style="{ color: teamColorOf(row.line.entry.team) }">{{ teamName(row.line.entry.team) }}</strong>
                        {{ powerText(row.line) }}
                    </span>
                    <span class="feed-time">{{ formatTime(row.line.entry.at) }}</span>
                </div>
                <template v-else-if="row.type === 'shot'">
                <!-- One line, the same size as a power-up row: who fired where, then the result. -->
                <div v-for="s in [row.shot]" :key="row.key" class="feed-item feed-line feed-shot" :class="s.result">
                    <span class="feed-marker">{{ shotMarker(s.result) }}</span>
                    <span class="feed-message">
                        <strong :style="{ color: teamColorOf(s.attackerTeamId) }">{{ teamName(s.attackerTeamId) }}</strong>
                        fired at <span class="feed-shot-coord">{{ s.coord }}</span>
                        <span class="feed-shot-result" :class="s.result">{{ resultLabel(s) }}</span>
                        <span v-if="salvaged(s)" class="feed-shot-gold"
                            :title="`${teamName(s.attackerTeamId)} salvaged ${salvaged(s)} gold from this shot`"><img
                                :src="GOLD_ICON" alt="" />+{{ salvaged(s) }}</span>
                    </span>
                    <button v-if="!detached" type="button" class="feed-replay" title="Watch this shot again"
                        aria-label="Replay this shot" @click="emit('replay', s)"><svg viewBox="0 0 8 10"
                            aria-hidden="true"><path d="M0 0L8 5L0 10Z" fill="currentColor" /></svg></button>
                    <span class="feed-time">{{ formatTime(s.firedAt) }}</span>
                </div>
                </template>
                </template>
            </div>
        </template>

        <!-- Live Feed: every team's Dink activity and completed tasks. Thousands of lines, so it filters. -->
        <template v-else>
            <div class="feed-filters">
                <!-- Full-width segments: team names can run to three words, so they wrap
                     inside an equal share of the row instead of overflowing as chips. -->
                <div class="feed-segments" role="group" aria-label="Show activity from">
                    <button type="button" class="feed-segment" :aria-pressed="teamFilter === null" @click="teamFilter = null">
                        All
                    </button>
                    <button v-for="t in mineFirst(teams, me?.team, (x) => x.id)" :key="t.id" type="button" class="feed-segment"
                        :aria-pressed="teamFilter === t.id" :style="{ '--chip-color': teamColorOf(t.id) }"
                        @click="teamFilter = t.id">
                        {{ t.name }}
                    </button>
                </div>
            </div>
            <div v-if="entries.length === 0" class="feed-empty">Waiting for the first drop…</div>
            <!-- One line per event. A line too long for the panel ends in "…": hover
                 for all of it, or click / tap the row to unfold it. -->
            <div v-else class="feed-list">
                <template v-for="e in entries" :key="e.key">
                    <div v-if="e.type === 'task'" class="feed-item feed-act feed-line completion"
                        :class="{ open: openLine === e.key }" :title="lineText(e)" tabindex="0" role="button"
                        :aria-expanded="openLine === e.key" @click="toggleLine(e.key)"
                        @keydown.enter.prevent="toggleLine(e.key)" @keydown.space.prevent="toggleLine(e.key)">
                        <span class="feed-marker" aria-hidden="true">✓</span>
                        <!-- What the task really paid ("+1 bullet", "+2 bullets", "plundered"), as a
                             badge: red when Plunder took all of it. Folded, the badge comes before
                             the task name, so a long name is what gets cut, not the reward. -->
                        <span class="feed-message">
                            <strong :style="{ color: teamColorOf(e.team) }">{{ e.by ?? `An admin (${teamName(e.team)})` }}</strong>
                            <template v-if="openLine === e.key"> completed <strong>{{ e.name }}</strong>
                                <span class="feed-bullet" :class="{ plundered: !e.reward.startsWith('+') }">{{ e.reward }}</span></template>
                            <template v-else> <span class="feed-bullet" :class="{ plundered: !e.reward.startsWith('+') }">{{ e.reward }}</span>
                                <strong>{{ e.name }}</strong></template>
                        </span>
                        <span class="feed-time">{{ formatTime(e.at) }}</span>
                    </div>
                    <!-- A drop that counted towards a task gets a green icon. -->
                    <div v-else-if="e.type === 'activity'" class="feed-item feed-act feed-line" :class="[e.line.tone,
                        { open: openLine === e.key, counted: e.item.counted }]" :title="lineText(e)" tabindex="0" role="button"
                        :aria-expanded="openLine === e.key" @click="toggleLine(e.key)"
                        @keydown.enter.prevent="toggleLine(e.key)" @keydown.space.prevent="toggleLine(e.key)">
                        <span class="feed-marker" aria-hidden="true">{{ e.line.icon }}</span>
                        <span class="feed-message">
                            <strong :style="{ color: teamColorOf(e.team) }">{{ e.item.member ?? e.item.rsn }}</strong>
                            <template v-if="openLine === e.key">{{ e.line.text }}</template>
                            <!-- Folded: the item bright, where it came from dimmer. -->
                            <template v-else>
                                <span class="feed-what">{{ compactLine(e.item.observation).what }}</span>
                                <span v-if="compactLine(e.item.observation).where" class="feed-where">
                                    {{ compactLine(e.item.observation).where }}</span>
                            </template>
                            <!-- The value (gp, a kill time) only once unfolded: the folded line is who and what. -->
                            <span v-if="e.line.detail && openLine === e.key" class="feed-detail">{{ e.line.detail }}</span>
                            <span v-if="e.item.counted" class="sr-only"> (counted towards a task)</span>
                        </span>
                        <span class="feed-time">{{ formatTime(e.at) }}</span>
                    </div>
                </template>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import '@/assets/liveFeed.css'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { Fleet, Shot, Team } from '@/utils/gameModel'
import { teamColor } from '@/utils/teamColors'
import { shipDisplayName } from '@/utils/wrecks'
import { compactLine, feedEntries, type FeedEntry, type TeamCompletion } from '@/utils/feedEntries'
import TaskList from '@/components/TaskList.vue'
import { useActivity } from '@/composables/useActivity'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { mineFirst } from '@/utils/mineFirst'
import { GOLD_ICON, ITEM_INFO, ledgerText, powerUpLines, salvageByShot, type PowerUpLine } from '@/utils/portSarim'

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
const { me } = useSession()
const { activity, teamFilter } = useActivity()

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

// The one row unfolded to its full text, if any.
const openLine = ref<string | null>(null)
function toggleLine(key: string) {
    openLine.value = openLine.value === key ? null : key
}

/** The whole line as plain text: the row's tooltip, for when it's cut short. */
function lineText(e: FeedEntry): string {
    if (e.type === 'task') return `${e.by ?? `An admin (${teamName(e.team)})`} completed ${e.name}: ${e.reward}`
    const who = `${e.item.member ?? e.item.rsn} (${teamName(e.team)})`
    const counted = e.item.counted ? ' · counted towards a task' : ''
    return `${who} ${e.line.text}${e.line.detail ? ' ' + e.line.detail : ''}${counted}`
}

// Shots arrive oldest-first; the tab reads newest-first.
const battle = computed(() => [...props.shots].reverse())
const powerUps = computed(() => powerUpLines(state.value?.ledger ?? []))

type BattleFilter = 'all' | 'shots' | 'powerups'
const battleFilter = ref<BattleFilter>('all')
const battleFilters = computed(() => [
    { key: 'all' as const, label: 'All', count: battle.value.length + powerUps.value.length },
    { key: 'shots' as const, label: 'Shots', count: battle.value.length },
    { key: 'powerups' as const, label: 'Power-ups', count: powerUps.value.length },
])

type BattleRow = { type: 'shot'; key: string; at: string; shot: Shot } | { type: 'power'; key: string; at: string; line: PowerUpLine }
const battleRows = computed<BattleRow[]>(() => {
    const shots: BattleRow[] = battleFilter.value === 'powerups' ? [] : battle.value.map((s) => ({
        type: 'shot', key: `${s.attackerTeamId}:${s.coord}`, at: s.firedAt, shot: s,
    }))
    const powers: BattleRow[] = battleFilter.value === 'shots' ? [] : powerUps.value.map((line, i) => ({
        type: 'power', key: `p:${powerUps.value.length - i}`, at: line.entry.at, line,
    }))
    // Newest first. Parsed: the API drops trailing zero fractions of a second.
    return [...shots, ...powers].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
})

function powerText(line: PowerUpLine): string {
    return ledgerText(line.entry, {
        team: teamName,
        ship: (teamId, key) => shipDisplayName(props.fleets, teamId, key),
    })
}

// The task list is secret until the game starts (the server sends none), so its tab waits too.
const tasksOpen = computed(() => !!state.value && state.value.phase !== 'setup')
const tabs = computed(() => [
    // "Feed": the panel's own title already says Live Feed.
    { key: 'feed' as const, label: 'Feed', count: null },
    { key: 'battle' as const, label: 'Battles', count: String(battle.value.length + powerUps.value.length) },
    ...(tasksOpen.value ? [{ key: 'tasks' as const, label: 'Tasks', count: null }] : []),
])
// An admin undoing the start takes the tab away again.
watch(tasksOpen, (open) => {
    if (!open && tab.value === 'tasks') tab.value = 'feed'
})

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
// "17:15": the time sits at the end of a one-line row, so it's kept short.
const TIME_FORMAT = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function formatTime(ts: string): string {
    const d = new Date(ts)
    return Number.isNaN(d.getTime()) ? ts : TIME_FORMAT.format(d)
}

function popOut() {
    const href = router.resolve({ name: 'Feed' }).href
    window.open(href, 'battleships-feed', 'popup,width=460,height=860')
}
</script>
