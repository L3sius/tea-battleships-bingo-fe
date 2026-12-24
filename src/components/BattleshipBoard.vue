<template>
    <div class="battle-board-wrapper" @mouseleave="clearHover">
        <div class="battle-board-top-labels">
            <span class="battle-board-corner"></span>
            <span v-for="col in columns" :key="col" class="battle-board-label">{{ col }}</span>
        </div>

        <div class="battle-board-main">
            <div class="battle-board-left-labels">
                <span v-for="row in rows" :key="row" class="battle-board-label">{{ row }}</span>
            </div>

            <div class="battle-board-grid" :class="{ jolt }" ref="gridEl">
                <template v-if="shape && ownerId !== null">
                    <div v-for="cell in cells" :key="cell.coord" class="battle-board-cell" :class="cellClasses(cell)"
                        :style="cellGridStyle(cell)" :data-coord="cell.coord" @click="onCellClick(cell)"
                        @mouseenter="onCellHover($event, cell)">
                        <!-- Markers sit above hull art, so a hit on a ship stays readable. -->
                        <span v-if="cell.playable && shotAt.has(cell.coord) && !isHidden(cell.coord)" class="shot-marker"
                            :class="[markerClass(cell.coord), { 'over-wreck': hullCells.has(cell.coord), 'on-own-ship': afloatOwnCells.has(cell.coord) }]">
                            {{ markerText(cell.coord) }}
                        </span>
                        <span v-else-if="ownDecoyAt.has(cell.coord)" class="decoy-marker" aria-hidden="true"><ItemIcon :src="ITEM_INFO.decoy.icon" alt="" /></span>
                    </div>

                    <!-- Sonar readings: a radar disc over each patch with the count in the middle.
                         One that lands while you watch sweeps for a few turns first. -->
                    <template v-for="s in sonarDiscs" :key="s.key">
                        <div class="sonar-disc" :class="{ landing: landingSonars.has(s.key) }" :style="s.style" aria-hidden="true" />
                        <!-- Its own layer, above hits and wrecks, so the reading stays readable
                             even once a ship under it is hit or sunk. -->
                        <div class="sonar-disc-label" :style="s.style" aria-hidden="true">
                            <span class="sonar-disc-count">{{ s.count }} ship {{ s.count === 1 ? 'cell' : 'cells' }}</span>
                        </div>
                    </template>

                    <!-- Your own fleet, on your own board. -->
                    <div v-for="hull in ownHulls" :key="'own-' + hull.key" class="own-ship"
                        :class="{ quarter: hull.turn % 180 !== 0, shaped: hull.mask, selected: hull.key === selected, sunk: hull.sunk }"
                        :style="hullGridStyle(hull)">
                        <img v-if="hull.image" class="own-ship-img" :src="shipImageSrc(hull.image)" :alt="hull.displayName" />
                        <template v-else>{{ hull.displayName }}</template>
                        <svg v-if="hull.sunk && hull.outline" class="hull-outline" :viewBox="`0 0 ${hull.cols} ${hull.rows}`"
                            preserveAspectRatio="none" aria-hidden="true"><path :d="hull.outline" /></svg>
                    </div>

                    <!-- Anyone else's board: only ships already sunk, where they really lay. -->
                    <div v-for="ship in wrecks" :key="'sunk-' + ship.key" class="sunk-ship-reveal"
                        :class="{ quarter: ship.turn % 180 !== 0, shaped: ship.mask, 'has-img': ship.image, settling: isSettling(ship) }"
                        :style="hullGridStyle(ship)" :title="`${possessive(ownerName)} ${ship.displayName}, sunk`">
                        <img v-if="ship.image" class="sunk-ship-img" :src="shipImageSrc(ship.image)"
                            :alt="ship.displayName" @error="onShipImgError(ship.image)" />
                        <template v-else>{{ ship.displayName }}</template>
                        <svg v-if="ship.outline" class="hull-outline" :viewBox="`0 0 ${ship.cols} ${ship.rows}`"
                            preserveAspectRatio="none" aria-hidden="true"><path :d="ship.outline" /></svg>
                    </div>

                    <!-- The ship a shot just finished, going down where it lay before its wreck settles. -->
                    <div v-for="ship in sinkingShips" :key="'sinking-' + ship.key" class="sinking-ship"
                        :class="{ vertical: ship.orientation === 'vertical', quarter: ship.turn % 180 !== 0 }" :style="hullGridStyle(ship)" aria-hidden="true">
                        <div class="sinking-hull"><img :src="shipImageSrc(ship.image!)" alt="" /></div>
                        <span class="sinking-wake"></span>
                        <span v-for="(b, i) in sinkBubbles(ship)" :key="i" class="sinking-bubble" :style="b"></span>
                    </div>

                    <template v-for="shot in activeShots" :key="shot.id">
                        <!-- A barrage is one Solo H for all its cells, staged by the first of them. -->
                        <template v-if="shot.barrage">
                            <SoloHAttack v-if="isBarrageLead(shot)" :target-el="barrageAim(shot)"
                                :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                                :seed="shot.seed" :cells="barrageCells(shot.barrage)"
                                @burst="(coord) => onShotBurst(coord ?? shot.coord)" @done="onBarrageDone(shot.barrage)"
                                @clear="onBarrageClear(shot.barrage)" />
                        </template>
                        <CannonShot v-else-if="shot.attackType === 'cannon'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :crew="crewOf(shot.attackerTeamId)" :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <StarCrash v-else-if="shot.attackType === 'nuke'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <GodSpells v-else-if="shot.attackType === 'laser'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <KrakenAttack v-else-if="shot.attackType === 'kraken'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <SnakeAttack v-else-if="shot.attackType === 'snake'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <SeamenAttack v-else-if="shot.attackType === 'seamen'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <MolaniskAttack v-else-if="shot.attackType === 'molanisk'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <SoloHAttack v-else-if="shot.attackType === 'solo-h'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <EggAttack v-else-if="shot.attackType === 'egg'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <TrainAttack v-else-if="shot.attackType === 'train'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <DraynorTrees v-else-if="shot.attackType === 'tree'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <NexRam v-else-if="shot.attackType === 'ram'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <SledDrop v-else-if="shot.attackType === 'sled'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)"
                            @clear="onShotClear(shot.id)" />
                        <DoomAttack v-else-if="shot.attackType === 'doom'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <TemporossStorm v-else :target-el="shot.targetEl" :result="shot.result"
                            :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            :seed="shot.seed"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                    </template>
                </template>
                <div v-else class="battle-board-placeholder">{{ shape ? 'Waiting for the teams…' : 'Loading board…' }}</div>
            </div>
        </div>

        <!-- Firing: a small card beside the cell, so the board stays in view. A
             stray click never spends a bullet: it takes this card's Fire. -->
        <Teleport to="body">
            <div v-if="targetCoord" ref="popEl" class="fire-pop" :class="pop?.side ?? 'right'"
                :style="pop?.style ?? { visibility: 'hidden' }" role="dialog" :aria-label="`Fire at ${targetCoord}`">
                <div class="fire-pop-head">
                    <span class="fire-pop-coord">{{ targetCoord }}</span>
                    <span class="fire-pop-waters">{{ possessive(ownerName) }} waters</span>
                </div>
                <p class="fire-pop-ammo">
                    <span class="fire-pop-shells" aria-hidden="true">
                        <span v-for="n in Math.min(bullets ?? 0, SHELLS_SHOWN)" :key="n" class="fire-pop-shell" />
                    </span>
                    {{ bullets }} {{ bullets === 1 ? 'bullet' : 'bullets' }}
                </p>
                <div class="fire-pop-actions">
                    <!-- Nothing to cancel once the shot is away: the firing button takes the row. -->
                    <button v-if="!firing" type="button" class="fire-pop-cancel" @click="closeModal">Cancel</button>
                    <button ref="fireBtn" type="button" class="fire-pop-fire" :class="{ firing }" :disabled="firing" @click="fireTarget">
                        <span v-if="firing" class="tile-modal-fire-spinner" aria-hidden="true" />
                        {{ firing ? 'Incoming…' : 'Fire' }}
                    </button>
                </div>
            </div>
        </Teleport>

        <Teleport to="body">
            <div v-for="st in sunkStamps" :key="st.key" class="ship-sunk-stamp" :style="{ left: st.left + 'px', top: st.top + 'px' }"
                aria-hidden="true">{{ st.text }}</div>
        </Teleport>

        <Teleport to="body">
            <div v-if="tip" class="tile-hover-tip" :class="{ below: tip.below }" :style="tip.style">
                <div class="tile-hover-tip-head">
                    <span class="tile-hover-tip-coord">{{ tip.coord }}</span>
                    <span class="tile-hover-tip-status" :class="tip.card.tone">{{ tip.card.status }}</span>
                </div>
                <div v-for="row in tip.card.rows" :key="row.text" class="tile-hover-tip-row">
                    <ItemIcon v-if="row.icon" :src="row.icon" alt="" />
                    <span>{{ row.text }}</span>
                </div>
                <p v-if="tip.card.hint" class="tile-hover-tip-hint">{{ tip.card.hint }}</p>
            </div>
        </Teleport>
    </div>
