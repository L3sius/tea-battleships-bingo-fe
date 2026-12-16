<template>
    <div class="characters-lab">
        <h1>Characters lab</h1>
        <p v-if="error" class="characters-lab-error">{{ error }}</p>
        <p v-else-if="!ready">Loading…</p>
        <div class="characters-lab-grid">
            <figure v-for="panel in panels" :key="panel.key">
                <canvas :ref="(el) => setCanvas(panel.key, el)" :class="panel.key" />
                <figcaption>{{ panel.label }}</figcaption>
            </figure>
        </div>

        <h2>Attacks</h2>
        <p>
            A stand-in board: click a cell to attack it, as a shot with the chosen result. The cannon's
            gunner is one of the crew (comma-separated names) with a tea-hub look, else a deckhand.
        </p>
        <div class="characters-lab-results">
            <button v-for="a in attacks" :key="a" type="button" :class="{ active: attackType === a }"
                @click="attackType = a">
                {{ a }}
            </button>
        </div>
        <label v-if="attackType === 'cannon'" class="characters-lab-crew">
            Crew <input v-model="crewText" type="text" />
        </label>
        <div class="characters-lab-results">
            <button v-for="r in results" :key="r" type="button" :class="{ active: result === r }" @click="result = r">
                {{ r }}
            </button>
        </div>
        <div class="characters-lab-board">
            <div v-for="i in 64" :key="i" :ref="(el) => setCell(i, el)" :data-coord="i" class="characters-lab-cell"
                @click="attack(i)" />
        </div>
        <SoloHAttack v-if="shot && attackType === 'barrage'" :key="'b' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id"
            :cells="shot.result ? barrageCells(shot.cell, shot.result) : []" @done="shot = null" />
        <SoloHAttack v-else-if="shot && attackType === 'solo-h'" :key="shot.id" :target-el="shot.el" :result="shot.result"
            attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <StarCrash v-else-if="shot && attackType === 'star'" :key="'s' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <GodSpells v-else-if="shot && attackType === 'gods'" :key="'g' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <KrakenAttack v-else-if="shot && attackType === 'kraken'" :key="'k' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <TemporossStorm v-else-if="shot && attackType === 'storm'" :key="'t' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <SnakeAttack v-else-if="shot && attackType === 'snake'" :key="'n' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <SeamenAttack v-else-if="shot && attackType === 'seamen'" :key="'m' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" @done="shot = null" />
        <MolaniskAttack v-else-if="shot && attackType === 'molanisk'" :key="'l' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <EggAttack v-else-if="shot && attackType === 'egg'" :key="'e' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <TrainAttack v-else-if="shot && attackType === 'train'" :key="'r' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <DraynorTrees v-else-if="shot && attackType === 'tree'" :key="'d' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <NexRam v-else-if="shot && attackType === 'ram'" :key="'x' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <SledDrop v-else-if="shot && attackType === 'sled'" :key="'z' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <DoomAttack v-else-if="shot && attackType === 'doom'" :key="'o' + shot.id" :target-el="shot.el"
            :result="shot.result" attacker-color="#7fb8ff" defender-name="Blue" :seed="shot.id" @done="shot = null" />
        <CannonShot v-else-if="shot" :key="'c' + shot.id" :target-el="shot.el" :result="shot.result"
            attacker-color="#7fb8ff" defender-name="Blue" :crew="crew" :seed="shot.id" @done="shot = null" />
    </div>
</template>

