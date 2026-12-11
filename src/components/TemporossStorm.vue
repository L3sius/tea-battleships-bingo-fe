<template>
    <canvas v-if="staged" ref="canvasEl" class="tempoross-storm" aria-hidden="true" />
    <div v-if="speech" class="overhead-text" :style="{ left: `${speech.x}px`, top: `${speech.y}px` }">
        {{ speech.text }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/temporossStorm.css'
import '@/assets/overheadText.css'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimation, loadFramemap, loadIndex, loadModel, type Animation, type Framemap } from '@/characters/files'
import { frameAt, TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import { castLine, planStorm, sinkLine, type StormPlan } from '@/utils/tempoross'
import { playSound } from '@/utils/sound'
import AttackImpact from './AttackImpact.vue'

const props = defineProps<{
    targetEl: HTMLElement
    /** null while the real shot is still in flight over the network */
    result: ShotResult | null
    attackerColor: string
    /** Only known once the fire response has come back; null until then. */
    defenderName: string | null
    /** The shot's animation seed, so every viewer sees the same. */
    seed: number
}>()

const emit = defineEmits<{ done: []; burst: [] }>()

// Tempoross surfaces out of the sea beside the cell and calls down its storm: a lightning cloud
// gathers over the cell, charges and strikes it, which is the reveal. Then the cloud blows over and
// Tempoross sinks back under. Tempoross, its cloud and the lightning are the game's own models and
// animations (src/characters/, exported by scripts/export-characters.mjs), drawn into one
// full-viewport canvas like the Kraken; the sounds are the game's own too (scripts/sounds.json).

const PREFERS_REDUCED_MOTION =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

// The timeline, in client ticks (20 ms).
/**
 * Where in the game's surfacing animation to start (before it, there's only the swirl), and how
 * much faster than the game it plays: the game's takes over eight seconds.
 */
const RISE_FROM = 60
const RISE_RATE = 2
/** A breath between surfacing and calling the storm. */
const WAIT_BEFORE_CAST = 5
/** Into its cast, when the cloud starts to gather over the cell. */
const CLOUD_INTO_CAST = 20
/** The cloud's growing and shrinking, and Tempoross's sinking, are slow in the game; they play this much faster here. */
const CLOUD_RATE = 2
const SINK_RATE = 1.5
/** How long the cloud crackles before it strikes. */
const CHARGE = 30
/** Into the lightning's animation, when the bolt hits the cell. */
const STRIKE_INTO_BOLT = 35
/** After the strike, how long Tempoross waits before it sinks. */
const SINK_AFTER_STRIKE = 50
/** The lightning sound starts a moment before the bolt lands, and the thunder after it. */
const CRACK_LEAD = 4
const THUNDER_AFTER = 8
/** The sink line comes a little before it goes under. */
const SINK_SPEECH_BEFORE = 30
const SINK_SPEECH = 70
const CAST_SPEECH = 80
const FADE_IN = 10
/** Its swirl is still there once it's under; it fades out rather than vanishing. */
const FADE_OUT = 15
/** Turned towards the cell and the viewer. */
const TURN = Math.PI / 3
/** How high the cloud floats over the cell, in game units at its own size. */
const CLOUD_LIFT = 0
/** How high over Tempoross its lines go, in game units. */
const SPEECH_HEIGHT = 40

interface Pos {
    x: number
    y: number
}

const canvasEl = ref<HTMLCanvasElement | null>(null)
const staged = ref(false)
const targetPos = ref<Pos | null>(null)
const burst = ref<ShotResult | null>(null)
const speech = ref<{ x: number; y: number; text: string } | null>(null)

interface Clip {
    animation: Animation
    skeleton: Framemap
}

let frame = 0
let startedAt = 0
let struck = false
let impactDone = false
let stormGone = false
let disposed = false
const figures: Figure[] = []
const played = new Set<string>()

/** Does something once per attack, however many frames pass its moment. */
function once(key: string, play: () => void) {
    if (played.has(key)) return
    played.add(key)
    play()
}

onMounted(async () => {
    const rect = props.targetEl.getBoundingClientRect()
    targetPos.value = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    if (PREFERS_REDUCED_MOTION) return skip()
    try {
        await stage(rect)
    } catch {
        // No WebGL, or the models failed to load: the shot still lands, just without the storm.
        skip()
    }
})

function skip() {
    speech.value = null
    staged.value = false
    struck = true
    stormGone = true
    maybeShowBurst()
}

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index] = await Promise.all([import('@/characters/stage'), loadIndex()])
    function need<T>(value: T | null | undefined, what: string): T {
        if (!value) throw new Error(`export lacks ${what}`)
        return value
    }
    const animation = async (key: string): Promise<Clip> => {
        const entry = need(index.animations[key], key)
        const [anim, skeleton] = await Promise.all([loadAnimation(entry.id), loadFramemap(entry.framemap)])
        return { animation: anim, skeleton }
    }
    const npc = async (key: string, aboveGround = false): Promise<Figure> => {
        const entry = need(index.npcs?.[key], key)
        const figure = new Figure(await loadModel(entry.model), { scale: entry.scale, aboveGround })
        figures.push(figure)
        return figure
    }

    const [rise, ready, cast, sink, grow, charge, attack, shrink, bolt] = await Promise.all([
        animation('tempoross-spawn'),
        animation('tempoross-ready'),
        animation('tempoross-cast'),
        animation('tempoross-death'),
        animation('cloud-grow'),
        animation('cloud-charge'),
        animation('cloud-attack'),
        animation('cloud-shrink'),
        animation('cloud-strike'),
    ])
    // Tempoross rises out of the sea and sinks back into it, so nothing under the water shows.
    const [boss, cloud, lightning] = await Promise.all([
        npc('tempoross', true),
        npc('lightning-cloud'),
        npc('lightning-strike'),
    ])
    if (disposed) return

    const width = window.innerWidth
    const height = window.innerHeight
    const plan = planStorm(
        { x: targetPos.value!.x, y: targetPos.value!.y, size: Math.min(rect.width, rect.height) },
        { width, height },
    )
    const ground = new ScreenGround(width, height, plan.scale)
    for (const f of [cloud, lightning]) f.root.scale.setScalar(plan.cloudScale)
    boss.root.rotation.y = -plan.dir * TURN

    staged.value = true
    await nextTick()
    const canvas = canvasEl.value
    if (!canvas || disposed) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)

    const tl = timelineOf({
        rise: rise.animation.ticks,
        cast: cast.animation.ticks,
        grow: grow.animation.ticks,
        attack: attack.animation.ticks,
        bolt: bolt.animation.ticks,
        shrink: shrink.animation.ticks,
        sink: sink.animation.ticks,
    })
    const view = ground.view()
    const bossTop = boss.height + SPEECH_HEIGHT
    startedAt = performance.now()

    const pose = (figure: Figure, clip: Clip, ticks: number, loop: boolean) =>
        figure.show(clip.animation.frames[frameAt(clip.animation, ticks, loop)] ?? null, clip.skeleton)

    const tick = (now: number) => {
        if (disposed) return
        const t = Math.floor((now - startedAt) / TICK_MS)
        const shown: Figure[] = []

        // Tempoross: surfacing, waiting, casting, waiting, sinking.
        if (t < tl.goneAt) {
            if (t < tl.risenAt) pose(boss, rise, RISE_FROM + t * RISE_RATE, false)
            else if (t >= tl.castAt && t < tl.castAt + cast.animation.ticks) pose(boss, cast, t - tl.castAt, false)
            else if (t < tl.sinkAt) pose(boss, ready, t, true)
            else pose(boss, sink, (t - tl.sinkAt) * SINK_RATE, false)
            boss.setOpacity(Math.min(1, t / FADE_IN, (tl.goneAt - t) / FADE_OUT))
            ground.place(boss, plan.boss.x, plan.boss.y)
            shown.push(boss)
        }
        const text = lineAt(t, tl)
        speech.value = text
            ? { x: onScreen(plan.boss.x, text, width), y: plan.boss.y - ground.rise(bossTop) - 6, text }
            : null

        // The cloud over the cell: gathering, crackling, striking, blowing over.
        if (t >= tl.growAt && t < tl.cloudGoneAt) {
            if (t < tl.chargeAt) pose(cloud, grow, (t - tl.growAt) * CLOUD_RATE, false)
            else if (t < tl.attackAt) pose(cloud, charge, t - tl.chargeAt, true)
            else if (t < tl.shrinkAt) pose(cloud, attack, t - tl.attackAt, false)
            else pose(cloud, shrink, (t - tl.shrinkAt) * CLOUD_RATE, false)
            ground.place(cloud, plan.cell.x, plan.cell.y, CLOUD_LIFT * plan.cloudScale)
            shown.push(cloud)
        }
        // Its lightning onto the cell.
        if (t >= tl.attackAt && t < tl.boltGoneAt) {
            pose(lightning, bolt, t - tl.attackAt, false)
            ground.place(lightning, plan.cell.x, plan.cell.y)
            shown.push(lightning)
        }

        soundsAt(t, tl)
        if (t >= tl.strikeAt && !struck) {
            struck = true
            maybeShowBurst()
        }
        if (t >= tl.goneAt && t >= tl.cloudGoneAt && !stormGone) {
            stormGone = true
            speech.value = null
            maybeDone()
        }

        render(canvas, shown, view)
        if (stormGone) {
            staged.value = false
            return
        }
        frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
}

