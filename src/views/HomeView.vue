<template>
    <div class="home-container">
        <div v-if="errorMessage" class="connection-banner" @click="errorMessage = null">
            {{ errorMessage }} <span class="dismiss">(dismiss)</span>
        </div>

        <div v-if="finishedLine" class="game-over-banner">{{ finishedLine }}</div>

        <div class="game-layout">
            <LiveFeed class="layout-left" :shots="shots" :teams="teams" :fleets="fleets" :connected="connected"
                @replay="replayShot" />

            <div class="layout-center" :style="{ '--cols': rules?.board.width ?? 10, '--rows': rules?.board.height ?? 10 }">
                <div v-if="viewedTeam !== null" class="board-caption">
                    <!-- A pennant in the team's colour, so whose board this is shows at a glance. -->
                    <span class="board-caption-label">Waters of</span>
                    <span class="board-caption-title" :style="{ '--team': teamColorOf(viewedTeam) }"
                        :title="`${possessive(teamNameOf(viewedTeam))} waters`">{{ teamNameOf(viewedTeam) }}</span>
                    <span class="board-caption-hint">{{ boardHint }}</span>
                    <span v-if="me && state?.phase === 'running'" class="board-bullets" :class="{ empty: me.bullets === 0, full: bulletsFull }"
                        :title="bulletsFull ? `You can’t hold more than ${state.bulletCap}: the next task’s bullet is lost` : `${me.bulletsEarned} earned from tasks`">
                        {{ bulletCount(me.bullets, state.bulletCap) }}
                    </span>
                    <RouterLink v-if="me && state?.phase === 'running' && rules?.shop.items.length" to="/port-sarim"
                        class="board-gold" title="Spend it at Port Sarim">
                        {{ me.gold }} gold
                    </RouterLink>
                    <Legend />
                </div>

                <BattleshipBoard :owner-id="viewedTeam" :teams="teams" :shape="rules?.board ?? null" :shots="shots"
                    :fleet="viewedFleet" :own-ships="viewingOwn ? me!.ships : null" :can-place="canPlace"
                    :selected="placing" :rotation="rotation" :can-fire="canFireHere" :bullets="me?.bullets ?? 0"
                    :force-attack-type="forceAttackType" :last-shot-fired="lastShotFired" :on-fire="fireAt"
                    :hidden-shot-keys="inFlightKeys" :replay="replay" :shields="viewedShields" :sonars="viewedSonars"
                    :decoys="viewingOwn ? me!.decoys : null" @fire-result="handleFireResult" @animating="boardAnimating = $event"
                    @shot-claimed="claimLanding" @shot-landed="landShot" @place="placeShip" @select="selectShip" />
            </div>

            <div class="layout-right">
                <TeamShipStatus :teams="teams" :fleets="fleets" :shots="shots" :pending-attacks="pendingAttacks"
                    :selected-team-id="viewedTeam" :my-team-id="me?.team ?? null" :placement="placement"
                    @update:selected-team-id="pickTeam" @select="selectShip" @rotate="rotate" @remove="removeShip" />
            </div>
        </div>

        <Transition name="toast-fade">
            <div v-if="toast" class="toast" :class="toast.kind">{{ toast.message }}</div>
        </Transition>

        <Transition name="follow-fade">
            <div v-if="followTeam !== null" class="follow-notice" role="status">
                <span v-if="returnIn === null">
                    Switched to <strong :style="{ color: teamColorOf(followTeam) }">{{ teamNameOf(followTeam) }}</strong>’s
                    waters to watch the attack
                </span>
                <span v-else>
                    Back to <strong :style="{ color: teamColorOf(selectedTeam) }">{{ teamNameOf(selectedTeam) }}</strong>
                    in {{ returnIn }}s
                </span>
                <button type="button" class="follow-notice-back" @click="stopFollowing">Back now</button>
            </div>
        </Transition>

        <GossipChat />
        <RightNowTab :attacking="pendingAttacks.length > 0 || boardAnimating" />

        <div v-if="isDev" class="dev-attack-toggle">
            <span class="dev-attack-label">DEV: Attack Style</span>
            <button v-for="opt in attackStyleOptions" :key="opt ?? 'random'" type="button"
                :class="{ active: forceAttackType === opt }" @click="forceAttackType = opt">
                {{ opt ?? 'random' }}
            </button>
        </div>
    </div>
