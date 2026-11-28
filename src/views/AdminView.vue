<template>
    <div class="admin-view">
        <h1 class="admin-title">Admin</h1>

        <form v-if="!adminCode" class="admin-card admin-login" @submit.prevent="login">
            <label class="admin-label" for="admin-code">Admin code</label>
            <input id="admin-code" v-model="codeInput" type="password" class="admin-input" autocomplete="off" />
            <button type="submit" class="admin-btn primary" :disabled="!codeInput.trim()">Log in</button>
            <p v-if="error" class="admin-error">{{ error }}</p>
        </form>

        <template v-else-if="overview">
            <div class="admin-toolbar">
                <span class="admin-phase" :class="overview.state.phase">{{ phaseLabel }}</span>
                <!-- Start only appears once it would work: two teams, both fleets fully placed. -->
                <button v-if="canStart" type="button" class="admin-btn primary"
                    @click="confirmRun('Start the game? Fleets lock and tasks start counting.', { type: 'start_game' })">
                    Start game
                </button>
                <span v-else-if="overview.state.phase === 'setup'" class="admin-hint">{{ startBlocker }}</span>
                <button v-if="overview.state.phase === 'running'" type="button" class="admin-btn danger"
                    @click="confirmRun('End the game now and score it on ships sunk?', { type: 'end_game' })">
                    End game
                </button>
                <span class="admin-spacer" />
                <button type="button" class="admin-btn" @click="load">Refresh</button>
                <button type="button" class="admin-btn" @click="adminLogout">Log out</button>
            </div>

            <p v-if="error" class="admin-error" @click="error = null">{{ error }}</p>

            <div v-if="newCode" class="admin-card admin-code-reveal">
                <p>
                    New code for <strong>{{ newCode.team }}</strong>. It won’t be shown again, so copy it now and send
                    it to the captain:
                </p>
                <code class="admin-code">{{ newCode.code }}</code>
                <button type="button" class="admin-btn" @click="newCode = null">I’ve saved it</button>
            </div>

            <form v-if="overview.state.phase === 'setup' && overview.teams.length < 2" class="admin-card admin-inline"
                @submit.prevent="createTeam">
                <label class="admin-label" for="new-team">New team</label>
                <input id="new-team" v-model="teamName" class="admin-input" placeholder="Team name" />
                <button type="submit" class="admin-btn primary" :disabled="!teamName.trim()">Create</button>
            </form>

            <section v-for="team in overview.teams" :key="team.id" class="admin-card">
                <header class="admin-team-head">
                    <h2 class="admin-team-name">{{ team.name }}</h2>
                    <template v-if="overview.state.phase === 'setup'">
                        <span v-if="fleetReady(team)" class="admin-fleet-badge ready">Fleet ready ✓</span>
                        <span v-else class="admin-fleet-badge">{{ placedCount(team) }} / {{ team.ships.length }} ships placed</span>
                    </template>
                    <span class="admin-team-stat">{{ team.completedTasks.length }} tasks</span>
                    <span class="admin-team-stat">{{ team.bullets }} / {{ team.bulletsEarned }} bullets left</span>
                    <span class="admin-spacer" />
                    <button v-if="overview.state.phase === 'setup'" type="button" class="admin-btn"
                        :class="{ primary: editingFleet === team.id }" @click="toggleFleet(team.id)">
                        {{ editingFleet === team.id ? 'Close fleet' : 'Edit fleet' }}
                    </button>
                    <button type="button" class="admin-btn" @click="rename(team.id, team.name)">Rename</button>
                    <button type="button" class="admin-btn"
                        @click="confirmRun(`Reset ${team.name}'s code? The old one stops working at once.`, { type: 'reset_team_code', team: team.id }, team.name)">
                        Reset code
                    </button>
                </header>

                <!-- Placing ships for a team, e.g. when its captain can't. Same board and rules as the captain's. -->
                <div v-if="editingFleet === team.id && overview.state.phase === 'setup'" class="admin-fleet">
                    <div class="admin-fleet-ships">
                        <button v-for="ship in team.ships" :key="ship.key" type="button" class="admin-chip admin-ship"
                            :class="{ placed: !!ship.cells, selected: ship.key === placing }"
                            @click="placing = ship.key === placing ? null : ship.key">
                            {{ ship.name }} ({{ ship.length }})
                        </button>
                    </div>
                    <div v-if="placing" class="admin-inline">
                        <button type="button" class="admin-btn" @click="orientation = orientation === 'h' ? 'v' : 'h'">
                            ⟳ {{ orientation === 'h' ? 'Across' : 'Down' }}
                        </button>
                        <button v-if="team.ships.find((s) => s.key === placing)?.cells" type="button" class="admin-btn danger"
                            @click="run({ type: 'remove_ship', team: team.id, ship: placing })">
                            Take off board
                        </button>
                        <span class="admin-hint">Click the board where the bow goes.</span>
                    </div>
                    <div class="admin-fleet-board" :style="{ '--cols': rules?.board.width ?? 10, '--rows': rules?.board.height ?? 10 }">
                        <BattleshipBoard :owner-id="team.id" :teams="teams" :shape="rules?.board ?? null" :shots="[]"
                            :fleet="[]" :own-ships="team.ships" can-place :selected="placing" :orientation="orientation"
                            @select="placing = $event" @place="(ship, bow, o) => placeFor(team.id, ship, bow, o)" />
                    </div>
                </div>

                <table class="admin-table">
                    <thead>
                        <tr><th>Member</th><th>Accounts</th><th>Dink posts</th><th>Last post</th><th></th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="m in team.members" :key="m.name">
                            <td>{{ m.name }}</td>
                            <td>
                                <span v-for="a in m.accounts" :key="a" class="admin-chip">
                                    {{ a }}
                                    <button type="button" class="admin-chip-x" :title="`Remove ${a}`"
                                        @click="confirmRun(`Remove the account ${a}?`, { type: 'remove_account', team: team.id, rsn: a })">✕</button>
                                </span>
                                <button type="button" class="admin-link" @click="addAccount(team.id, m.name)">+ account</button>
                            </td>
                            <td>{{ m.dinkPosts }}</td>
                            <td :class="{ 'admin-warn': !m.lastDinkPost }">{{ m.lastDinkPost ? formatTime(m.lastDinkPost) : 'never' }}</td>
                            <td>
                                <button type="button" class="admin-link danger"
                                    @click="confirmRun(`Remove ${m.name} from ${team.name}?`, { type: 'remove_member', team: team.id, name: m.name })">
                                    Remove
                                </button>
                            </td>
                        </tr>
                    </tbody>
                </table>

                <form class="admin-inline" @submit.prevent="addMember(team.id)">
                    <input v-model="memberInput[team.id]" class="admin-input" placeholder="New member's RSN" />
                    <button type="submit" class="admin-btn" :disabled="!memberInput[team.id]?.trim()">Add member</button>
                </form>

                <form v-if="overview.state.phase === 'running'" class="admin-inline"
                    @submit.prevent="completeTask(team.id)">
                    <select v-model="taskPick[team.id]" class="admin-input">
                        <option value="" disabled>Complete a task by hand…</option>
                        <option v-for="t in openTasks(team.completedTasks)" :key="t.id" :value="t.id">{{ t.name }}</option>
                    </select>
                    <select v-model="creditPick[team.id]" class="admin-input">
                        <option value="">No credit</option>
                        <option v-for="m in team.members" :key="m.name" :value="m.name">{{ m.name }}</option>
                    </select>
                    <button type="submit" class="admin-btn" :disabled="!taskPick[team.id]">Complete</button>
                </form>

                <!-- Port Sarim levers, for play-testing and fixing mistakes. Every change shows in the public ledger. -->
                <div v-if="overview.state.phase === 'running' && shopItems.length" class="admin-shop">
                    <h3 class="admin-section-title">Port Sarim</h3>
                    <p class="admin-hint">
                        <strong>{{ pub(team.id)?.gold ?? 0 }} gold</strong>
                        <template v-for="line in effectLines(team)" :key="line"> · {{ line }}</template>
                    </p>
                    <p class="admin-hint">Already bought: {{ boughtSummary(team.id) }}</p>

                    <form class="admin-inline" @submit.prevent="adjustGold(team.id)">
                        <input v-model.number="goldInput[team.id]" type="number" step="1" class="admin-input admin-narrow"
                            placeholder="± gold" />
                        <button type="submit" class="admin-btn" :disabled="!goldInput[team.id]">Adjust gold</button>
                    </form>

                    <form class="admin-inline" @submit.prevent="giveItem(team.id)">
                        <select v-model="itemPick[team.id]" class="admin-input">
                            <option value="" disabled>Give an item free…</option>
                            <option v-for="i in shopItems" :key="i.key" :value="i.key">{{ ITEM_INFO[i.key].name }}</option>
                        </select>
                        <input v-if="pickedItem(team.id)?.target !== 'none' && itemPick[team.id]"
                            v-model="targetInput[team.id]" class="admin-input admin-narrow"
                            :placeholder="pickedItem(team.id)?.target === 'own' ? 'Own cell' : 'Enemy cell'" />
                        <input v-if="itemPick[team.id] === 'whiteout'" v-model="categoryInput[team.id]"
                            class="admin-input admin-narrow" placeholder="Enemy category" />
                        <button type="submit" class="admin-btn" :disabled="!canGive(team.id)">Give</button>
                    </form>

                    <form v-if="resetOptions(team).length" class="admin-inline" @submit.prevent="resetShop(team.id)">
                        <select v-model="resetPick[team.id]" class="admin-input">
                            <option value="" disabled>Clear…</option>
                            <option v-for="o in resetOptions(team)" :key="o.value" :value="o.value">{{ o.label }}</option>
                        </select>
                        <button type="submit" class="admin-btn danger" :disabled="!resetPick[team.id]">Clear</button>
                    </form>
                </div>
            </section>

            <section v-if="overview.unknownAccounts.length" class="admin-card">
                <h2 class="admin-section-title">Dink accounts on no team</h2>
                <p class="admin-hint">Dink is posting for these names, but nobody registered them. Their drops count for nobody.</p>
                <ul class="admin-list">
                    <li v-for="a in overview.unknownAccounts" :key="a.accounts[0]">
                        {{ a.accounts[0] }} · {{ a.dinkPosts }} posts · last {{ a.lastDinkPost ? formatTime(a.lastDinkPost) : '—' }}
                    </li>
                </ul>
            </section>

            <section class="admin-card">
                <h2 class="admin-section-title">History</h2>
                <p class="admin-hint">
                    Undo removes one entry and replays the rest. Anything that depended on it (a shot fired with the
                    bullet it gave) is undone too.
                </p>
                <table class="admin-table">
                    <tbody>
                        <tr v-for="j in overview.journal" :key="j.seq">
                            <td class="admin-mono">#{{ j.seq }}</td>
                            <td>{{ formatTime(j.at) }}</td>
                            <td class="admin-mono admin-command">{{ describe(j.command) }}</td>
                            <td>
                                <button type="button" class="admin-link danger" @click="revert(j.seq, j.command)">Undo</button>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </section>
        </template>
    </div>
