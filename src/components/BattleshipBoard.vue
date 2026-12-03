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

            <div class="battle-board-grid" ref="gridEl">
                <template v-if="shape && ownerId !== null">
                    <div v-for="cell in cells" :key="cell.coord" class="battle-board-cell" :class="cellClasses(cell)"
                        :style="cellGridStyle(cell)" :data-coord="cell.coord" @click="onCellClick(cell)"
                        @mouseenter="onCellHover($event, cell)">
                        <!-- Markers sit above hull art, so a hit on a ship stays readable. -->
                        <span v-if="cell.playable && shotAt.has(cell.coord) && !isHidden(cell.coord)" class="shot-marker"
                            :class="[markerClass(cell.coord), { 'over-wreck': hullCells.has(cell.coord) }]">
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
                        :class="{ vertical: hull.orientation === 'vertical', selected: hull.key === selected, sunk: hull.sunk }"
                        :style="hullGridStyle(hull)">
                        <img v-if="hull.image" class="own-ship-img" :src="shipImageSrc(hull.image)" :alt="hull.displayName" />
                        <template v-else>{{ hull.displayName }}</template>
                    </div>

                    <!-- Anyone else's board: only ships already sunk, where they really lay. -->
                    <div v-for="ship in wrecks" :key="'sunk-' + ship.key" class="sunk-ship-reveal"
                        :class="{ vertical: ship.orientation === 'vertical', 'has-img': ship.image }"
                        :style="hullGridStyle(ship)" :title="`${possessive(ownerName)} ${ship.displayName}, sunk`">
                        <img v-if="ship.image" class="sunk-ship-img" :src="shipImageSrc(ship.image)"
                            :alt="ship.displayName" @error="onShipImgError(ship.image)" />
                        <template v-else>{{ ship.displayName }}</template>
                    </div>

                    <template v-for="shot in activeShots" :key="shot.id">
                        <CannonShot v-if="shot.attackType === 'cannon'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <NukeDrop v-else-if="shot.attackType === 'nuke'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <OrbitalLaser v-else-if="shot.attackType === 'laser'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <KrakenTentacle v-else-if="shot.attackType === 'kraken'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <SnakeAttack v-else-if="shot.attackType === 'snake'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <SeamenAttack v-else-if="shot.attackType === 'seamen'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <MolaniskAttack v-else-if="shot.attackType === 'molanisk'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <SoloHAttack v-else-if="shot.attackType === 'solo-h'" :target-el="shot.targetEl"
                            :result="shot.result" :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                        <StormStrike v-else :target-el="shot.targetEl" :result="shot.result"
                            :attacker-color="colorOf(shot.attackerTeamId)" :defender-name="ownerName"
                            @burst="onShotBurst(shot.coord)" @done="onShotDone(shot.id)" />
                    </template>
                </template>
                <div v-else class="battle-board-placeholder">{{ shape ? 'Waiting for the teams…' : 'Loading board…' }}</div>
            </div>
        </div>

        <div v-if="targetCoord" class="tile-modal-backdrop" @click.self="closeModal">
            <div class="tile-modal">
                <div class="tile-modal-header">
                    <div class="tile-modal-header-left">
                        <span class="tile-modal-coord">{{ targetCoord }}</span>
                        <span class="tile-modal-status-pill ready">{{ firing ? 'Firing…' : 'Target' }}</span>
                    </div>
                    <button class="tile-modal-close" :disabled="firing" @click="closeModal">✕</button>
                </div>

                <div class="tile-modal-body">
                    <p class="tile-modal-description">
                        Fire one bullet at <strong>{{ targetCoord }}</strong> in {{ possessive(ownerName) }} waters?
                        You have <strong>{{ bullets }}</strong> {{ bullets === 1 ? 'bullet' : 'bullets' }}.
                    </p>
                </div>

                <div class="tile-modal-footer">
                    <button class="tile-modal-cancel-btn" :disabled="firing" @click="closeModal">Cancel</button>
                    <button class="tile-modal-fire-btn" :class="{ firing }" :disabled="firing" @click="fireTarget">
                        <span v-if="firing" class="tile-modal-fire-spinner" aria-hidden="true" />
                        {{ firing ? 'Attack incoming…' : '⚓ Fire' }}
                    </button>
                </div>
            </div>
        </div>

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
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { BoardShape, Decoy, Orientation, OwnShip, Shield, ShotResult } from '@/api/types'
import type { FleetShip, Shot, Team } from '@/utils/gameModel'
import { ATTACK_WARNING_MS, type ShotFiredSignal } from '@/composables/useGameData'
import { placementProblem, shipCells } from '@/utils/board'
import { formatCoord } from '@/utils/coord'
import { hullAt, shipImageSrc, wreckOf, type Wreck } from '@/utils/wrecks'
import { possessive } from '@/utils/possessive'
import { attackTypeForSeed, type AttackType } from '@/utils/attackTypes'
import { teamColor } from '@/utils/teamColors'
import { ITEM_INFO, sonarBox, type BoardAim, type SonarReading } from '@/utils/portSarim'
import { cellTip, plainTip, type CellTip } from '@/utils/cellTip'
import ItemIcon from './ItemIcon.vue'
import CannonShot from './CannonShot.vue'
import NukeDrop from './NukeDrop.vue'
import OrbitalLaser from './OrbitalLaser.vue'
import KrakenTentacle from './KrakenTentacle.vue'
import StormStrike from './StormStrike.vue'
import SnakeAttack from './SnakeAttack.vue'
import SeamenAttack from './SeamenAttack.vue'
import MolaniskAttack from './MolaniskAttack.vue'
import SoloHAttack from './SoloHAttack.vue'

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
    orientation?: Orientation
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
    place: [ship: string, bow: string, orientation: Orientation]
    select: [ship: string | null]
    /** A target was picked for the item being aimed. */
    aim: [coord: string]
}>()

