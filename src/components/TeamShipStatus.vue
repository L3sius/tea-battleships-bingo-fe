<template>
    <div class="ship-status">
        <div v-if="fleets.length === 0" class="ship-status-empty">No teams yet.</div>

        <template v-else>
            <!-- One tab per team: picking one shows its waters on the board and its fleet below. -->
            <div class="fleet-tabs" role="tablist" aria-label="Fleets">
                <button v-for="team in fleets" :key="team.teamId" type="button" role="tab" class="fleet-tab"
                    :class="{ active: team.teamId === selectedTeamId }"
                    :style="{ '--team-color': teamColor(teams, team.teamId) }"
                    :aria-selected="team.teamId === selectedTeamId"
                    :title="team.teamId === myTeamId ? 'Your team' : `See ${possessive(team.teamName)} waters`"
                    @click="emit('update:selectedTeamId', team.teamId)">
                    <span class="fleet-tab-name">
                        <span class="fleet-tab-label">{{ team.teamName }}</span>
                        <span v-if="targetedTeams.has(team.teamId)" class="fleet-tab-incoming" title="Attack incoming">!</span>
                    </span>
                    <span v-if="purses.get(team.teamId)" class="fleet-tab-purse">
                        <span :title="`${purses.get(team.teamId)!.earned} earned from tasks`">
                            {{ purses.get(team.teamId)!.bullets }}
                            {{ purses.get(team.teamId)!.bullets === 1 ? 'bullet' : 'bullets' }}
                        </span>
                        <span v-if="shopOpen" class="fleet-tab-gold">{{ purses.get(team.teamId)!.gold }} gold</span>
                    </span>
                </button>
            </div>

            <div v-if="selected" class="ship-status-card" role="tabpanel"
                :style="{ '--team-color': teamColor(teams, selected.teamId) }">
                <div v-if="targetedTeams.has(selected.teamId) || selected.fleetDestroyed" class="ship-status-card-header">
                    <span v-if="targetedTeams.has(selected.teamId)" class="ship-status-incoming-badge">Attack incoming</span>
                    <span v-if="selected.fleetDestroyed" class="fleet-destroyed-badge">Fleet Destroyed</span>
                </div>

                <div class="ship-status-stats">
                    <div class="ship-status-stat">
                        <span class="ship-status-stat-value">{{ shotsFired(selected.teamId) }}</span>
                        <span class="ship-status-stat-label">Shots</span>
                    </div>
                    <div class="ship-status-stat">
                        <span class="ship-status-stat-value">{{ hitsFor(selected.teamId) }}</span>
                        <span class="ship-status-stat-label">Hits</span>
                    </div>
                    <div class="ship-status-stat">
                        <span class="ship-status-stat-value">{{ accuracyFor(selected.teamId) }}%</span>
                        <span class="ship-status-stat-label">Acc.</span>
                    </div>
                </div>

                <!-- What Port Sarim has done to this team; the details are on hover. -->
                <div v-if="effects.length" class="ship-status-effects">
                    <span v-for="e in effects" :key="e.icon" class="ship-status-effect" :title="e.title" tabindex="0">
                        <ItemIcon :src="e.icon" alt="" />{{ e.count }}
                    </span>
                </div>

                <!-- Your own fleet before the start: pick a ship up, then click the board. -->
                <template v-if="placement && selected.teamId === myTeamId">
                    <div class="ship-status-fleet-head">
                        <span class="ship-status-fleet-label">Place your fleet</span>
                        <span class="ship-status-fleet-count">{{ placedCount }} / {{ placement.ships.length }} placed</span>
                    </div>
                    <div class="ship-status-fleet">
                        <button v-for="ship in placement.ships" :key="ship.key" type="button" class="fleet-hull placeable"
                            :class="{ placed: !!ship.cells, selected: ship.key === placement.selected, upright: ship.length === 1 }"
                            :style="{ '--hull-len': ship.length }"
                            :title="`${ship.name} (${ship.length}) — ${ship.cells ? 'placed, click to move' : 'click, then click the board'}`"
                            @click="emit('select', ship.key === placement.selected ? null : ship.key)">
                            <span class="fleet-hull-frame">
                                <img v-if="ship.cells && ship.image" class="fleet-hull-art" :src="shipImageSrc(ship.image)"
                                    :alt="ship.name" />
                                <span v-else-if="ship.image" class="fleet-hull-mask"
                                    :style="{ '--hull-mask': `url('${shipImageSrc(ship.image)}')` }" />
                                <span v-else class="fleet-hull-fallback">{{ ship.length }}</span>
                            </span>
                            <span class="fleet-hull-name">{{ ship.name }}</span>
                        </button>
                    </div>
                    <div class="ship-status-placing">
                        <span class="ship-status-placing-hint">{{ placingHint }}</span>
                        <div v-if="selectedShip" class="ship-status-placing-actions">
                            <button type="button" class="ship-status-placing-btn" title="Rotate (R)" @click="emit('rotate')">
                                ⟳ {{ placement.orientation === 'h' ? 'Across' : 'Down' }}
                            </button>
                            <button v-if="selectedShip.cells" type="button" class="ship-status-placing-btn danger"
                                @click="emit('remove', selectedShip.key)">
                                Take off board
                            </button>
                        </div>
                    </div>
                </template>

                <template v-else>
                    <div class="ship-status-fleet-head">
                        <span class="ship-status-fleet-label">Fleet</span>
                        <span class="ship-status-fleet-count">{{ afloatCount(selected) }} / {{ selected.ships.length }} afloat</span>
                    </div>

                    <!-- Afloat hulls are silhouettes; sinking one reveals its art — still
                         just the afloat/sunk bit, no damage detail. Each hull keeps its true
                         aspect inside a fixed tile, so a long ship reads as a thin sliver
                         and a short one as a chunky block. -->
                    <div class="ship-status-fleet">
                        <span v-for="ship in selected.ships" :key="ship.key" class="fleet-hull"
                            :class="{ sunk: ship.sunk, upright: ship.length === 1 }" :style="{ '--hull-len': ship.length }"
                            :title="`${ship.displayName} (${ship.length}) — ${ship.sunk ? 'Sunk' : 'Afloat'}`">
                            <span class="fleet-hull-frame">
                                <img v-if="ship.sunk && ship.image" class="fleet-hull-art" :src="shipImageSrc(ship.image)"
                                    :alt="`${ship.displayName}, sunk`" />
                                <span v-else-if="ship.image" class="fleet-hull-mask"
                                    :style="{ '--hull-mask': `url('${shipImageSrc(ship.image)}')` }" />
                                <span v-else class="fleet-hull-fallback">{{ ship.length }}</span>
                            </span>
                            <span class="fleet-hull-name">{{ ship.displayName }}</span>
                        </span>
                    </div>
                </template>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import '@/assets/teamShipStatus.css'