</template>

<script setup lang="ts">
import '@/assets/adminView.css'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import * as api from '@/api/client'
import type { AdminAction, AdminOverview, AdminTeam, Orientation, ShopItemKey, ShopReset, TaskRef } from '@/api/types'
import { ITEM_INFO } from '@/utils/portSarim'
import BattleshipBoard from '@/components/BattleshipBoard.vue'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'

const { adminCode, adminLogin, adminLogout } = useSession()
const { rules, teams } = useGameData()

const overview = ref<AdminOverview | null>(null)
const error = ref<string | null>(null)
const codeInput = ref('')
const teamName = ref('')
const memberInput = reactive<Record<number, string>>({})
const taskPick = reactive<Record<number, string>>({})
const creditPick = reactive<Record<number, string>>({})
const newCode = ref<{ team: string; code: string } | null>(null)

const fleetReady = (team: AdminTeam) => team.ships.length > 0 && placedCount(team) === team.ships.length

const canStart = computed(
    () =>
        overview.value?.state.phase === 'setup' &&
        overview.value.teams.length === 2 &&
        overview.value.teams.every(fleetReady),
)

/** Why Start isn't offered yet. */
const startBlocker = computed(() => {
    const teams = overview.value?.teams ?? []
    if (teams.length < 2) return 'Create both teams to start.'
    const waiting = teams.filter((t) => !fleetReady(t))
    return `Waiting for ${waiting.map((t) => `${t.name} (${placedCount(t)}/${t.ships.length} ships)`).join(' and ')} to finish placing.`
})