</template>

<script setup lang="ts">
import '@/assets/battleshipBoard.css'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { BoardShape, Decoy, OwnShip, Rotation, Shield, ShotResult } from '@/api/types'
import type { FleetShip, Shot, Team } from '@/utils/gameModel'
import type { ShotFiredSignal } from '@/composables/useGameData'
import { LONGEST_WARNING_MS } from '@/utils/fireVoice'
import { placementAtPointer } from '@/utils/board'
import { shapeOf } from '@/utils/shipShape'
import { formatCoord, parseCoord } from '@/utils/coord'
import { hullAt, shipImageSrc, wreckOf, type Wreck } from '@/utils/wrecks'
import { possessive } from '@/utils/possessive'
import { attackTypeForSeed, type AttackType } from '@/utils/attackTypes'
import { barrageCentre, barrageKey, barrageOf, type BarrageCell } from '@/utils/barrage'
import { teamColor } from '@/utils/teamColors'
import { ITEM_INFO, sonarBox, type BoardAim, type SonarReading } from '@/utils/portSarim'
import { cellTip, plainTip, type CellTip } from '@/utils/cellTip'
import ItemIcon from './ItemIcon.vue'
import CannonShot from './CannonShot.vue'
import TemporossStorm from './TemporossStorm.vue'
import SnakeAttack from './SnakeAttack.vue'
import SeamenAttack from './SeamenAttack.vue'
import EggAttack from './EggAttack.vue'
import TrainAttack from './TrainAttack.vue'
import DraynorTrees from './DraynorTrees.vue'
import MolaniskAttack from './MolaniskAttack.vue'
import SoloHAttack from './SoloHAttack.vue'
import NexRam from './NexRam.vue'
import SledDrop from './SledDrop.vue'
import DoomAttack from './DoomAttack.vue'
import StarCrash from './StarCrash.vue'
import GodSpells from './GodSpells.vue'
import KrakenAttack from './KrakenAttack.vue'