interface Timeline {
    risenAt: number
    castAt: number
    growAt: number
    chargeAt: number
    attackAt: number
    strikeAt: number
    shrinkAt: number
    boltGoneAt: number
    cloudGoneAt: number
    sinkAt: number
    goneAt: number
}

function timelineOf(ticks: Record<'rise' | 'cast' | 'grow' | 'attack' | 'bolt' | 'shrink' | 'sink', number>): Timeline {
    const risenAt = Math.ceil((ticks.rise - RISE_FROM) / RISE_RATE)
    const castAt = risenAt + WAIT_BEFORE_CAST
    const growAt = castAt + CLOUD_INTO_CAST
    const chargeAt = growAt + Math.ceil(ticks.grow / CLOUD_RATE)
    const attackAt = chargeAt + CHARGE
    const strikeAt = attackAt + STRIKE_INTO_BOLT
    const shrinkAt = attackAt + ticks.attack
    const sinkAt = strikeAt + SINK_AFTER_STRIKE
    return {
        risenAt,
        castAt,
        growAt,
        chargeAt,
        attackAt,
        strikeAt,
        shrinkAt,
        boltGoneAt: attackAt + ticks.bolt,
        cloudGoneAt: shrinkAt + Math.ceil(ticks.shrink / CLOUD_RATE),
        sinkAt,
        goneAt: sinkAt + Math.ceil(ticks.sink / SINK_RATE),
    }
}