// The fleet editor: one team at a time.
const editingFleet = ref<number | null>(null)
const placing = ref<string | null>(null)
const orientation = ref<Orientation>('h')

function placedCount(team: AdminTeam) {
    return team.ships.filter((s) => s.cells).length
}

function toggleFleet(team: number) {
    editingFleet.value = editingFleet.value === team ? null : team
    placing.value = null
}

async function placeFor(team: number, ship: string, bow: string, o: Orientation) {
    await run({ type: 'place_ship', team, ship, bow, orientation: o })
    if (error.value) return
    // Move straight on to the next ship still to place.
    const ships = overview.value?.teams.find((t) => t.id === team)?.ships ?? []
    placing.value = ships.find((s) => !s.cells && s.key !== ship)?.key ?? null
}

const phaseLabel = computed(() => {
    switch (overview.value?.state.phase) {
        case 'setup':
            return 'Setup: captains are placing ships'
        case 'running':
            return 'Running'
        case 'finished':
            return 'Finished'
        default:
            return ''
    }
})

function message(err: unknown) {
    return err instanceof Error ? err.message : String(err)
}

async function load() {
    if (!adminCode.value) return
    try {
        overview.value = await api.getAdminOverview(adminCode.value)
    } catch (err) {
        if (err instanceof api.ApiError && err.status === 401) adminLogout()
        error.value = message(err)
    }
}