const props = defineProps<{
    /** Whose waters these are. Shots shown are the ones fired INTO them. */
    ownerId: number | null
    teams: Team[]
    shape: BoardShape | null
    /** Every visible shot; this board picks the ones aimed at its owner. */
    shots: Shot[]
    /** The owner's public fleet: afloat or sunk, and a sunk ship's cells. */
    fleet: FleetShip[]
    /** The owner's own view of its fleet. Only passed when the viewer may see it (their own board, or an admin). */
    ownShips?: OwnShip[] | null
    /** Setup on your own board: ships can be placed and moved. */
    canPlace?: boolean
    /** The ship being placed or moved. */
    selected?: string | null
    /** How the ship being placed is turned. */
    rotation?: Rotation
    /** The viewer can fire into these waters right now. */
    canFire?: boolean
    bullets?: number
    /** Dev-only: pin every shot to this attack style instead of the seed-derived one. */
    forceAttackType?: AttackType | null
    /** Newest shot from the game stream — replays its animation for everyone watching the target's board. */
    lastShotFired?: ShotFiredSignal | null
    /** `${attackerTeamId}:${coord}` of every shot still in flight page-wide. */
    hiddenShotKeys?: Set<string>
    /** A past shot to play again. `nonce` changes on every request, so the same shot can be replayed twice. */
    replay?: { shot: Shot; nonce: number } | null
    onFire?: (coord: string) => Promise<void>
    /** How long the fire card holds "Incoming…" after Fire, for the tour; live shots hold it until their call ends. */
    warningMs?: number
    /** Shields over these waters that are still up. Public. */
    shields?: Shield[]
    /** Sonar readings taken in these waters, oldest first. Public. */
    sonars?: SonarReading[]
    /** The owner's own decoys. Only passed on your own board. */
    decoys?: Decoy[] | null
    /**
     * Aiming a Port Sarim item: hovering previews the cells it would touch, and
     * a click on a target the server would accept emits `aim` instead of firing.
     */
    aim?: BoardAim | null
}>()

const emit = defineEmits<{
    /** While aiming: the cell under the pointer, or null once it leaves the board. */
    'aim-hover': [coord: string | null]
    /** One of this client's own shots landed. */
    'fire-result': [shot: ShotFiredSignal]
    'fire-error': [error: unknown]
    /** An attack animation started (true) or the last one finished (false). */
    animating: [active: boolean]
    /** This board is animating the shot — keep its result hidden until it lands. */
    'shot-claimed': [key: string]
    /** The shell landed, or its animation was cancelled — its result may show. */
    'shot-landed': [key: string]
    place: [ship: string, at: string, rotation: Rotation]
    select: [ship: string | null]
    /** A target was picked for the item being aimed. */
    aim: [coord: string]
}>()

const ownerName = computed(() => props.teams.find((t) => t.id === props.ownerId)?.name ?? 'This team')

function colorOf(teamId: number) {
    return teamColor(props.teams, teamId)
}

function crewOf(teamId: number) {
    return props.teams.find((t) => t.id === teamId)?.members ?? []
}

const gridEl = ref<HTMLElement>()

const columns = computed(() => Array.from({ length: props.shape?.width ?? 10 }, (_, i) => String.fromCharCode(65 + i)))
const rows = computed(() => Array.from({ length: props.shape?.height ?? 10 }, (_, i) => i + 1))

interface Cell {
    coord: string
    row: number
    col: number
    playable: boolean
}

// Every grid position gets a cell so the layout holds its shape; the ones off
// the board's outline are drawn as open space and do nothing.
const cells = computed<Cell[]>(() => {
    const shape = props.shape
    if (!shape) return []
    const out: Cell[] = []
    for (let row = 0; row < shape.height; row++) {
        for (let col = 0; col < shape.width; col++) {
            out.push({ coord: formatCoord(row, col), row, col, playable: shape.rows[row]?.[col] === '#' })
        }
    }
    return out
})

function cellGridStyle(cell: Cell) {
    return { gridRow: `${cell.row + 1} / span 1`, gridColumn: `${cell.col + 1} / span 1` }
}

function hullGridStyle(ship: Wreck) {
    return {
        gridRow: `${ship.row + 1} / span ${ship.rows}`,
        gridColumn: `${ship.col + 1} / span ${ship.cols}`,
        '--art-turn': `${ship.turn}deg`,
        // A plus or an L fills only some of its box: the rest may be another ship's water.
        ...(ship.mask ? { maskImage: ship.mask, WebkitMaskImage: ship.mask } : {}),
    }
}

// ── What's in these waters ──

/** Shots fired into these waters, by coord. */
const shotAt = computed(() => {
    const map = new Map<string, Shot>()
    for (const shot of props.shots) {
        if (shot.targetTeamId === props.ownerId) map.set(shot.coord, shot)
    }
    return map
})

const attackerId = computed(() => props.teams.find((t) => t.id !== props.ownerId)?.id ?? null)

function markerClass(coord: string) {
    const r = shotAt.value.get(coord)?.result
    return r === 'miss' ? 'miss' : r === 'sunk' ? 'sunk' : r === 'decoy' ? 'decoy' : 'hit'
}

function markerText(coord: string) {
    const r = shotAt.value.get(coord)?.result
    return r === 'miss' ? '' : r === 'decoy' ? '◇' : '✕'
}

// ── Port Sarim ──

/** When the shield over each cell drops. */
const shieldUntil = computed(() => {
    const map = new Map<string, string>()
    for (const s of props.shields ?? []) for (const c of s.cells) if ((map.get(c) ?? '') < s.until) map.set(c, s.until)
    return map
})

