<template>
    <div v-if="overview" class="admin-pane">
        <form v-if="phase === 'setup' && overview.teams.length < 2" class="admin-card admin-inline" @submit.prevent="createTeam">
            <label class="admin-label" for="new-team">New team</label>
            <input id="new-team" v-model="teamName" class="admin-input" placeholder="Team name" />
            <button type="submit" class="admin-btn primary" :disabled="!teamName.trim()">Create</button>
        </form>

        <div class="admin-team-grid">
            <section v-for="team in overview.teams" :key="team.id" class="admin-card admin-team" :style="{ '--team': teamColorOf(team.id) }">
                <header class="admin-team-head">
                    <form v-if="renaming === team.id" class="admin-inline" @submit.prevent="saveRename(team)">
                        <input ref="renameEl" v-model="renameInput" class="admin-input" aria-label="Team name"
                            @keydown.esc="renaming = null" />
                        <button type="submit" class="admin-btn primary"
                            :disabled="!renameInput.trim() || renameInput.trim() === team.name">Save</button>
                        <button type="button" class="admin-btn ghost" @click="renaming = null">Cancel</button>
                    </form>
                    <h2 v-else class="admin-team-name">{{ team.name }}</h2>
                    <template v-if="phase === 'setup'">
                        <span v-if="fleetReady(team)" class="admin-badge ok">Fleet ready</span>
                        <span v-else class="admin-badge warn">{{ placedCount(team) }}/{{ team.ships.length }} ships placed</span>
                    </template>
                    <span class="admin-spacer" />
                    <button v-if="phase === 'setup'" type="button" class="admin-btn" :class="{ primary: editingFleet === team.id }"
                        title="Shows this team's fleet" @click="toggleFleet(team.id)">
                        {{ editingFleet === team.id ? 'Close fleet' : 'Edit fleet' }}
                    </button>
                    <button v-if="renaming !== team.id" type="button" class="admin-btn ghost" @click="startRename(team)">Rename</button>
                    <button type="button" class="admin-btn ghost" @click="resetCode(team)">Reset code</button>
                </header>

                <p class="admin-hint">
                    {{ team.members.length }} {{ team.members.length === 1 ? 'member' : 'members' }} ·
                    <span :class="{ 'admin-warn': healthSummary(team.members, now) }">
                        Dink: {{ healthSummary(team.members, now) ?? 'everyone has posted lately' }}
                    </span>
                </p>

                <!-- Placing ships for a team, e.g. when its captain can't. Same board and rules as the captain's. -->
                <div v-if="editingFleet === team.id && phase === 'setup'" class="admin-fleet">
                    <div class="admin-chips">
                        <button v-for="ship in team.ships" :key="ship.key" type="button" class="admin-chip-btn"
                            :class="{ placed: !!ship.cells }" :aria-pressed="ship.key === placing"
                            @click="placing = ship.key === placing ? null : ship.key">
                            {{ ship.name }} <span class="admin-chip-count">{{ ship.length }}</span>
                        </button>
                    </div>
                    <div v-if="placing" class="admin-inline">
                        <button type="button" class="admin-btn" @click="rotation = nextRotation(rotation)">
                            ⟳ Turn {{ rotation }}°
                        </button>
                        <button v-if="team.ships.find((s) => s.key === placing)?.cells" type="button" class="admin-btn danger"
                            @click="takeOff(team, placing)">
                            Take off board
                        </button>
                        <span class="admin-hint">Click the board where it goes.</span>
                    </div>
                    <div class="admin-board-frame" :style="{ '--cols': rules?.board.width ?? 10, '--rows': rules?.board.height ?? 10 }">
                        <BattleshipBoard :owner-id="team.id" :teams="teams" :shape="rules?.board ?? null" :shots="[]"
                            :fleet="[]" :own-ships="team.ships" can-place :selected="placing" :rotation="rotation"
                            @select="placing = $event" @place="(ship, at, r) => placeFor(team, ship, at, r)" />
                    </div>
                </div>

                <table class="admin-table">
                    <thead>
                        <tr><th>Member</th><th>Accounts</th><th class="num">Posts</th><th>Last post</th><th></th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="m in byDinkHealth(team.members, now)" :key="m.name">
                            <td>
                                <form v-if="renamingMember === key(team, m.name)" class="admin-inline admin-inline-tight"
                                    @submit.prevent="saveMemberRename(team, m.name)">
                                    <input ref="memberRenameEl" v-model="memberRenameInput" class="admin-input admin-narrow"
                                        :aria-label="`New name for ${m.name}`" @keydown.esc="renamingMember = null" />
                                    <button type="submit" class="admin-btn"
                                        :disabled="!memberRenameInput.trim() || memberRenameInput.trim() === m.name">Save</button>
                                    <button type="button" class="admin-link" @click="renamingMember = null">Cancel</button>
                                </form>
                                <template v-else>
                                    <span class="admin-dot" :class="dinkHealth(m, now)" :title="healthTitle(m)" />{{ m.name }}
                                </template>
                            </td>
                            <td>
                                <span v-for="a in m.accounts" :key="a" class="admin-chip">
                                    {{ a }}
                                    <button type="button" class="admin-chip-x" :aria-label="`Remove ${a}`" :title="`Remove ${a}`"
                                        @click="removeAccount(team, a)">✕</button>
                                </span>
                                <form v-if="addingFor === key(team, m.name)" class="admin-inline admin-inline-tight"
                                    @submit.prevent="addAccount(team, m.name)">
                                    <input ref="accountEl" v-model="accountInput" class="admin-input admin-narrow" placeholder="RSN"
                                        :aria-label="`New account for ${m.name}`" @keydown.esc="addingFor = null" />
                                    <button type="submit" class="admin-btn" :disabled="!accountInput.trim()">Add</button>
                                    <button type="button" class="admin-link" @click="addingFor = null">Cancel</button>
                                </form>
                                <button v-else type="button" class="admin-link" @click="openAccount(team, m.name)">+ account</button>
                            </td>
                            <td class="num">{{ m.dinkPosts }}</td>
                            <td :class="{ 'admin-warn': dinkHealth(m, now) !== 'ok' }">
                                {{ m.lastDinkPost ? formatTime(m.lastDinkPost) : 'never' }}
                            </td>
                            <td class="admin-row-end admin-row-actions">
                                <button v-if="renamingMember !== key(team, m.name)" type="button" class="admin-link"
                                    @click="startMemberRename(team, m.name)">Rename</button>
                                <button type="button" class="admin-link danger" @click="removeMember(team, m.name)">Remove</button>
                            </td>
                        </tr>
                    </tbody>
                </table>

                <form class="admin-inline" @submit.prevent="addMember(team)">
                    <input v-model="memberInput[team.id]" class="admin-input" placeholder="New member's RSN"
                        :aria-label="`New member for ${team.name}`" />
                    <button type="submit" class="admin-btn" :disabled="!memberInput[team.id]?.trim()">Add member</button>
                </form>
            </section>
        </div>

        <section v-if="overview.unknownAccounts.length" class="admin-card admin-strangers">
            <h2 class="admin-section-title">Dink accounts on no team</h2>
            <p class="admin-hint">
                Dink is posting for these names, but nobody registered them, so their drops count for nobody. Assign
                each one to a member, or add it as a new member. Only posts from then on count: earlier drops need a
                task completed by hand.
            </p>
            <table class="admin-table">
                <thead>
                    <tr><th>Account</th><th class="num">Posts</th><th>Last post</th><th>Assign to</th></tr>
                </thead>
                <tbody>
                    <tr v-for="a in overview.unknownAccounts" :key="a.accounts[0]">
                        <td>{{ a.accounts[0] }}</td>
                        <td class="num">{{ a.dinkPosts }}</td>
                        <td>{{ a.lastDinkPost ? formatTime(a.lastDinkPost) : '—' }}</td>
                        <td>
                            <form class="admin-inline admin-inline-tight" @submit.prevent="assign(a.accounts[0]!)">
                                <select v-model="assignPick[a.accounts[0]!]" class="admin-input" :aria-label="`Assign ${a.accounts[0]}`">
                                    <option :value="undefined" disabled>Pick a member…</option>
                                    <optgroup v-for="team in overview.teams" :key="team.id" :label="team.name">
                                        <option v-for="m in team.members" :key="m.name" :value="`${team.id}|${m.name}`">{{ m.name }}</option>
                                        <option :value="`${team.id}|`">New member: {{ a.accounts[0] }}</option>
                                    </optgroup>
                                </select>
                                <button type="submit" class="admin-btn" :disabled="!assignPick[a.accounts[0]!]">Assign</button>
                            </form>
                        </td>
                    </tr>
                </tbody>
            </table>
        </section>

        <section class="admin-card">
            <h2 class="admin-section-title">Dink setup</h2>
            <p class="admin-hint">Players paste this into Dink’s “Dynamic Config URL” setting.</p>
            <div class="admin-inline">
                <code class="admin-url">{{ DINK_CONFIG_URL }}</code>
                <button type="button" class="admin-btn" @click="copy(DINK_CONFIG_URL, 'Dink config URL copied')">Copy</button>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, reactive, ref } from 'vue'