import { computed } from 'vue'
import type { Orientation, OwnShip } from '@/api/types'
import { useGameData, type PendingAttack } from '@/composables/useGameData'
import { isHit, type Fleet, type Shot, type Team } from '@/utils/gameModel'
import { ITEM_INFO } from '@/utils/portSarim'
import ItemIcon from '@/components/ItemIcon.vue'
import { teamColor } from '@/utils/teamColors'
import { shipImageSrc } from '@/utils/wrecks'
import { possessive } from '@/utils/possessive'

const props = defineProps<{
    teams: Team[]
    fleets: Fleet[]
    shots: Shot[]
    /** Whose waters the board shows: that team's tab is open. */
    selectedTeamId: number | null
    /** The logged-in team, if any. */
    myTeamId?: number | null
    /** Shots mid-countdown; their target's tab blinks so people can go watch. */
    pendingAttacks?: PendingAttack[]
    /** Set while the logged-in team may place ships: its tab turns into the ship picker. */
    placement?: { ships: OwnShip[]; selected: string | null; orientation: Orientation } | null
}>()

const emit = defineEmits<{
    'update:selectedTeamId': [teamId: number]
    select: [ship: string | null]
    rotate: []
    remove: [ship: string]
}>()

const { rules, state } = useGameData()

const selected = computed(
    () => props.fleets.find((f) => f.teamId === props.selectedTeamId) ?? props.fleets[0] ?? null,
)

// The shell lands in the target's waters, so that is the tab to send people to.
const targetedTeams = computed(() => new Set((props.pendingAttacks ?? []).map((a) => a.targetTeamId)))