const ownDecoyAt = computed(() => new Map((props.decoys ?? []).map((d) => [d.coord, d])))

/** The newest sonar reading centred on each cell. */
const sonarAt = computed(() => new Map((props.sonars ?? []).map((s) => [s.coord, s])))

/** Each reading's disc, placed over its patch on the grid. */
const sonarDiscs = computed(() => {
    const at = new Map(cells.value.map((c) => [c.coord, c]))
    return (props.sonars ?? []).flatMap((s) => {
        const box = sonarBox(s.cells.flatMap((c) => at.get(c) ?? []))
        if (!box) return []
        return [{
            key: `${s.coord}|${s.at}`,
            count: s.count,
            style: { gridRow: `${box.row + 1} / span ${box.rows}`, gridColumn: `${box.col + 1} / span ${box.cols}` },
        }]
    })
})

// A reading taken moments ago sweeps for a few seconds, then settles. Older
// ones (on page load, or when auto-switch shows another board) stay still.
const SONAR_SWEEP_MS = 3600
const SONAR_FRESH_MS = 10_000
const knownSonars = new Set<string>()
const landingSonars = ref(new Set<string>())
watch(
    () => props.sonars ?? [],
    (readings) => {
        for (const s of readings) {
            const key = `${s.coord}|${s.at}`
            if (knownSonars.has(key)) continue
            knownSonars.add(key)
            if (Date.now() - Date.parse(s.at) > SONAR_FRESH_MS) continue
            landingSonars.value = new Set(landingSonars.value).add(key)
            setTimeout(() => {
                const next = new Set(landingSonars.value)
                next.delete(key)
                landingSonars.value = next
            }, SONAR_SWEEP_MS)
        }
    },
    { immediate: true },
)

const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

// Sunk according to the public (in-flight-masked) fleet, so your own ship
// doesn't turn into a wreck before the shell that sinks it lands.
const sunkKeys = computed(() => new Set(props.fleet.filter((s) => s.sunk).map((s) => s.key)))

const placedOwn = computed(() => (props.ownShips ?? []).filter((s) => s.cells?.length))

const ownHulls = computed(() =>
    placedOwn.value.map((s) => ({
        ...hullAt({ key: s.key, displayName: s.name, image: s.image, shape: s.shape, length: s.length }, s.cells!, s.rotation),
        sunk: sunkKeys.value.has(s.key),
    })),
)

/** Which own ship covers each cell. */
const ownShipAt = computed(() => {
    const map = new Map<string, OwnShip>()
    for (const s of placedOwn.value) for (const c of s.cells!) map.set(c, s)
    return map
})

const failedShipImages = ref<Set<string>>(new Set())

function onShipImgError(name: string | null) {
    if (name) failedShipImages.value = new Set(failedShipImages.value).add(name)
}

const allWrecks = computed(() => {
    if (props.ownShips) return []
    // A wreck whose finishing shot is still animating waits for the impact.
    const hidden = new Set([...pendingReveal.value, ...inFlightCoords.value])
    return props.fleet.flatMap((ship) => {
        const wreck = wreckOf(ship)
        if (!wreck || wreck.cells.some((c) => hidden.has(c))) return []
        return [{ ...wreck, image: wreck.image && !failedShipImages.value.has(wreck.image) ? wreck.image : null }]
    })
})

/** A ship going down under a shot that just landed: its art sinks first, the wreck after. */
const sinkingShips = computed(() =>
    allWrecks.value.filter((w) => w.image && w.cells.some((c) => sinkingCoords.value.has(c))),
)

/** A ship sunk under an attack still on the tile: it waits, as hit ice, for the tile to clear. */
const heldShips = computed(() => allWrecks.value.filter((w) => w.cells.some((c) => heldCoords.value.has(c))))

const wrecks = computed(() =>
    allWrecks.value.filter((w) => !sinkingShips.value.includes(w) && !heldShips.value.includes(w)),
)

function isSettling(ship: Wreck) {
    return ship.cells.some((c) => settlingCoords.value.has(c))
}

/** Bubbles off a sinking hull: along it when it lies across, up its length when it lies down the board. */
function sinkBubbles(ship: Wreck) {
    if (ship.orientation === 'horizontal') {
        return [-0.35, -0.15, 0.05, 0.25].map((a, i) => ({
            left: `${(50 + a * 100).toFixed(0)}%`,
            top: 'calc(50% + 14px)',
            animationDelay: `${i * 0.1}s`,
        }))
    }
    return [[-10, 0.7], [8, 0.45], [-4, 0.2], [10, 0.05]].map(([dx, b], i) => ({
        left: `calc(50% + ${dx}px)`,
        top: `calc(${((1 - b!) * 100).toFixed(0)}% - 10px)`,
        animationDelay: `${i * 0.1}s`,
    }))
}

// Your own ships still afloat: a hit there cracks the ice under the hull and
// gets a bold X over it, so you can see at a glance where you've been hit.
const afloatOwnCells = computed(() => new Set(ownHulls.value.filter((h) => !h.sunk).flatMap((h) => h.cells)))

const hullCells = computed(() => {
    const set = new Set<string>()
    for (const h of [...ownHulls.value, ...wrecks.value]) for (const c of h.cells) set.add(c)
    return set
})

// ── Placement ──

const hovered = ref<string | null>(null)
const selectedShip = computed(() => (props.canPlace ? props.ownShips?.find((s) => s.key === props.selected) : undefined))