import { DINK_CONFIG_URL } from '@/api/client'
import type { AdminMember, AdminTeam, Rotation } from '@/api/types'
import { nextRotation } from '@/utils/shipShape'
import BattleshipBoard from '@/components/BattleshipBoard.vue'
import { useAdmin } from '@/composables/useAdmin'
import { useGameData } from '@/composables/useGameData'
import { byDinkHealth, dinkHealth, formatTime, healthSummary, QUIET_HOURS } from '@/utils/admin'
import { possessive } from '@/utils/possessive'

const { overview, run, ask, copy, teamColorOf } = useAdmin()
const { rules, teams } = useGameData()

const phase = computed(() => overview.value?.state.phase)

// "Quiet" moves with the clock, not only with new data.
const now = ref(Date.now())
const clock = setInterval(() => (now.value = Date.now()), 60_000)
onUnmounted(() => clearInterval(clock))

function healthTitle(m: AdminMember) {
    switch (dinkHealth(m, now.value)) {
        case 'never':
            return 'Dink has never posted for this member'
        case 'quiet':
            return `No Dink post for ${QUIET_HOURS}h or more`
        default:
            return 'Dink is posting'
    }
}

// ── Teams ──

const teamName = ref('')

function createTeam() {
    const name = teamName.value.trim()
    run({ type: 'create_team', name }, `Created ${name}`, name).then((ok) => ok && (teamName.value = ''))
}