const placedCount = computed(() => props.placement?.ships.filter((s) => s.cells).length ?? 0)
const selectedShip = computed(() => props.placement?.ships.find((s) => s.key === props.placement?.selected) ?? null)

const placingHint = computed(() => {
    if (selectedShip.value) return `Click the board to place the ${selectedShip.value.name}. R rotates, Esc puts it down.`
    if (placedCount.value < (props.placement?.ships.length ?? 0)) return 'Pick a ship, then click where its bow goes.'
    return 'Fleet complete. Click a ship to move it; the game starts when an admin starts it.'
})

// Gold only means something when the event has a shop.
const shopOpen = computed(() => !!rules.value?.shop.items.length)

// Public: each task is one bullet and shots are public, so anyone can count them anyway.
// Bullets and gold mean nothing before the start, so the tabs show them only once it's on.
const purses = computed(() => {
    const out = new Map<number, { bullets: number; earned: number; gold: number }>()
    if (!state.value || state.value.phase === 'setup') return out
    for (const t of state.value.teams) out.set(t.id, { bullets: t.bullets, earned: t.bulletsEarned, gold: t.gold })
    return out
})

const effects = computed(() => {
    const t = state.value?.teams.find((x) => x.id === selected.value?.teamId)
    if (!t || state.value?.phase !== 'running') return []
    const n = (count: number, one: string, many: string) => (count === 1 ? one : `${count} ${many}`)
    const out: { icon: string; count: number; title: string }[] = []
    if (t.shields.length)
        out.push({ icon: ITEM_INFO.shield.icon, count: t.shields.length, title: `${n(t.shields.length, 'A shield', 'shields')} up over ${possessive(t.name)} waters` })
    if (t.frozenShots)
        out.push({ icon: ITEM_INFO.frozen_powder.icon, count: t.frozenShots, title: `${possessive(t.name)} next ${n(t.frozenShots, 'shot', 'shots')} may misfire` })
    if (t.snowBlind)
        out.push({ icon: ITEM_INFO.snow_blind.icon, count: t.snowBlind, title: `${possessive(t.name)} next ${n(t.snowBlind, 'shot lands', 'shots land')} on a random cell` })
    if (t.plundered)
        out.push({ icon: ITEM_INFO.plunder.icon, count: t.plundered, title: `Pirates are waiting for ${possessive(t.name)} next ${n(t.plundered, 'bullet', 'bullets')}` })
    if (t.doubleDown)
        out.push({ icon: ITEM_INFO.double_down.icon, count: t.doubleDown, title: `${possessive(t.name)} next ${n(t.doubleDown, 'task pays', 'tasks pay')} two bullets` })
    if (t.lifeboats)
        out.push({ icon: ITEM_INFO.lifeboat.icon, count: t.lifeboats, title: `A lifeboat waits to escape ${possessive(t.name)} next sunk ship` })
    if (t.whiteouts?.length)
        out.push({
            icon: ITEM_INFO.whiteout.icon,
            count: t.whiteouts.length,
            title: `${possessive(t.name)} ${t.whiteouts.map((w) => w.category).join(' and ')} tasks are whited out`,
        })
    if (t.sabotaged?.length)
        out.push({
            icon: ITEM_INFO.sabotage.icon,
            count: t.sabotaged.length,
            title: `${n(t.sabotaged.length, 'task', 'tasks')} of ${possessive(t.name)} were sabotaged and need twice as much`,
        })
    return out
})

function afloatCount(team: Fleet) {
    return team.ships.filter((s) => !s.sunk).length
}

// Ship status intentionally only ever shows afloat/sunk, never hit counts or
// remaining HP — showing exact damage would spoil how close a ship is to
// sinking, defeating the point of hidden fleets.
function teamShots(teamId: number) {
    return props.shots.filter((shot) => shot.attackerTeamId === teamId)
}

function shotsFired(teamId: number) {
    return teamShots(teamId).length
}

function hitsFor(teamId: number) {
    return teamShots(teamId).filter((shot) => isHit(shot.result)).length
}

function accuracyFor(teamId: number) {
    const shots = teamShots(teamId)
    if (shots.length === 0) return 0
    return Math.round((hitsFor(teamId) / shots.length) * 100)
}
</script>