<script setup lang="ts">
// Dev-only: Solo H and the ice barrage effects from public/characters/, posed by src/characters/,
// to check the export and the renderer before an attack animation uses them, and a stand-in
// board to play the attacks built on them (Solo H and his Port Sarim barrage, the cannon, the shooting star, the god wizards,
// the Kraken, Tempoross's storm, Parala's molanisks, Complex's snakes, Chrisog's eggs, the train,
// Vyturys's trees, Nex cursing Ram Effect, Earl Grey's sled, Solo H and Chrisog meeting Doom) and the one drawn in CSS (the seamen).
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
    loadAnimation,
    loadFramemap,
    loadIndex,
    loadModel,
    type Animation,
    type Framemap,
} from '@/characters/files'
import { frameAt, TICK_MS } from '@/characters/pose'
import { Figure, render, type View } from '@/characters/stage'
import type { ShotResult } from '@/api/types'
import SoloHAttack from '@/components/SoloHAttack.vue'
import CannonShot from '@/components/CannonShot.vue'
import StarCrash from '@/components/StarCrash.vue'
import GodSpells from '@/components/GodSpells.vue'
import KrakenAttack from '@/components/KrakenAttack.vue'
import TemporossStorm from '@/components/TemporossStorm.vue'
import SnakeAttack from '@/components/SnakeAttack.vue'
import SeamenAttack from '@/components/SeamenAttack.vue'
import EggAttack from '@/components/EggAttack.vue'
import TrainAttack from '@/components/TrainAttack.vue'
import DraynorTrees from '@/components/DraynorTrees.vue'
import NexRam from '@/components/NexRam.vue'
import SledDrop from '@/components/SledDrop.vue'
import DoomAttack from '@/components/DoomAttack.vue'
import MolaniskAttack from '@/components/MolaniskAttack.vue'

const attacks = ['solo-h', 'barrage', 'cannon', 'star', 'gods', 'kraken', 'storm', 'snake', 'seamen', 'molanisk', 'egg', 'train', 'tree', 'ram', 'sled', 'doom'] as const
const asked = new URLSearchParams(window.location.search).get('attack')
const attackType = ref<(typeof attacks)[number]>(attacks.find((a) => a === asked) ?? 'solo-h')
const crewText = ref(new URLSearchParams(window.location.search).get('crew') ?? 'Solo H, L3sius, Vyturys, Someone New')
const crew = computed(() => crewText.value.split(',').map((n) => n.trim()).filter(Boolean))

const results: ShotResult[] = ['hit', 'miss', 'sunk']
const result = ref<ShotResult>('hit')
const cells = new Map<number, HTMLElement>()
function setCell(i: number, el: unknown) {
    if (el instanceof HTMLElement) cells.set(i, el)
}
const shot = ref<{ id: number; cell: number; el: HTMLElement; result: ShotResult | null } | null>(null)
let shotId = 0
/** Fires at cell `i`; the result comes back a moment later, like a real shot's response. */
function attack(i: number) {
    const el = cells.get(i)
    if (!el) return
    const fired = { id: ++shotId, cell: i, el, result: null as ShotResult | null }
    shot.value = fired
    const outcome = result.value
    setTimeout(() => {
        if (shot.value?.id === fired.id) shot.value = { ...fired, result: outcome }
    }, 400)
}

/** A barrage at cell `i` of the 8x8 stand-in board: the cell with the chosen result, its arms alternating hit and miss. */
function barrageCells(i: number, result: ShotResult) {
    const col = (i - 1) % 8
    const arms = [i - 8, i + 8, col > 0 ? i - 1 : 0, col < 7 ? i + 1 : 0].filter((n) => n >= 1 && n <= 64)
    return [i, ...arms].flatMap((n, k) => {
        const el = cells.get(n)
        const res: ShotResult = k === 0 ? result : k % 2 ? 'hit' : 'miss'
        return el ? [{ coord: String(n), el, result: res }] : []
    })
}

const TILE = 128

const panels = [
    { key: 'caster', label: 'Solo H: idle, then the barrage cast' },
    { key: 'travel', label: 'Ice barrage projectile (spotanim 368), looping' },
    { key: 'impact', label: 'Ice barrage impact (spotanim 369), looping' },
    { key: 'scene', label: 'Together: cast, projectile, impact' },
] as const
type PanelKey = (typeof panels)[number]['key']

const canvases = new Map<PanelKey, HTMLCanvasElement>()
function setCanvas(key: PanelKey, el: unknown) {
    if (el instanceof HTMLCanvasElement) canvases.set(key, el)
}