const ownerName = computed(() => props.teams.find((t) => t.id === props.ownerId)?.name ?? 'This team')

function colorOf(teamId: number) {
    return teamColor(props.teams, teamId)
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
        gridRow: `${ship.row + 1} / span ${ship.orientation === 'vertical' ? ship.length : 1}`,
        gridColumn: `${ship.col + 1} / span ${ship.orientation === 'horizontal' ? ship.length : 1}`,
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
        ...hullAt({ key: s.key, displayName: s.name, image: s.image }, s.cells!),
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

const wrecks = computed(() => {
    if (props.ownShips) return []
    // A wreck whose finishing shot is still animating waits for the impact.
    const hidden = new Set([...pendingReveal.value, ...inFlightCoords.value])
    return props.fleet.flatMap((ship) => {
        const wreck = wreckOf(ship)
        if (!wreck || wreck.cells.some((c) => hidden.has(c))) return []
        return [{ ...wreck, image: wreck.image && !failedShipImages.value.has(wreck.image) ? wreck.image : null }]
    })
})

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
    const orientation = props.orientation ?? 'h'
    const problem = placementProblem(
        props.shape,
        placedOwn.value.map((s) => ({ key: s.key, cells: s.cells! })),
        { key: ship.key, name: ship.name, length: ship.length },
        hovered.value,
        orientation,
    )
    return { cells: new Set(shipCells(hovered.value, orientation, ship.length)), problem }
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
    return {
        'sunk-cell': wrecks.value.some((w) => w.cells.includes(cell.coord)),
        fired: shotAt.value.has(cell.coord),
        targetable: isTargetable(cell),
        'preview-ok': inPreview && !preview.value!.problem,
        'preview-bad': inPreview && !!preview.value!.problem,
        placeable: !!props.canPlace && (!!selectedShip.value || ownShipAt.value.has(cell.coord)),
        aimable: !!props.aim,
        shielded: shieldUntil.value.has(cell.coord),
    }
}

// Clicks are actions: place the ship in hand, pick up a placed one, or aim.
// Firing goes through a confirm dialog so a stray click never spends a bullet.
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
            if (preview.value && !preview.value.problem) emit('place', ship.key, cell.coord, props.orientation ?? 'h')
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
    /** This client fired it: its outcome toast waits for the burst. */
    signal: ShotFiredSignal | null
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

    // Hold the dialog open with the button spinning for the warning window, so
    // the firer sees the same countdown everyone else is getting.
    fireTimer = setTimeout(() => {
        firing.value = false
        targetCoord.value = null
    }, ATTACK_WARNING_MS)
}

function onShotBurst(coord: string) {
    pendingReveal.value.delete(coord)
    const shot = activeShots.value.find((s) => s.coord === coord)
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
        const attackType = props.forceAttackType ?? attackTypeForSeed(evt.animationSeed, evt.firedAt)
        const mine = myPendingShots.delete(evt.coord)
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
                signal: mine ? evt : null,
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
        const shot = props.replay?.shot
        if (!shot || shot.targetTeamId !== props.ownerId) return
        const targetEl = gridEl.value?.querySelector<HTMLElement>(`[data-coord="${shot.coord}"]`)
        if (!targetEl || activeShots.value.some((s) => s.coord === shot.coord)) return
        pendingReveal.value.add(shot.coord)
        activeShots.value.push({
            id: nextShotId++,
            coord: shot.coord,
            attackerTeamId: shot.attackerTeamId,
            targetEl,
            // A decoy landed as a hit; it plays as it did then.
            result: shot.result === 'decoy' ? 'hit' : shot.result,
            attackType: props.forceAttackType ?? attackTypeForSeed(shot.animationSeed, shot.firedAt),
            signal: null,
        })
    },
)

onUnmounted(() => clearTimeout(fireTimer))

function onShotDone(id: number) {
    const shot = activeShots.value.find((s) => s.id === id)
    if (shot) {
        pendingReveal.value.delete(shot.coord)
        // Safety net in case the animation ended without a burst.
        emit('shot-landed', `${shot.attackerTeamId}:${shot.coord}`)
    }
    activeShots.value = activeShots.value.filter((s) => s.id !== id)
}

// The page's auto-switch waits for this before counting down its return.
watch(
    () => activeShots.value.length > 0,
    (active) => emit('animating', active),
)

// Switching boards: an open dialog would aim at the other team's waters, and a
// running animation would carry on over the new board (cells are reused by
// coord). Close the one, cancel the other.
watch(
    () => props.ownerId,
    () => {
        if (!firing.value) targetCoord.value = null
        if (!activeShots.value.length) return
        for (const s of activeShots.value) {
            pendingReveal.value.delete(s.coord)
            emit('shot-landed', `${s.attackerTeamId}:${s.coord}`)
        }
        activeShots.value = []
    },
)
</script>
