<template>
    <div class="admin-view">
        <form v-if="!adminCode" class="admin-card admin-login" @submit.prevent="login">
            <h1 class="admin-title">Admin</h1>
            <label class="admin-label" for="admin-code">Admin code</label>
            <input id="admin-code" v-model="codeInput" type="password" class="admin-input" autocomplete="off" />
            <button type="submit" class="admin-btn primary" :disabled="!codeInput.trim()">Log in</button>
            <p v-if="loginError" class="admin-error">{{ loginError }}</p>
        </form>

        <template v-else-if="overview">
            <header class="admin-toolbar">
                <h1 class="admin-title">Admin</h1>
                <span class="admin-phase" :class="overview.state.phase">{{ phaseLabel }}</span>
                <span class="admin-live" :class="{ on: connected }"
                    :title="connected ? 'Updates arrive as they happen' : 'Reconnecting to the live stream…'">
                    {{ connected ? 'Live' : 'Offline' }}
                </span>
                <!-- Start only appears once it would work: two teams, both fleets fully placed. -->
                <button v-if="canStart" type="button" class="admin-btn primary" @click="startGame">Start game</button>
                <span v-else-if="overview.state.phase === 'setup'" class="admin-hint">{{ startBlocker }}</span>
                <span class="admin-spacer" />
                <button type="button" class="admin-toggle" :aria-pressed="revealSecrets"
                    :title="revealSecrets ? 'Hide ship and decoy positions again' : 'Show where the ships and decoys are'"
                    @click="revealSecrets = !revealSecrets">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                        <circle cx="12" cy="12" r="3" />
                        <path v-if="!revealSecrets" d="M3 3l18 18" />
                    </svg>
                    {{ revealSecrets ? 'Positions shown' : 'Positions hidden' }}
                </button>
                <button v-if="overview.state.phase === 'running'" type="button" class="admin-btn danger" @click="endGame">
                    End game
                </button>
                <button type="button" class="admin-btn ghost" @click="adminLogout">Log out</button>
            </header>

            <div v-if="newCode" class="admin-card admin-code-reveal">
                <p>
                    New code for <strong>{{ newCode.team }}</strong>. It won’t be shown again, so copy it now and send
                    it to the captain.
                </p>
                <div class="admin-inline">
                    <code class="admin-code">{{ newCode.code }}</code>
                    <button type="button" class="admin-btn" @click="copy(newCode.code, 'Code copied')">Copy</button>
                    <span class="admin-spacer" />
                    <button type="button" class="admin-btn primary" @click="newCode = null">I’ve saved it</button>
                </div>
            </div>

            <!-- The score at a glance once play has begun. Everything here is public. -->
            <div v-if="overview.state.phase !== 'setup'" class="admin-scoreboard">
                <div v-for="t in overview.state.teams" :key="t.id" class="admin-score" :style="{ '--team': teamColorOf(t.id) }">
                    <span class="admin-score-name">{{ t.name }}</span>
                    <span class="admin-score-stats">
                        <span><b>{{ t.completedTasks.length }}</b>/{{ overview.tasks.length }} tasks</span>
                        <span><b>{{ t.bullets }}</b> bullets</span>
                        <span class="admin-gold"><b>{{ t.gold }}</b> gold</span>
                        <span><b>{{ t.fleet.filter((s) => !s.sunk).length }}</b>/{{ t.fleet.length }} afloat</span>
                    </span>
                </div>
            </div>

            <nav class="admin-tabs" aria-label="Admin sections">
                <button v-for="t in tabs" :key="t.key" type="button" class="admin-tab" :aria-current="tab === t.key ? 'page' : undefined"
                    @click="tab = t.key">
                    {{ t.label }}<span v-if="t.badge" class="admin-tab-badge" :title="t.badgeTitle">{{ t.badge }}</span>
                </button>
            </nav>

            <AdminTeams v-if="tab === 'teams'" />
            <AdminTasks v-else-if="tab === 'tasks'" />
            <AdminShop v-else-if="tab === 'shop'" />
            <AdminBoard v-else-if="tab === 'board'" />
            <AdminHistory v-else-if="tab === 'history'" />
        </template>

        <p v-else class="admin-hint">Loading…</p>

        <Teleport to="body">
            <div class="admin-toasts" aria-live="polite">
                <div v-for="t in toasts" :key="t.id" class="admin-toast" :class="t.kind" role="status">
                    <span>{{ t.text }}</span>
                    <button type="button" class="admin-toast-x" aria-label="Dismiss" @click="dismiss(t.id)">✕</button>
                </div>
            </div>
        </Teleport>

        <AdminConfirm />
    </div>
</template>

<script setup lang="ts">
import '@/assets/adminView.css'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import * as api from '@/api/client'
import type { AdminTeam } from '@/api/types'
import { useAdmin } from '@/composables/useAdmin'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import AdminBoard from '@/components/admin/AdminBoard.vue'
import AdminConfirm from '@/components/admin/AdminConfirm.vue'
import AdminHistory from '@/components/admin/AdminHistory.vue'
import AdminShop from '@/components/admin/AdminShop.vue'
import AdminTasks from '@/components/admin/AdminTasks.vue'
import AdminTeams from '@/components/admin/AdminTeams.vue'