async function login() {
    error.value = null
    try {
        await adminLogin(codeInput.value)
        codeInput.value = ''
    } catch (err) {
        error.value = err instanceof api.ApiError && err.status === 401 ? 'That code isn’t right.' : message(err)
    }
}

watch(adminCode, load)
onMounted(load)

/** Runs one action and reloads. `revealFor` names the team whose new code to show. */
async function run(action: AdminAction, revealFor?: string) {
    if (!adminCode.value) return
    error.value = null
    try {
        const result = await api.adminAction(adminCode.value, action)
        if (result.code && revealFor) newCode.value = { team: revealFor, code: result.code }
        await load()
    } catch (err) {
        error.value = message(err)
    }
}

function confirmRun(question: string, action: AdminAction, revealFor?: string) {
    if (window.confirm(question)) run(action, revealFor)
}

function createTeam() {
    const name = teamName.value.trim()
    run({ type: 'create_team', name }, name).then(() => (teamName.value = ''))
}

function rename(team: number, current: string) {
    const name = window.prompt('New team name', current)?.trim()
    if (name && name !== current) run({ type: 'rename_team', team, name })
}

// Most members play on one account named like themselves, so adding a member
// registers that RSN too; alts go through "+ account".
async function addMember(team: number) {
    const name = memberInput[team]?.trim()
    if (!name) return
    await run({ type: 'add_member', team, name })
    if (!error.value) await run({ type: 'add_account', team, member: name, rsn: name })
    memberInput[team] = ''
}

function addAccount(team: number, member: string) {
    const rsn = window.prompt(`Add an RSN (main or alt) for ${member}`)?.trim()
    if (rsn) run({ type: 'add_account', team, member, rsn })
}

function openTasks(done: string[]): TaskRef[] {
    return (overview.value?.tasks ?? []).filter((t) => !done.includes(t.id))
}

function completeTask(team: number) {
    const task = taskPick[team]
    if (!task) return
    const member = creditPick[team] || undefined
    const name = overview.value?.tasks.find((t) => t.id === task)?.name ?? task
    if (!window.confirm(`Complete “${name}” for this team? It gives them a bullet.`)) return
    run({ type: 'complete_task', team, task, member }).then(() => (taskPick[team] = ''))
}

// ── Port Sarim ──

const shopItems = computed(() => rules.value?.shop.items ?? [])
const goldInput = reactive<Record<number, number | ''>>({})
const itemPick = reactive<Record<number, ShopItemKey | ''>>({})
const targetInput = reactive<Record<number, string>>({})
const categoryInput = reactive<Record<number, string>>({})
const resetPick = reactive<Record<number, ShopReset | ''>>({})

/** The team as the public sees it: gold, effects and stock live there. */
function pub(team: number) {
    return overview.value?.state.teams.find((t) => t.id === team)
}