const preview = computed(() => {
    if (props.aim && hovered.value) {
        return { cells: new Set(props.aim.footprint(hovered.value)), problem: props.aim.problem(hovered.value) }
    }
    const ship = selectedShip.value
    if (!ship || !hovered.value || !props.shape) return null
    const spot = placementAtPointer(
        props.shape,
        placedOwn.value.map((s) => ({ key: s.key, cells: s.cells! })),
        { key: ship.key, name: ship.name, shape: shapeOf(ship) },
        hovered.value,
        props.rotation ?? 0,
    )
    return { cells: new Set(spot.cells), problem: spot.problem, at: spot.at }
})

// ── Firing ──

function isTargetable(cell: Cell) {
    return (
        !!props.canFire &&
        !props.aim &&
        cell.playable &&
        !shotAt.value.has(cell.coord) &&
        !isHidden(cell.coord) &&
        !hullCells.value.has(cell.coord) &&
        !shieldUntil.value.has(cell.coord)
    )
}

function cellClasses(cell: Cell) {
    if (!cell.playable) return { 'off-board': true }
    const inPreview = preview.value?.cells.has(cell.coord)
    const landing = landed.value.get(cell.coord)
    return {
        'land-miss': landing === 'miss',
        'land-hit': landing === 'hit' || landing === 'sunk',
        'land-bob': bobbing.value.has(cell.coord),
        'sunk-cell': wrecks.value.some((w) => w.cells.includes(cell.coord)),
        fired: shotAt.value.has(cell.coord),
        targetable: isTargetable(cell),
        'preview-ok': inPreview && !preview.value!.problem,
        'preview-bad': inPreview && !!preview.value!.problem,
        placeable: !!props.canPlace && (!!selectedShip.value || ownShipAt.value.has(cell.coord)),
        aimable: !!props.aim,
        shielded: shieldUntil.value.has(cell.coord),
        aimed: targetCoord.value === cell.coord,
    }
}

// Clicks are actions: place the ship in hand, pick up a placed one, or aim.
// Firing goes through the fire card beside the cell, so a stray click never spends a bullet.
const targetCoord = ref<string | null>(null)

function onCellClick(cell: Cell) {
    if (!cell.playable) return
    if (props.aim) {
        if (!props.aim.problem(cell.coord)) emit('aim', cell.coord)
        return
    }
    if (props.canPlace) {
        const ship = selectedShip.value
        if (ship) {
            const at = preview.value && 'at' in preview.value ? preview.value.at : null
            if (at && !preview.value!.problem) emit('place', ship.key, at, props.rotation ?? 0)
            return
        }
        const own = ownShipAt.value.get(cell.coord)
        if (own) emit('select', own.key)
        return
    }
    if (!isTargetable(cell)) return
    clearHover()
    targetCoord.value = cell.coord
}

function closeModal() {
    if (!firing.value) targetCoord.value = null
}

// ── The fire card ──
// Beside the cell: to its right, else its left, else (a narrow screen) under it.
// Its arrow points at the cell, and it follows the cell when the page scrolls.

const POP_WIDTH = 240
const POP_GAP = 12
const SHELLS_SHOWN = 10
const popEl = ref<HTMLElement | null>(null)
const fireBtn = ref<HTMLButtonElement | null>(null)
const pop = ref<{ side: 'right' | 'left' | 'below'; style: Record<string, string> } | null>(null)

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)))

function placePop() {
    const coord = targetCoord.value
    const cellEl = coord ? gridEl.value?.querySelector<HTMLElement>(`[data-coord="${coord}"]`) : null
    if (!cellEl) {
        pop.value = null
        return
    }
    const r = cellEl.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const h = popEl.value?.offsetHeight ?? 140
    const midY = r.top + r.height / 2
    const midX = r.left + r.width / 2
    if (r.right + POP_GAP + POP_WIDTH <= vw - 8 || r.left - POP_GAP - POP_WIDTH >= 8) {
        const side = r.right + POP_GAP + POP_WIDTH <= vw - 8 ? 'right' : 'left'
        const left = side === 'right' ? r.right + POP_GAP : r.left - POP_GAP - POP_WIDTH
        const top = clamp(midY - h / 2, 8, vh - h - 8)
        pop.value = { side, style: { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, '--arrow': `${Math.round(clamp(midY - top, 14, h - 14))}px` } }
        return
    }
    const left = clamp(midX - POP_WIDTH / 2, 8, vw - POP_WIDTH - 8)
    pop.value = { side: 'below', style: { left: `${Math.round(left)}px`, top: `${Math.round(r.bottom + POP_GAP)}px`, '--arrow': `${Math.round(clamp(midX - left, 14, POP_WIDTH - 14))}px` } }
}

// Placed twice: once to draw it, then again now that its height is known.
watch(targetCoord, async (coord) => {
    pop.value = null
    if (!coord) return
    await nextTick()
    placePop()
    await nextTick()
    placePop()
    fireBtn.value?.focus({ preventScroll: true })
})

function onPopScroll() {
    if (targetCoord.value) placePop()
}

// A click anywhere but the card (or a cell, which picks a new target) puts it away.
function onDocPointerDown(e: PointerEvent) {
    if (!targetCoord.value) return
    const t = e.target as Element | null
    if (popEl.value?.contains(t) || t?.closest?.('.battle-board-cell.targetable')) return
    closeModal()
}

function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && targetCoord.value) closeModal()
}

onMounted(() => {
    window.addEventListener('scroll', onPopScroll, true)
    window.addEventListener('resize', onPopScroll)
    document.addEventListener('pointerdown', onDocPointerDown)
    document.addEventListener('keydown', onKey)
})
onUnmounted(() => {
    window.removeEventListener('scroll', onPopScroll, true)
    window.removeEventListener('resize', onPopScroll)
    document.removeEventListener('pointerdown', onDocPointerDown)
    document.removeEventListener('keydown', onKey)
})

