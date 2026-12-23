<template>
    <div class="ship-status">
        <div v-if="fleets.length === 0" class="ship-status-empty">No teams yet.</div>

        <template v-else>
            <!-- One tab per team: picking one shows its waters on the board and its fleet below. -->
            <div class="fleet-tabs" role="tablist" aria-label="Fleets">
                <button v-for="team in mineFirst(fleets, myTeamId, (f) => f.teamId)" :key="team.teamId" type="button" role="tab" class="fleet-tab"
                    :class="{ active: team.teamId === selectedTeamId, 'has-logo': teamLogo(team.teamName) }"
                    :style="{ '--team-color': teamColor(teams, team.teamId) }"
                    :aria-selected="team.teamId === selectedTeamId"
                    :title="team.teamId === myTeamId ? 'Your team' : `See ${possessive(team.teamName)} waters`"
                    @click="emit('update:selectedTeamId', team.teamId)">
                    <!-- The team's logo, beside its name; only where the page is wide enough (teamShipStatus.css). -->
                    <img v-if="teamLogo(team.teamName)" class="fleet-tab-logo" :src="teamLogo(team.teamName)!" alt="" />
                    <span class="fleet-tab-name">
                        <span class="fleet-tab-label">{{ team.teamName }}</span>
                        <span v-if="targetedTeams.has(team.teamId)" class="fleet-tab-incoming" title="Attack incoming">!</span>
                    </span>
                    <span v-if="purses.get(team.teamId)" class="fleet-tab-purse">
                        <span :title="`${purses.get(team.teamId)!.earned} earned from tasks`">
                            {{ bulletCount(purses.get(team.teamId)!.bullets, state?.bulletCap) }}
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

                <!-- What Port Sarim has done to this team: each power-up in play by name, with what
                     it does now, tinted by whether it helps (ice) or hurts (red) the team. -->
                <div v-if="effects.length" class="ship-status-effects">
                    <span class="ship-status-effects-label">Power-ups in play</span>
                    <div class="ship-status-effect-list">
                        <!-- Hover (or focus) for the full story: which tasks, which cells, until when. -->
                        <div v-for="e in effects" :key="e.name" class="ship-status-effect" :class="e.tone" tabindex="0">
                            <ItemIcon :src="e.icon" alt="" />
                            <span class="ship-status-effect-text">
                                <b>{{ e.name }}<template v-if="e.count > 1"> ×{{ e.count }}</template></b>
                                <span>{{ e.detail }}</span>
                            </span>
                            <!-- Time left matters most for a timed effect, so it gets its own chip. -->
                            <span v-if="e.until && left(e.until)" class="time-left" :class="{ soon: left(e.until)!.soon }"
                                :title="`Time left · ends ${clock(e.until)}`">
                                <span class="time-left-icon" aria-hidden="true">⏳</span>{{ left(e.until)!.text }}</span>
                            <div class="ship-status-effect-tip" role="tooltip">
                                <p><template v-for="(p, i) in emphasis(e.title)" :key="i"><strong v-if="p.em"
                                            class="tip-em">{{ p.text }}</strong><template v-else>{{ p.text }}</template></template></p>
                                <ul v-if="e.lines.length">
                                    <li v-for="line in e.lines" :key="line.text">
                                        {{ line.text }}
                                        <span v-if="line.until && left(line.until)" class="time-left"
                                            :class="{ soon: left(line.until)!.soon }" :title="`Time left · ends ${clock(line.until)}`"><span class="time-left-icon" aria-hidden="true">⏳</span>{{ left(line.until)!.text }}</span>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Your own fleet before the start: pick a ship up, then click the board. -->
                <template v-if="placement && selected.teamId === myTeamId">
                    <div class="ship-status-fleet-head">
                        <span class="ship-status-fleet-label">Place your fleet</span>
                        <span class="ship-status-fleet-count">{{ placedCount }} / {{ placement.ships.length }} placed</span>
                    </div>
                    <div class="ship-status-fleet">
                        <button v-for="ship in placement.ships" :key="ship.key" type="button" class="fleet-hull placeable"
                            :class="{ placed: !!ship.cells, selected: ship.key === placement.selected, upright: ship.length === 1, shaped: !isStraight(shapeOf(ship)) }"
                            :style="hullStyle(ship)"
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
                                ⟳ Turn<span class="ship-status-turn">{{ placement.rotation }}°</span>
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
                    <div class="ship-status-fleet ice-cards">
                        <span v-for="ship in selected.ships" :key="ship.key" class="fleet-hull"
                            :class="{ sunk: ship.sunk, upright: ship.length === 1, shaped: !isStraight(shapeOf(ship)) }" :style="hullStyle(ship)"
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
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { OwnShip, Rotation } from '@/api/types'
import { useGameData, type PendingAttack } from '@/composables/useGameData'
import { isHit, type Fleet, type Shot, type Team } from '@/utils/gameModel'
import { ITEM_INFO } from '@/utils/portSarim'
import { useTeamTasks } from '@/composables/useTeamTasks'
import { timeLeft } from '@/utils/timeLeft'
import ItemIcon from '@/components/ItemIcon.vue'
import { teamColor } from '@/utils/teamColors'
import { bulletCount } from '@/utils/bulletCap'
import { teamLogo } from '@/utils/teamLogos'
import { shipImageSrc } from '@/utils/wrecks'
import { isStraight, shapeOf } from '@/utils/shipShape'
import { possessive } from '@/utils/possessive'
import { mineFirst } from '@/utils/mineFirst'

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
    placement?: { ships: OwnShip[]; selected: string | null; rotation: Rotation } | null
}>()