const ready = ref(false)
const error = ref<string | null>(null)
const figures: Figure[] = []
let frameRequest = 0

interface Clip {
    figure: Figure
    animation: Animation
    skeleton: Framemap
}

/** Sizes a canvas's drawing buffer to its laid-out size, for sharp pixels. */
function fit(canvas: HTMLCanvasElement) {
    const ratio = window.devicePixelRatio || 1
    const w = Math.round(canvas.clientWidth * ratio)
    const h = Math.round(canvas.clientHeight * ratio)
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
    }
}

/** Shows `clip` `ticks` into its animation, or hides it outside 0..length when not looping. */
function play(clip: Clip, ticks: number, loop: boolean): boolean {
    if (!loop && (ticks < 0 || ticks >= clip.animation.ticks)) return false
    clip.figure.show(clip.animation.frames[frameAt(clip.animation, ticks, loop)] ?? null, clip.skeleton)
    return true
}

onMounted(async () => {
    try {
        const index = await loadIndex()
        const solo = index.characters['solo-h']
        const idle = index.animations['staff-idle']
        const cast = index.animations['barrage-cast']
        const travel = index.effects['ice-barrage-travel']
        const impact = index.effects['ice-barrage-impact']
        if (!solo || !idle || !cast || !travel?.animation || !impact?.animation)
            throw new Error('public/characters/index.json lacks Solo H or the barrage; re-run the export')

        const [soloModel, travelModel, impactModel, playerSkeleton, idleAnim, castAnim, travelAnim, impactAnim] =
            await Promise.all([
                loadModel(solo.model),
                loadModel(travel.model),
                loadModel(impact.model),
                loadFramemap(idle.framemap),
                loadAnimation(idle.id),
                loadAnimation(cast.id),
                loadAnimation(travel.animation.id),
                loadAnimation(impact.animation.id),
            ])
        const [travelSkeleton, impactSkeleton] = await Promise.all([
            loadFramemap(travelAnim.framemap),
            loadFramemap(impactAnim.framemap),
        ])

        const make = (model: typeof soloModel, effect?: { scale: [number, number] }) => {
            const figure = new Figure(model, effect ? { scale: effect.scale, effect: true } : {})
            figures.push(figure)
            return figure
        }
        // Each panel has its own figures, as a figure holds one pose at a time.
        const caster = make(soloModel)
        const travelAlone = make(travelModel, travel)
        const impactAlone = make(impactModel, impact)
        const sceneCaster = make(soloModel)
        const sceneTravel = make(travelModel, travel)
        const sceneImpact = make(impactModel, impact)

        // Facing right, across the scene at the target 5 tiles away.
        const distance = 5 * TILE
        sceneCaster.root.position.set(-distance / 2, 0, 0)
        sceneCaster.root.rotation.y = Math.PI / 2
        sceneTravel.root.rotation.y = Math.PI / 2
        sceneImpact.root.position.set(distance / 2, 0, 0)

        const height = caster.height
        const characterView: View = { center: { x: 0, y: height * 0.55, z: 0 }, span: height * 1.4 }
        const effectView: View = { center: { x: 0, y: height * 0.9, z: 0 }, span: height * 2.6 }
        const sceneView: View = { center: { x: 0, y: height * 0.9, z: 0 }, span: height * 2.4 }

        // The caster's routine: idle, then the cast once.
        const IDLE_TICKS = 100
        // The scene's timeline, in client ticks: cast, launch, flight, then the impact plays out.
        const CAST_AT = 50
        const LAUNCH_AT = CAST_AT + 20
        const FLIGHT = 40
        const SCENE_TICKS = LAUNCH_AT + FLIGHT + impactAnim.ticks + 40
        const LAUNCH_HEIGHT = height * 0.7
        const ARC = TILE

        const clip = (figure: Figure, animation: Animation, skeleton: Framemap): Clip => ({
            figure,
            animation,
            skeleton,
        })
        const casterIdle = clip(caster, idleAnim, playerSkeleton)
        const casterCast = clip(caster, castAnim, playerSkeleton)
        const travelLoop = clip(travelAlone, travelAnim, travelSkeleton)
        const impactLoop = clip(impactAlone, impactAnim, impactSkeleton)
        const sceneIdle = clip(sceneCaster, idleAnim, playerSkeleton)
        const sceneCast = clip(sceneCaster, castAnim, playerSkeleton)
        const sceneFly = clip(sceneTravel, travelAnim, travelSkeleton)
        const sceneHit = clip(sceneImpact, impactAnim, impactSkeleton)

        const start = performance.now()
        ready.value = true
        // ?t=<client ticks> freezes every panel at that moment, for checking timings frame by frame.
        const frozen = Number(new URLSearchParams(window.location.search).get('t'))
        const freeze = Number.isFinite(frozen) && window.location.search.includes('t=') ? frozen : null

        const tick = (now: number) => {
            const ticks = freeze ?? Math.floor((now - start) / TICK_MS)

            const routine = ticks % (IDLE_TICKS + castAnim.ticks)
            if (routine < IDLE_TICKS) play(casterIdle, routine, true)
            else play(casterCast, routine - IDLE_TICKS, false)
            play(travelLoop, ticks, true)
            play(impactLoop, ticks, true)

            const t = ticks % SCENE_TICKS
            if (!play(sceneCast, t - CAST_AT, false)) play(sceneIdle, t, true)
            const visible = [sceneCaster]
            const flown = (t - LAUNCH_AT) / FLIGHT
            if (flown >= 0 && flown < 1) {
                play(sceneFly, t - LAUNCH_AT, true)
                sceneTravel.root.position.set(
                    -distance / 2 + distance * flown,
                    LAUNCH_HEIGHT * (1 - flown) + Math.sin(flown * Math.PI) * ARC,
                    0,
                )
                visible.push(sceneTravel)
            }
            if (play(sceneHit, t - LAUNCH_AT - FLIGHT, false)) visible.push(sceneImpact)

            const draw = (key: PanelKey, shown: Figure[], view: View) => {
                const canvas = canvases.get(key)
                if (!canvas) return
                fit(canvas)
                render(canvas, shown, view)
            }
            draw('caster', [caster], characterView)
            draw('travel', [travelAlone], effectView)
            draw('impact', [impactAlone], effectView)
            draw('scene', visible, sceneView)
            frameRequest = requestAnimationFrame(tick)
        }
        frameRequest = requestAnimationFrame(tick)
    } catch (err) {
        error.value = err instanceof Error ? err.message : String(err)
    }
})