// ── Hover ──

const tip = ref<{ coord: string; card: CellTip; below: boolean; style: Record<string, string> } | null>(null)

const formatTime = (iso: string) => timeFormat.format(new Date(iso))

function cellCard(cell: Cell): CellTip {
    const coord = cell.coord
    const problem = preview.value?.problem
    if (problem && preview.value?.cells.has(coord)) return plainTip(problem)
    if (props.aim) return plainTip(props.aim.label)
    if (selectedShip.value) return plainTip(`Place the ${selectedShip.value.name} here`)
    if (isHidden(coord)) return plainTip('Shot incoming…')
    const shot = shotAt.value.get(coord)
    const own = ownShipAt.value.get(coord)
    const decoy = ownDecoyAt.value.get(coord)
    const sonar = sonarAt.value.get(coord)
    const until = shieldUntil.value.get(coord)
    return cellTip(
        {
            shot: shot
                ? {
                      result: shot.result,
                      sunkShipName: props.fleet.find((s) => s.key === shot.sunkShipKey)?.displayName ?? null,
                  }
                : null,
            own: own ? { name: own.name, sunk: sunkKeys.value.has(own.key) } : null,
            decoy: decoy ? { hit: decoy.hit, revealed: decoy.revealed } : null,
            wreck: hullCells.value.has(coord),
            shieldUntil: until ?? null,
            sonar: sonar ? { count: sonar.count, cells: sonar.cells.length } : null,
            ownBoard: !!props.ownShips,
            canFire: isTargetable(cell),
            canMove: !!props.canPlace && !!own,
        },
        formatTime,
    )
}