</template>

<script setup lang="ts">
import '@/assets/homeView.css'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import * as api from '@/api/client'
import type { Rotation } from '@/api/types'
import { nextRotation } from '@/utils/shipShape'
import LiveFeed from '@/components/LiveFeed.vue'
import BattleshipBoard from '@/components/BattleshipBoard.vue'
import TeamShipStatus from '@/components/TeamShipStatus.vue'
import Legend from '@/components/Legend.vue'
import GossipChat from '@/components/GossipChat.vue'
import RightNowTab from '@/components/RightNowTab.vue'
import { useGameData, type ShotFiredSignal } from '@/composables/useGameData'
import { opponentOf, type Shot } from '@/utils/gameModel'
import { sonarsBy } from '@/utils/portSarim'
import { bulletCount, wouldLose } from '@/utils/bulletCap'
import { RouterLink } from 'vue-router'
import { useSession } from '@/composables/useSession'
import { autoSwitch } from '@/utils/autoSwitch'
import { teamColor } from '@/utils/teamColors'
import { shipDisplayName } from '@/utils/wrecks'
import { possessive } from '@/utils/possessive'
import { ATTACK_TYPES, type AttackType } from '@/utils/attackTypes'

// Shots and fleets are the in-flight-masked versions (see useGameData), so no
// result shows anywhere on this page before its shell lands.
const {
    rules,
    state,
    teams,
    visibleFleets: fleets,
    visibleShots: shots,
    errorMessage,
    connected,
    lastShotFired,
    pendingAttacks,
    inFlightKeys,
    claimLanding,
    landShot,
    fireAt,
    refreshMe,
} = useGameData()
const { me, teamCode } = useSession()

const isDev = import.meta.env.DEV

// Dev-only: pin every shot to one attack style for testing instead of the
// seed-derived pick.
const attackStyleOptions = [null, ...ATTACK_TYPES] as const
const forceAttackType = ref<AttackType | null>(null)

// The waters you're viewing are remembered across refreshes.
const STORED_TEAM_KEY = 'bb:selected-team'

function readStoredTeam(): number | null {
    try {
        const raw = localStorage.getItem(STORED_TEAM_KEY)
        const n = raw === null ? NaN : Number(raw)
        return Number.isInteger(n) ? n : null
    } catch {
        return null
    }
}

const selectedTeam = ref<number | null>(readStoredTeam())

// Once teams load, keep a cached selection if it's still a real team; otherwise
// fall back to your own team, or the first.
watch(
    [teams, () => me.value?.team],
    ([list, mine]) => {
        if (!list.length) return
        const stillValid = selectedTeam.value !== null && list.some((t) => t.id === selectedTeam.value)
        if (!stillValid) selectedTeam.value = mine ?? list[0]!.id
    },
    { immediate: true },
)

// Logging in shows your own waters: your fleet, and where the enemy has fired.
watch(
    () => me.value?.team,
    (mine, before) => {
        if (mine !== undefined && mine !== before) selectedTeam.value = mine
    },
)

watch(selectedTeam, (id) => {
    try {
        if (id === null) localStorage.removeItem(STORED_TEAM_KEY)
        else localStorage.setItem(STORED_TEAM_KEY, String(id))
    } catch {
        // best-effort — a blocked localStorage just means no persistence
    }
})

// ── Auto-switch ──
// `selectedTeam` is the player's own pick and is saved; `followTeam` is a
// temporary board shown while an attack plays out, and is never saved. A shot
// lands in its target's waters, so that's the board to follow.
const followTeam = ref<number | null>(null)
const viewedTeam = computed(() => followTeam.value ?? selectedTeam.value)
const boardAnimating = ref(false)

const RETURN_DELAY_MS = 5000
const returnAt = ref<number | null>(null)
const now = ref(Date.now())
let returnTimer: ReturnType<typeof setTimeout> | undefined
let tickTimer: ReturnType<typeof setInterval> | undefined

const returnIn = computed(() =>
    returnAt.value === null ? null : Math.max(1, Math.ceil((returnAt.value - now.value) / 1000)),
)