const { adminCode, adminLogin, adminLogout } = useSession()
const { state, connected, rules } = useGameData()
const { overview, toasts, newCode, revealSecrets, load, run, ask, copy, dismiss, teamColorOf } = useAdmin()

const codeInput = ref('')
const loginError = ref<string | null>(null)

async function login() {
    loginError.value = null
    try {
        await adminLogin(codeInput.value)
        codeInput.value = ''
    } catch (err) {
        loginError.value =
            err instanceof api.ApiError && err.status === 401 ? 'That code isn’t right.' : err instanceof Error ? err.message : String(err)
    }
}

// ── Live ──
// The public stream moves /state on every game change (a revert sends a
// resync, which does too), so the overview follows its seq. Dink posts that
// count for nothing don't stream, so a slow poll keeps the post counts fresh.
// A busy game moves seq every few seconds, and a reload per move once took the
// API down (Dec 22), so the overview follows at most every RELOAD_MS. Admin
// actions still reload at once (useAdmin's run).
const RELOAD_MS = 10_000
let reloadTimer: ReturnType<typeof setTimeout> | undefined
let lastLoad = 0
function loadSoon() {
    if (reloadTimer) return
    // Held until the load finishes, so a slow one never has another start beside it.
    reloadTimer = setTimeout(
        async () => {
            await load()
            lastLoad = Date.now()
            reloadTimer = undefined
        },
        Math.max(300, lastLoad + RELOAD_MS - Date.now()),
    )
}
watch(() => state.value?.seq, loadSoon)
watch(adminCode, load)

let poll: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    load()
    poll = setInterval(() => {
        if (document.visibilityState === 'visible') loadSoon()
    }, 30_000)
})
onUnmounted(() => {
    clearInterval(poll)
    clearTimeout(reloadTimer)
})

// ── Game controls ──

const placedCount = (team: AdminTeam) => team.ships.filter((s) => s.cells).length
const fleetReady = (team: AdminTeam) => team.ships.length > 0 && placedCount(team) === team.ships.length

const canStart = computed(
    () => overview.value?.state.phase === 'setup' && overview.value.teams.length === 2 && overview.value.teams.every(fleetReady),
)

/** Why Start isn't offered yet. */
const startBlocker = computed(() => {
    const teams = overview.value?.teams ?? []
    if (teams.length < 2) return 'Create both teams to start.'
    const waiting = teams.filter((t) => !fleetReady(t))
    return `Waiting for ${waiting.map((t) => `${t.name} (${placedCount(t)}/${t.ships.length} ships)`).join(' and ')} to finish placing.`
})

const phaseLabel = computed(() => {
    switch (overview.value?.state.phase) {
        case 'setup':
            return 'Setup'
        case 'running':
            return 'Running'
        case 'finished':
            return 'Finished'
        default:
            return ''
    }
})

async function startGame() {
    const ok = await ask({ title: 'Start the game?', body: 'Fleets lock and tasks start counting.', confirmLabel: 'Start game' })
    if (ok) run({ type: 'start_game' }, 'The game has started')
}

async function endGame() {
    const ok = await ask({
        title: 'End the game now?',
        body: 'It is scored on ships sunk, as if time had run out. Only an undo in History brings it back.',
        confirmLabel: 'End game',
        danger: true,
    })
    if (ok) run({ type: 'end_game' }, 'The game has ended')
}

// ── Tabs ──
// Only the sections with something to do in this phase. The open one lives in
// the URL, so a reload stays put.

type TabKey = 'teams' | 'tasks' | 'shop' | 'board' | 'history'

const tabs = computed(() => {
    const phase = overview.value?.state.phase
    const strangers = overview.value?.unknownAccounts.length ?? 0
    const list: { key: TabKey; label: string; badge?: number; badgeTitle?: string }[] = [
        {
            key: 'teams',
            label: 'Teams',
            badge: strangers || undefined,
            badgeTitle: `${strangers} Dink ${strangers === 1 ? 'account' : 'accounts'} on no team`,
        },
    ]
    if (phase === 'running') list.push({ key: 'tasks', label: 'Tasks' })
    if (phase === 'running' && rules.value?.shop.items.length) list.push({ key: 'shop', label: 'Port Sarim' })
    if (phase && phase !== 'setup') list.push({ key: 'board', label: 'Board' })
    list.push({ key: 'history', label: 'History' })
    return list
})

const route = useRoute()
const router = useRouter()

const tab = computed<TabKey>({
    get: () => {
        const asked = route.query.tab
        return tabs.value.find((t) => t.key === asked)?.key ?? 'teams'
    },
    set: (key) => {
        router.replace({ query: { ...route.query, tab: key === 'teams' ? undefined : key } })
    },
})
</script>