function onCellHover(e: MouseEvent, cell: Cell) {
    hovered.value = cell.playable ? cell.coord : null
    if (props.aim) emit('aim-hover', hovered.value)
    if (!cell.playable) {
        tip.value = null
        return
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    // Near the top of the screen there's no room above for the card.
    const below = r.top < 150
    // Keep the card on-screen over the board's outer columns (half its max-width).
    const x = Math.min(Math.max(r.left + r.width / 2, 138), window.innerWidth - 138)
    tip.value = {
        coord: cell.coord,
        card: cellCard(cell),
        below,
        style: { left: `${Math.round(x)}px`, top: `${Math.round(below ? r.bottom + 8 : r.top - 8)}px` },
    }
}

function clearHover() {
    hovered.value = null
    if (props.aim) emit('aim-hover', null)
    tip.value = null
}

// A fixed-position card would otherwise stay put while the board scrolls away.
onMounted(() => window.addEventListener('scroll', clearHover, true))
onUnmounted(() => window.removeEventListener('scroll', clearHover, true))

// ── Shots landing ──
// Every client watching the target's waters plays the same animation at the
// same moment: the style comes from the shot's seed, and it starts once the
// warning window closes (see useGameData.announceAttack).

interface ActiveShot {
    id: number
    coord: string
    attackerTeamId: number
    targetEl: HTMLElement
    result: ShotResult | null
    attackType: AttackType
    /** The shot's animation seed: it picks the style, and the cannon's gunner. */
    seed: number
    /** This client fired it: its outcome toast waits for the burst. */
    signal: ShotFiredSignal | null
    /** The attack has left the tile (only the styles that stay on it after impact say so). */
    clear: boolean
    /** Set on every cell of one Port Sarim barrage (see barrageKey); they play as one attack. */
    barrage: string | null
}

let nextShotId = 0
const activeShots = ref<ActiveShot[]>([])

// Shots already animated, so a stream replay can't animate one twice.
const seenShots = new Set<string>()

// Coords this client fired at and whose result hasn't landed yet.
const pendingReveal = ref<Set<string>>(new Set())
const myPendingShots = new Set<string>()

// Shots into these waters still in flight page-wide. Covers everyone watching
// who never clicked Fire and so has no pendingReveal hold of their own.
const inFlightCoords = computed(() => {
    const coords = new Set<string>()
    for (const key of props.hiddenShotKeys ?? []) {
        const [team, coord] = key.split(':')
        if (coord && Number(team) === attackerId.value) coords.add(coord)
    }
    return coords
})

function isHidden(coord: string) {
    return pendingReveal.value.has(coord) || inFlightCoords.value.has(coord)
}

const firing = ref(false)
let fireTimer: ReturnType<typeof setTimeout> | undefined

async function fireTarget() {
    if (!targetCoord.value || !props.onFire || firing.value) return
    const coord = targetCoord.value
    firing.value = true
    pendingReveal.value.add(coord)
    myPendingShots.add(coord)

    try {
        await props.onFire(coord)
    } catch (err) {
        firing.value = false
        pendingReveal.value.delete(coord)
        myPendingShots.delete(coord)
        emit('fire-error', err)
        return
    }

    // Hold the card open with the button spinning for the warning window, so the firer waits through
    // the same call everyone else is hearing. The window is as long as the shot's voice line, which
    // isn't known here: the card closes when the shot comes back to start its attack (in the watch
    // below), or after the longest window in case it never does. The tour gives its own.
    fireTimer = setTimeout(closeFireCard, props.warningMs ?? LONGEST_WARNING_MS + 2000)
}

function closeFireCard() {
    clearTimeout(fireTimer)
    firing.value = false
    targetCoord.value = null
}

function onShotBurst(coord: string) {
    pendingReveal.value.delete(coord)
    const shot = activeShots.value.find((s) => s.coord === coord)
    if (shot?.result) land(coord, shot.result, LINGERING.has(shot.attackType) && !shot.clear)
    if (shot) emit('shot-landed', `${shot.attackerTeamId}:${coord}`)
    if (shot?.signal) emit('fire-result', shot.signal)
}

watch(
    () => props.lastShotFired,
    (evt) => {
        if (!evt || props.ownerId === null || evt.targetTeamId !== props.ownerId) return
        const key = `${evt.attackerTeamId}:${evt.coord}`
        if (seenShots.has(key)) return
        seenShots.add(key)
        const attackType = evt.barrage ? 'solo-h' : (props.forceAttackType ?? attackTypeForSeed(evt.animationSeed, evt.firedAt))
        const mine = myPendingShots.delete(evt.coord)
        // Our own shot's window is over: close its Fire card as the attack starts.
        if (mine && props.warningMs === undefined && firing.value && targetCoord.value === evt.coord) closeFireCard()
        const targetEl = gridEl.value?.querySelector<HTMLElement>(`[data-coord="${evt.coord}"]`)
        if (targetEl) {
            pendingReveal.value.add(evt.coord)
            activeShots.value.push({
                id: nextShotId++,
                coord: evt.coord,
                attackerTeamId: evt.attackerTeamId,
                targetEl,
                result: evt.result,
                attackType,
                seed: evt.animationSeed,
                signal: mine ? evt : null,
                clear: false,
                barrage: evt.barrage ? barrageKey(evt) : null,
            })
            // Keep the result hidden page-wide until this animation lands.
            emit('shot-claimed', key)
        } else {
            // No cell to aim at — surface the outcome rather than swallowing it.
            pendingReveal.value.delete(evt.coord)
            if (mine) emit('fire-result', evt)
        }
    },
)

// Replaying a past shot from the feed: the same animation, with its marker
// (and wreck) hidden until the shell lands again. Nothing page-wide is held
// back, because the result is already public.
watch(
    () => props.replay?.nonce,
    () => {
        const picked = props.replay?.shot
        if (!picked || picked.targetTeamId !== props.ownerId) return
        // Any cell of a barrage plays the whole barrage again.
        const volley = barrageOf(picked, props.shots)
        const replayed = volley.length ? volley : [picked]
        if (activeShots.value.some((s) => replayed.some((r) => r.coord === s.coord))) return
        for (const shot of replayed) {
            const targetEl = gridEl.value?.querySelector<HTMLElement>(`[data-coord="${shot.coord}"]`)
            if (!targetEl) continue
            pendingReveal.value.add(shot.coord)
            activeShots.value.push({
                id: nextShotId++,
                coord: shot.coord,
                attackerTeamId: shot.attackerTeamId,
                targetEl,
                // A decoy landed as a hit; it plays as it did then.
                result: shot.result === 'decoy' ? 'hit' : shot.result,
                attackType: volley.length
                    ? 'solo-h'
                    : (props.forceAttackType ?? attackTypeForSeed(shot.animationSeed, shot.firedAt)),
                seed: shot.animationSeed,
                signal: null,
                clear: false,
                barrage: volley.length ? barrageKey(shot) : null,
            })
        }
    },
)

onUnmounted(() => clearTimeout(fireTimer))

// ── Barrages ──

const barrageShots = (key: string) => activeShots.value.filter((s) => s.barrage === key)

/** The first of a barrage's cells to arrive stages the attack for all of them. */
function isBarrageLead(shot: ActiveShot) {
    return barrageShots(shot.barrage!)[0]?.id === shot.id
}

function barrageCells(key: string): BarrageCell[] {
    return barrageShots(key).flatMap((s) => (s.result ? [{ coord: s.coord, el: s.targetEl, result: s.result }] : []))
}

/** The cell the barrage was aimed at, which it may have skipped; else the first it hit. */
function barrageAim(shot: ActiveShot) {
    const centre = barrageCentre(barrageShots(shot.barrage!).map((s) => s.coord))
    return gridEl.value?.querySelector<HTMLElement>(`[data-coord="${centre}"]`) ?? shot.targetEl
}

function onBarrageClear(key: string) {
    for (const shot of barrageShots(key)) onShotClear(shot.id)
}

function onBarrageDone(key: string) {
    for (const shot of barrageShots(key)) onShotDone(shot.id)
}

// ── The board's part of a shot landing ──
// AttackImpact plays the flash, the words and the stamp over the cell; the
// board moves its own pieces at the same burst: a miss sinks the floe and
// rocks the four round it, a hit jolts the board and flares the broken ice,
// and a ship that's sunk goes down where it lay before its wreck settles and
// its name is stamped on it. Some styles (molanisks, seamen, snakes, Solo H's ice, the shooting star, the train, the Draynor trees, Nex and the ram, Earl Grey's present) stay on
// the tile a while after impact; a ship they sank waits for them to leave
// before it goes down, so the sinking is never hidden under them.

const LINGERING = new Set<AttackType>(['molanisk', 'seamen', 'snake', 'solo-h', 'nuke', 'train', 'tree', 'ram', 'sled'])

const LAND_MS = 1000
const JOLT_MS = 420
const SINK_MS = 3000
const STAMP_MS = 2200

const landed = ref<Map<string, ShotResult>>(new Map())
const jolt = ref(false)
const sinkingCoords = ref<Set<string>>(new Set())
const heldCoords = ref<Set<string>>(new Set())
const settlingCoords = ref<Set<string>>(new Set())
const sunkStamps = ref<{ key: string; text: string; left: number; top: number }[]>([])
let landTimers: ReturnType<typeof setTimeout>[] = []

/** The floes round a miss, which rock as it lands. */
const bobbing = computed(() => {
    const out = new Set<string>()
    for (const [coord, result] of landed.value) {
        if (result !== 'miss') continue
        const { row, col } = parseCoord(coord)
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            if (row + dr! >= 0 && col + dc! >= 0) out.add(formatCoord(row + dr!, col + dc!))
        }
    }
    return out
})