function cancelReturn() {
    clearTimeout(returnTimer)
    clearInterval(tickTimer)
    returnAt.value = null
}

function stopFollowing() {
    cancelReturn()
    followTeam.value = null
}

// A manual pick always wins over following.
function pickTeam(id: number) {
    stopFollowing()
    selectedTeam.value = id
}

function teamNameOf(id: number | null) {
    return teams.value.find((t) => t.id === id)?.name ?? 'your team'
}

function teamColorOf(id: number | null) {
    return id === null ? undefined : teamColor(teams.value, id)
}

const attackKey = (a: { attackerTeamId: number; coord: string }) => `${a.attackerTeamId}:${a.coord}`
const seenAttacks = new Set<string>()

// A new attack's countdown just started: go watch it land. Also checked on mount, since
// auto-switch brings players here from other pages with the countdown already running.
function followFreshAttacks() {
    const fresh = pendingAttacks.value.filter((a) => !seenAttacks.has(attackKey(a)))
    for (const a of fresh) seenAttacks.add(attackKey(a))
    const latest = fresh[fresh.length - 1]
    if (!latest || !autoSwitch.value) return
    if (latest.targetTeamId === viewedTeam.value) {
        // Already on that board — just hold off returning until it plays out.
        cancelReturn()
        return
    }
    // Never pull someone away from an attack they're already watching,
    // including their own shot counting down, or from placing ships.
    if (boardAnimating.value || pendingAttacks.value.some((a) => a.targetTeamId === viewedTeam.value)) return
    if (placing.value) return
    cancelReturn()
    followTeam.value = latest.targetTeamId === selectedTeam.value ? null : latest.targetTeamId
}
watch(() => pendingAttacks.value.map(attackKey).join(','), followFreshAttacks)
onMounted(followFreshAttacks)

// Once the followed attack has fully played out, count down and go back.
watch([followTeam, () => pendingAttacks.value.length, boardAnimating], () => {
    if (followTeam.value === null) return cancelReturn()
    const stillPlaying =
        boardAnimating.value || pendingAttacks.value.some((a) => a.targetTeamId === followTeam.value)
    if (stillPlaying) return cancelReturn()
    if (returnAt.value !== null) return
    now.value = Date.now()
    returnAt.value = now.value + RETURN_DELAY_MS
    tickTimer = setInterval(() => (now.value = Date.now()), 250)
    returnTimer = setTimeout(stopFollowing, RETURN_DELAY_MS)
})

// Switching the toggle off mid-follow sends you straight back.
watch(autoSwitch, (on) => {
    if (!on) stopFollowing()
})

onUnmounted(cancelReturn)

// ── The board ──
// It always shows one team's waters and the shots fired into them. Your own
// waters also show your fleet; anyone else's shows only what's been sunk, and
// that's where your team fires.

const viewingOwn = computed(() => !!me.value && viewedTeam.value === me.value.team)
const viewedFleet = computed(() => fleets.value.find((f) => f.teamId === viewedTeam.value)?.ships ?? [])
const canPlace = computed(() => viewingOwn.value && !!me.value?.canPlaceShips)
const canFireHere = computed(
    () => !!me.value?.canFire && viewedTeam.value !== null && !viewingOwn.value && state.value?.phase === 'running',
)

const enemyName = computed(() => teams.value.find((t) => t.id !== me.value?.team)?.name ?? 'the enemy')

// Port Sarim on the board: shields over these waters, and sonar readings the other side took in them.
const viewedShields = computed(() => state.value?.teams.find((t) => t.id === viewedTeam.value)?.shields ?? [])
const viewedSonars = computed(() => {
    const s = state.value
    const attacker = viewedTeam.value === null ? null : opponentOf(s, viewedTeam.value)
    return s && attacker !== null ? sonarsBy(s.ledger, attacker) : []
})

const mySnowBlind = computed(() => state.value?.teams.find((t) => t.id === me.value?.team)?.snowBlind ?? 0)

// At the cap the next task's bullet is lost, so say so where they fire.
const bulletsFull = computed(() => wouldLose(me.value?.bullets ?? 0, state.value?.bulletCap))