const emit = defineEmits<{
    'update:selectedTeamId': [teamId: number]
    select: [ship: string | null]
    rotate: []
    remove: [ship: string]
}>()

const { rules, state } = useGameData()

/**
 * The art's proportions in its tile. A straight hull's art is drawn bow up,
 * 1 : length; a shaped one's is its footprint at rotation 0.
 */
function hullStyle(ship: { length: number; shape?: string[] | null }) {
    const shape = shapeOf(ship)
    return { '--hull-len': ship.length, '--hull-w': shape[0]!.length, '--hull-h': shape.length }
}

const selected = computed(
    () => props.fleets.find((f) => f.teamId === props.selectedTeamId) ?? props.fleets[0] ?? null,
)

// The selected team's tasks, to name the ones sabotaged or whited out in the power-up details.
const { tasks: selectedTasks } = useTeamTasks(computed(() => selected.value?.teamId ?? null))

// The shell lands in the target's waters, so that is the tab to send people to.
const targetedTeams = computed(() => new Set((props.pendingAttacks ?? []).map((a) => a.targetTeamId)))

const placedCount = computed(() => props.placement?.ships.filter((s) => s.cells).length ?? 0)
const selectedShip = computed(() => props.placement?.ships.find((s) => s.key === props.placement?.selected) ?? null)