function later(fn: () => void, ms: number) {
    landTimers.push(setTimeout(fn, ms))
}

function withCoord<T>(set: Set<T>, coord: T, on: boolean) {
    const next = new Set(set)
    if (on) next.add(coord)
    else next.delete(coord)
    return next
}

function land(coord: string, result: ShotResult, waitForClear: boolean) {
    landed.value = new Map(landed.value).set(coord, result)
    later(() => {
        const next = new Map(landed.value)
        next.delete(coord)
        landed.value = next
    }, LAND_MS)
    if (result === 'miss') return
    jolt.value = true
    later(() => (jolt.value = false), JOLT_MS)
    if (result !== 'sunk') return
    if (waitForClear) heldCoords.value = withCoord(heldCoords.value, coord, true)
    else sink(coord)
}

/** The tile under a shot is clear of its attack: a ship held for it goes down now. */
function onShotClear(id: number) {
    const shot = activeShots.value.find((s) => s.id === id)
    if (!shot) return
    shot.clear = true
    if (heldCoords.value.has(shot.coord)) sink(shot.coord)
}

function sink(coord: string) {
    heldCoords.value = withCoord(heldCoords.value, coord, false)
    sinkingCoords.value = withCoord(sinkingCoords.value, coord, true)
    later(() => {
        sinkingCoords.value = withCoord(sinkingCoords.value, coord, false)
        settlingCoords.value = withCoord(settlingCoords.value, coord, true)
        stampWreck(coord)
    }, SINK_MS)
    later(() => {
        settlingCoords.value = withCoord(settlingCoords.value, coord, false)
        sunkStamps.value = sunkStamps.value.filter((s) => s.key !== coord)
    }, SINK_MS + STAMP_MS)
}

/** "Destroyer sunk", stamped in the middle of the wreck the shot at coord finished. */
function stampWreck(coord: string) {
    const ship = allWrecks.value.find((w) => w.cells.includes(coord))
    const grid = gridEl.value
    if (!ship || !grid) return
    const rects = ship.cells
        .map((c) => grid.querySelector<HTMLElement>(`[data-coord="${c}"]`)?.getBoundingClientRect())
        .filter((r): r is DOMRect => !!r)
    if (!rects.length) return
    const left = (Math.min(...rects.map((r) => r.left)) + Math.max(...rects.map((r) => r.right))) / 2
    const top = (Math.min(...rects.map((r) => r.top)) + Math.max(...rects.map((r) => r.bottom))) / 2
    // Keep the stamp on the board: a ship by the edge gets it nudged inwards.
    // Its width is estimated from the text (24px caps, wide spacing, padding).
    const text = `${ship.displayName} sunk`
    const half = (text.length * 20 + 40) / 2
    const board = grid.getBoundingClientRect()
    const lo = Math.max(board.left, 0) + half
    const hi = Math.min(board.right, window.innerWidth) - half
    sunkStamps.value = [
        ...sunkStamps.value,
        { key: coord, text, left: lo <= hi ? Math.min(Math.max(left, lo), hi) : (lo + hi) / 2, top },
    ]
}

function clearLanding() {
    landTimers.forEach(clearTimeout)
    landTimers = []
    landed.value = new Map()
    jolt.value = false
    heldCoords.value = new Set()
    sinkingCoords.value = new Set()
    settlingCoords.value = new Set()
    sunkStamps.value = []
}

onUnmounted(clearLanding)

function onShotDone(id: number) {
    const shot = activeShots.value.find((s) => s.id === id)
    if (shot) {
        pendingReveal.value.delete(shot.coord)
        // In case the attack ended (or was skipped) without saying the tile was clear.
        if (heldCoords.value.has(shot.coord)) sink(shot.coord)
        // Safety net in case the animation ended without a burst.
        emit('shot-landed', `${shot.attackerTeamId}:${shot.coord}`)
    }
    activeShots.value = activeShots.value.filter((s) => s.id !== id)
}

// The page's auto-switch waits for this before counting down its return.
watch(
    () =>
        activeShots.value.length > 0 ||
        heldCoords.value.size > 0 ||
        sinkingCoords.value.size > 0 ||
        settlingCoords.value.size > 0,
    (active) => emit('animating', active),
)

// Switching boards: an open dialog would aim at the other team's waters, and a
// running animation would carry on over the new board (cells are reused by
// coord). Close the one, cancel the other.
function skipAttacks() {
    clearLanding()
    if (!activeShots.value.length) return
    for (const s of activeShots.value) {
        pendingReveal.value.delete(s.coord)
        emit('shot-landed', `${s.attackerTeamId}:${s.coord}`)
    }
    activeShots.value = []
}

watch(
    () => props.ownerId,
    () => {
        if (!firing.value) targetCoord.value = null
        skipAttacks()
    },
)

// The tab went into the background: the browser freezes animations there, so a running attack
// would sit half-played and finish (with its sounds) whenever the tab comes back. End it now;
// its result just shows.
function onVisibility() {
    if (document.visibilityState === 'hidden') skipAttacks()
}
onMounted(() => document.addEventListener('visibilitychange', onVisibility))
onUnmounted(() => document.removeEventListener('visibilitychange', onVisibility))
</script>