/** Where to centre a line over x so it isn't cut off at the screen's edge, at about 8px a letter. */
function onScreen(x: number, text: string, width: number): number {
    const half = text.length * 4 + 6
    return Math.min(width - half, Math.max(half, x))
}

/** What Tempoross bellows `t` ticks in, if anything: as it casts, and as it sinks. */
function lineAt(t: number, tl: Timeline): string | null {
    if (t >= tl.castAt && t < tl.castAt + CAST_SPEECH) return castLine(props.seed)
    const sinking = tl.sinkAt - SINK_SPEECH_BEFORE
    if (t >= sinking && t < sinking + SINK_SPEECH) return sinkLine(props.seed)
    return null
}

/** The game's sounds, each once as `t` passes its moment. */
function soundsAt(t: number, tl: Timeline) {
    if (t >= 0) once('surface', () => playSound('/sounds/tempoross-surface.m4a'))
    // The crack is right at the start of the game's lightning sound; the thunder rolls after it.
    if (t >= tl.strikeAt - CRACK_LEAD) once('strike', () => playSound('/sounds/tempoross-lightning.m4a'))
    if (t >= tl.strikeAt + THUNDER_AFTER) once('thunder', () => playSound('/sounds/thunder.m4a'))
    if (t >= tl.sinkAt) once('sink', () => playSound('/sounds/tempoross-descend.m4a'))
}

// Reveal once the lightning is on the cell AND the real result is known, whichever is later.
// AttackImpact owns the hit/miss/sunk reveal; Tempoross sinks regardless.
watch(() => props.result, maybeShowBurst)

function maybeShowBurst() {
    if (!struck || !props.result || burst.value) return
    burst.value = props.result
    emit('burst')
}

function onImpactDone() {
    impactDone = true
    maybeDone()
}

// The reveal finishes before Tempoross has sunk; wait for both.
function maybeDone() {
    if (impactDone && stormGone) emit('done')
}

onUnmounted(() => {
    disposed = true
    cancelAnimationFrame(frame)
    for (const figure of figures) figure.dispose()
})
</script>