const boardHint = computed(() => {
    const phase = state.value?.phase
    if (canPlace.value) return 'Pick a ship in your Fleets card, then click where it goes. R turns it'
    if (phase === 'setup') return 'Captains are placing their fleets'
    // Snow blindness is public anyway, and without this the shot landing elsewhere would look like a bug.
    if (canFireHere.value && mySnowBlind.value) return 'Snow-blind: your next shot lands on a random open cell'
    if (canFireHere.value && bulletsFull.value) return 'Full: fire now, or your next task’s bullet is lost'
    if (canFireHere.value) return 'Click a cell to fire'
    if (viewingOwn.value && phase === 'running')
        return bulletsFull.value
            ? `Full: pick ${enemyName.value} in Fleets and fire, or your next task’s bullet is lost`
            : me.value!.bullets > 0 ? `Pick ${enemyName.value} in Fleets to fire` : 'Complete tasks to earn bullets'
    return ''
})

// ── Replays ──
// A shot from the feed plays again where it landed: the target's waters.
const replay = ref<{ shot: Shot; nonce: number } | null>(null)
let replayNonce = 0

async function replayShot(shot: Shot) {
    pickTeam(shot.targetTeamId)
    // Let the board switch to those waters first, so the cell to aim at exists.
    await nextTick()
    replay.value = { shot, nonce: ++replayNonce }
}

// ── Placement ──
const placing = ref<string | null>(null)
const rotation = ref<Rotation>(0)

const placement = computed(() =>
    me.value?.canPlaceShips
        ? { ships: me.value.ships, selected: placing.value, rotation: rotation.value }
        : null,
)

function selectShip(key: string | null) {
    placing.value = key
    if (key === null) return
    // Placing happens on your own board, so bring it up.
    if (me.value) pickTeam(me.value.team)
    const ship = me.value?.ships.find((s) => s.key === key)
    if (ship?.rotation !== null && ship?.rotation !== undefined) rotation.value = ship.rotation
}

// A quarter turn clockwise each time: four ways for every ship.
function rotate() {
    rotation.value = nextRotation(rotation.value)
}

async function placeShip(ship: string, at: string, r: Rotation) {
    if (!teamCode.value) return
    try {
        await api.placeShip(teamCode.value, ship, at, r)
        await refreshMe()
        // Move straight on to the next ship still to place.
        placing.value = me.value?.ships.find((s) => !s.cells && s.key !== ship)?.key ?? null
    } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error')
    }
}

async function removeShip(ship: string) {
    if (!teamCode.value) return
    try {
        await api.removeShip(teamCode.value, ship)
        await refreshMe()
    } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error')
    }
}

// The game starting (or a logout) ends placement.
watch(placement, (p) => {
    if (!p) placing.value = null
})

function onKey(e: KeyboardEvent) {
    if (!placing.value || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (e.key === 'r' || e.key === 'R') rotate()
    else if (e.key === 'Escape') placing.value = null
}

onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))

// ── Messages ──
const toast = ref<{ message: string; kind: 'success' | 'error' } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | undefined

function showToast(message: string, kind: 'success' | 'error') {
    toast.value = { message, kind }
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
        toast.value = null
    }, 4000)
}

function handleFireResult(shot: ShotFiredSignal) {
    if (shot.result === 'sunk') {
        const ship = shot.sunkShipKey ? shipDisplayName(fleets.value, shot.targetTeamId, shot.sunkShipKey) : 'ship'
        showToast(`Sunk the enemy ${ship}!`, 'success')
    } else if (shot.result === 'hit') {
        showToast(`Hit at ${shot.coord}!`, 'success')
    } else {
        showToast(`Miss at ${shot.coord}.`, 'error')
    }
}

const finishedLine = computed(() => {
    const s = state.value
    // The winning shot is still flying: announcing the winner now would spoil it.
    if (s?.phase !== 'finished' || inFlightKeys.value.size > 0) return null
    if (s.winner === null) return 'The game ended in a draw.'
    const name = teamNameOf(s.winner)
    if (s.finishReason === 'fleet_sunk') return `${name} sank the enemy fleet and won!`
    return `Time’s up: ${name} wins on ships sunk.`
})
</script>