const placingHint = computed(() => {
    if (selectedShip.value) return `Click the board to place the ${selectedShip.value.name}. R rotates, Esc puts it down.`
    if (placedCount.value < (props.placement?.ships.length ?? 0)) return 'Pick a ship, then click where it goes. R turns it.'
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

/** Helps the team (its own shield, double down, lifeboat) or hurts it (the enemy's tricks). */
type EffectTone = 'good' | 'bad'

const effects = computed(() => {
    const t = state.value?.teams.find((x) => x.id === selected.value?.teamId)
    if (!t || state.value?.phase !== 'running') return []
    const enemy = state.value.teams.find((x) => x.id !== t.id)?.name ?? 'the enemy'
    const item = (key: keyof typeof ITEM_INFO) => rules.value?.shop.items.find((i) => i.key === key)
    const taskName = new Map(selectedTasks.value.map((x) => [x.id, x.name]))
    const n = (count: number, one: string, many: string) => (count === 1 ? one : `${count} ${many}`)
    type Line = { text: string; until?: string }
    const out: { icon: string; name: string; count: number; detail: string; tone: EffectTone; title: string; lines: Line[]; until?: string }[] = []
    const add = (key: keyof typeof ITEM_INFO, count: number, detail: string, tone: EffectTone, title: string, lines: (Line | string)[] = [], until?: string) =>
        out.push({ icon: ITEM_INFO[key].icon, name: ITEM_INFO[key].name, count, detail, tone, title, until,
            lines: lines.map((l) => (typeof l === 'string' ? { text: l } : l)) })
    // The soonest of several ends: the first thing about to change.
    const soonest = (ends: string[]) => ends.reduce((m, u) => (!m || u < m ? u : m), '')
    if (t.shields.length)
        add('shield', t.shields.length, `${t.shields.reduce((k, s) => k + s.cells.length, 0)} cells covered`, 'good',
            `Enemy shots [[can't land]] on these cells of ${possessive(t.name)} waters.`,
            t.shields.map((s) => ({ text: s.cells.join(', '), until: s.until })),
            soonest(t.shields.map((s) => s.until)))
    if (t.doubleDown)
        add('double_down', t.doubleDown, `next ${n(t.doubleDown, 'task pays', 'tasks pay')} 2 bullets`, 'good',
            `${possessive(t.name)} next ${n(t.doubleDown, 'completed task pays', 'completed tasks pay')} [[two bullets]] instead of one.`)
    if (t.lifeboats)
        add('lifeboat', t.lifeboats, 'ready for the next sunk ship', 'good',
            `When ${possessive(t.name)} next ship sinks, a one-cell lifeboat [[escapes to a hidden cell]] nearby. ${enemy} has to sink it too.`)
    if (t.frozenShots) {
        const chance = item('frozen_powder')?.chance
        add('frozen_powder', t.frozenShots, `next ${n(t.frozenShots, 'shot', 'shots')} may misfire`, 'bad',
            `${enemy} slipped frozen powder into ${possessive(t.name)} magazine: shots [[may misfire]].`,
            [`Next ${n(t.frozenShots, 'single shot', 'single shots')}${chance ? ` each have a ${Math.round(chance * 100)}% chance` : ''} to misfire and lose the bullet`, 'A barrage is not affected'])
    }
    if (t.snowBlind)
        add('snow_blind', t.snowBlind, `next ${n(t.snowBlind, 'shot lands', 'shots land')} at random`, 'bad',
            `${enemy} blew snow in ${possessive(t.name)} gunners' eyes: shots [[land at random]].`,
            [`Next ${n(t.snowBlind, 'shot lands', 'shots land')} on a random cell they could have aimed at`, 'A barrage is not affected'])
    if (t.plundered)
        add('plunder', t.plundered, `next ${n(t.plundered, 'bullet goes', 'bullets go')} to the enemy`, 'bad',
            `${enemy} [[takes]] ${possessive(t.name)} [[next ${n(t.plundered, 'bullet', 'bullets')}]].`,
            [
                'Bullets already held are safe',
                'A doubled task keeps its other bullet',
                ...(state.value?.bulletCap ? [`Waits while ${enemy} holds ${state.value.bulletCap} bullets`] : []),
            ])
    if (t.whiteouts?.length)
        add('whiteout', t.whiteouts.length, `${t.whiteouts.map((w) => w.category).join(', ')} tasks frozen`, 'bad',
            `Drops for these tasks [[count for nothing]] until the whiteout lifts. Progress already made stays.`,
            t.whiteouts.map((w) => {
                const open = selectedTasks.value.filter((x) => x.category === w.category && !x.completed).length
                return { text: open ? `${w.category}: ${n(open, 'open task', 'open tasks')}` : w.category, until: w.until }
            }),
            soonest(t.whiteouts.map((w) => w.until)))
    if (t.sabotaged?.length)
        add('sabotage', 1, `${n(t.sabotaged.length, 'task needs', 'tasks need')} double`, 'bad',
            `${enemy} sabotaged these tasks: they need [[twice as much]] [[for the rest of the game]].`,
            t.sabotaged.map((id) => taskName.get(id) ?? id))
    return out
})

/** A hover sentence split into plain text and the [[key phrases]] it marks for emphasis. */
function emphasis(text: string): { text: string; em: boolean }[] {
    return text.split(/\[\[|\]\]/).map((part, i) => ({ text: part, em: i % 2 === 1 })).filter((p) => p.text)
}

// The clock the countdowns read, ticking every half minute while the card is up.
const now = ref(Date.now())
let ticker: ReturnType<typeof setInterval> | undefined
onMounted(() => (ticker = setInterval(() => (now.value = Date.now()), 30_000)))
onUnmounted(() => clearInterval(ticker))

function left(until: string) {
    return timeLeft(until, now.value)
}

// "23:58", or "Mon 11:58" when it isn't today.
function clock(iso: string): string {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '?'
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`
}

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