onUnmounted(() => {
    cancelAnimationFrame(frameRequest)
    for (const figure of figures) figure.dispose()
})
</script>

<style scoped>
.characters-lab {
    padding: 1.5rem;
    max-width: 1200px;
    margin: 0 auto;
}

.characters-lab-error {
    color: #ff8a8a;
}

.characters-lab-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 1rem;
}

.characters-lab-grid figure {
    margin: 0;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 6px;
    padding: 0.5rem;
}

.characters-lab-grid canvas {
    display: block;
    width: 100%;
    height: 320px;
}

.characters-lab-grid canvas.scene {
    height: 320px;
}

.characters-lab-grid figure:last-child {
    grid-column: 1 / -1;
}

.characters-lab-results {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
}

.characters-lab-results button.active {
    outline: 2px solid var(--color-primary);
}

.characters-lab-crew input {
    width: 28rem;
    margin-left: 0.5rem;
}

.characters-lab-board {
    display: grid;
    grid-template-columns: repeat(8, 52px);
    gap: 3px;
    justify-content: center;
    padding: 2rem 0 6rem;
}

.characters-lab-cell {
    height: 52px;
    background: rgba(160, 200, 255, 0.12);
    border-radius: 4px;
    cursor: pointer;
}

figcaption {
    margin-top: 0.4rem;
    font-size: 0.85rem;
    opacity: 0.8;
}
</style>