const renaming = ref<number | null>(null)
const renameInput = ref('')
const renameEl = ref<HTMLInputElement[]>()

async function startRename(team: AdminTeam) {
    renaming.value = team.id
    renameInput.value = team.name
    await nextTick()
    renameEl.value?.[0]?.select()
}

async function saveRename(team: AdminTeam) {
    const name = renameInput.value.trim()
    if (await run({ type: 'rename_team', team: team.id, name }, `Renamed ${team.name} to ${name}`)) renaming.value = null
}

async function resetCode(team: AdminTeam) {
    const ok = await ask({
        title: `Reset ${possessive(team.name)} code?`,
        body: 'The old code stops working at once, for the captain and everyone firing with it.',
        confirmLabel: 'Reset code',
        danger: true,
    })
    if (ok) run({ type: 'reset_team_code', team: team.id }, `New code for ${team.name}`, team.name)
}

// ── Members and accounts ──

const memberInput = reactive<Record<number, string>>({})

// Most members play on one account named like themselves, so adding a member
// registers that RSN too; alts go through "+ account".
async function addMember(team: AdminTeam) {
    const name = memberInput[team.id]?.trim()
    if (!name) return
    if (!(await run({ type: 'add_member', team: team.id, name }, null))) return
    await run({ type: 'add_account', team: team.id, member: name, rsn: name }, `${name} joined ${team.name}`)
    memberInput[team.id] = ''
}