function effectLines(team: AdminTeam): string[] {
    const p = pub(team.id)
    if (!p) return []
    const lines: string[] = []
    if (p.shields.length) lines.push(`${p.shields.length} shield${p.shields.length === 1 ? '' : 's'} up`)
    if (p.frozenShots) lines.push(`${p.frozenShots} frozen shot${p.frozenShots === 1 ? '' : 's'}`)
    if (p.snowBlind) lines.push(`snow-blind for ${p.snowBlind === 1 ? 'the next shot' : p.snowBlind + ' shots'}`)
    if (p.plundered) lines.push(`next ${p.plundered === 1 ? 'bullet' : p.plundered + ' bullets'} plundered`)
    if (p.doubleDown) lines.push(`double down ×${p.doubleDown}`)
    const decoys = team.decoys.filter((d) => !d.revealed)
    if (decoys.length) lines.push(`decoys at ${decoys.map((d) => d.coord + (d.hit ? ' (hit)' : '')).join(', ')}`)
    return lines
}

function boughtSummary(team: number) {
    const bought = (pub(team)?.stock ?? []).filter((s) => s.left < (shopItems.value.find((i) => i.key === s.item)?.stock ?? 0))
    return bought.map((s) => ITEM_INFO[s.item].name).join(', ') || 'nothing'
}

/** Only what there is to clear right now. */
function resetOptions(team: AdminTeam): { value: ShopReset; label: string }[] {
    const p = pub(team.id)
    if (!p) return []
    const out: { value: ShopReset; label: string }[] = []
    if (p.shields.length) out.push({ value: 'shields', label: 'Shields' })
    if (team.decoys.some((d) => !d.hit)) out.push({ value: 'decoys', label: 'Unhit decoys' })
    if (p.frozenShots) out.push({ value: 'frozen_powder', label: 'Frozen powder on their cannon' })
    if (p.snowBlind) out.push({ value: 'snow_blind', label: 'Snow blindness on their gunners' })
    if (p.plundered) out.push({ value: 'plunder', label: 'Plunder waiting for their next bullet' })
    if (p.doubleDown) out.push({ value: 'double_down', label: 'Double down' })
    if (p.lifeboats) out.push({ value: 'lifeboat', label: 'Lifeboat waiting for a wreck' })
    if (p.whiteouts?.length) {
        out.push({ value: 'whiteout', label: `Whiteout on their ${p.whiteouts.map((w) => w.category).join(', ')} tasks` })
    }
    if (p.sabotaged?.length) out.push({ value: 'sabotage', label: `Sabotage on ${p.sabotaged.length} of their tasks` })
    return out
}

function pickedItem(team: number) {
    return shopItems.value.find((i) => i.key === itemPick[team])
}

function canGive(team: number) {
    const item = pickedItem(team)
    if (item?.key === 'whiteout') return !!categoryInput[team]?.trim()
    return !!item && (item.target === 'none' || !!targetInput[team]?.trim())
}

function adjustGold(team: number) {
    const amount = Number(goldInput[team])
    if (!Number.isInteger(amount) || amount === 0) return
    run({ type: 'adjust_gold', team, amount }).then(() => {
        if (!error.value) goldInput[team] = ''
    })
}

function giveItem(team: number) {
    const item = pickedItem(team)
    if (!item) return
    const target = item.target === 'none' ? undefined : targetInput[team]?.trim().toUpperCase()
    const category = item.key === 'whiteout' ? categoryInput[team]?.trim() : undefined
    run({ type: 'give_item', team, item: item.key, target, category }).then(() => {
        if (!error.value) {
            targetInput[team] = ''
            categoryInput[team] = ''
        }
    })
}

function resetShop(team: number) {
    const what = resetPick[team]
    if (!what) return
    run({ type: 'reset_shop', team, what }).then(() => (resetPick[team] = ''))
}

function revert(seq: number, command: string) {
    if (!adminCode.value || !window.confirm(`Undo #${seq} (${describe(command)})?`)) return
    api.adminRevert(adminCode.value, seq)
        .then(load)
        .catch((err) => (error.value = message(err)))
}

/** A journaled command in a line: its type plus its fields. Code hashes are left out. */
function describe(command: string): string {
    try {
        const { type, codeHash, ...rest } = JSON.parse(command) as Record<string, unknown>
        void codeHash
        const fields = Object.entries(rest)
            .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
            .join(', ')
        return fields ? `${type} (${fields})` : String(type)
    } catch {
        return command
    }
}

const TIME_FORMAT = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

function formatTime(ts: string) {
    const d = new Date(ts)
    return Number.isNaN(d.getTime()) ? ts : TIME_FORMAT.format(d)
}
</script>