async function removeMember(team: AdminTeam, name: string) {
    const ok = await ask({
        title: `Remove ${name} from ${team.name}?`,
        body: 'Their accounts go too, so Dink stops counting their drops.',
        confirmLabel: 'Remove',
        danger: true,
    })
    if (ok) run({ type: 'remove_member', team: team.id, name }, `${name} left ${team.name}`)
}

const key = (team: AdminTeam, member: string) => `${team.id}|${member}`

const renamingMember = ref<string | null>(null)
const memberRenameInput = ref('')
const memberRenameEl = ref<HTMLInputElement[]>()

async function startMemberRename(team: AdminTeam, member: string) {
    renamingMember.value = key(team, member)
    memberRenameInput.value = member
    await nextTick()
    memberRenameEl.value?.[0]?.select()
}

async function saveMemberRename(team: AdminTeam, member: string) {
    const name = memberRenameInput.value.trim()
    if (await run({ type: 'rename_member', team: team.id, member, name }, `Renamed ${member} to ${name}`)) renamingMember.value = null
}

const addingFor = ref<string | null>(null)
const accountInput = ref('')
const accountEl = ref<HTMLInputElement[]>()

async function openAccount(team: AdminTeam, member: string) {
    addingFor.value = key(team, member)
    accountInput.value = ''
    await nextTick()
    accountEl.value?.[0]?.focus()
}

async function addAccount(team: AdminTeam, member: string) {
    const rsn = accountInput.value.trim()
    if (await run({ type: 'add_account', team: team.id, member, rsn }, `Registered ${rsn} for ${member}`)) addingFor.value = null
}

async function removeAccount(team: AdminTeam, rsn: string) {
    const ok = await ask({ title: `Remove the account ${rsn}?`, body: 'Dink stops counting its drops.', confirmLabel: 'Remove', danger: true })
    if (ok) run({ type: 'remove_account', team: team.id, rsn }, `Unregistered ${rsn}`)
}

// ── Dink accounts on no team ──

/** RSN → "teamId|member"; an empty member means a new member of that name. */
const assignPick = reactive<Record<string, string | undefined>>({})

async function assign(rsn: string) {
    const pick = assignPick[rsn]
    if (!pick) return
    const [teamPart, member] = pick.split('|') as [string, string]
    const team = Number(teamPart)
    const name = overview.value?.teams.find((t) => t.id === team)?.name ?? 'the team'
    if (!member && !(await run({ type: 'add_member', team, name: rsn }, null))) return
    const owner = member || rsn
    if (await run({ type: 'add_account', team, member: owner, rsn }, `${rsn} now counts for ${owner} (${name})`)) {
        delete assignPick[rsn]
    }
}

// ── Fleet editor (setup) ──

const editingFleet = ref<number | null>(null)
const placing = ref<string | null>(null)
const rotation = ref<Rotation>(0)

const placedCount = (team: AdminTeam) => team.ships.filter((s) => s.cells).length
const fleetReady = (team: AdminTeam) => team.ships.length > 0 && placedCount(team) === team.ships.length

function toggleFleet(team: number) {
    editingFleet.value = editingFleet.value === team ? null : team
    placing.value = null
}

const shipName = (team: AdminTeam, ship: string) => team.ships.find((s) => s.key === ship)?.name ?? ship

async function placeFor(team: AdminTeam, ship: string, at: string, r: Rotation) {
    if (!(await run({ type: 'place_ship', team: team.id, ship, at, rotation: r }, `Placed ${possessive(team.name)} ${shipName(team, ship)}`))) return
    // Move straight on to the next ship still to place.
    const ships = overview.value?.teams.find((t) => t.id === team.id)?.ships ?? []
    placing.value = ships.find((s) => !s.cells && s.key !== ship)?.key ?? null
}

function takeOff(team: AdminTeam, ship: string) {
    run({ type: 'remove_ship', team: team.id, ship }, `Took ${possessive(team.name)} ${shipName(team, ship)} off the board`)
}
</script>
