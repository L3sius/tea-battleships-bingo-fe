<template>
    <canvas v-if="staged" ref="canvasEl" class="solo-h-attack" aria-hidden="true" />
    <div v-if="speech" class="overhead-text" :style="{ left: `${speech.x}px`, top: `${speech.y}px` }">
        {{ speech.text }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/overheadText.css'
import '@/assets/soloHAttack.css'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimation, loadFramemap, loadIndex, loadModel, type Animation, type Framemap } from '@/characters/files'
import { frameAt, TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import { seededRoll } from '@/utils/seeded'
import { planSoloH, soloHLine, type SoloHPlan } from '@/utils/soloH'
import { playFootstep, playSound } from '@/utils/sound'
import AttackImpact from './AttackImpact.vue'

const props = defineProps<{
    targetEl: HTMLElement
    /** null while the real shot is still in flight over the network */
    result: ShotResult | null
    attackerColor: string
    /** Only known once the fire response has come back; null until then. */
    defenderName: string | null
    /** The shot's animation seed, so every viewer sees the same line. */
    seed: number
}>()

/** clear: the ice has melted off the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// The clan leader runs on with his ancient staff, casts Ice Barrage at the cell, and while the
// ice block holds it he has a sip of tea and passes comment, then wanders off. He and the ice
// are the game's own models and animations (src/characters/, exported by
// scripts/export-characters.mjs), drawn into one full-viewport canvas.

const PREFERS_REDUCED_MOTION =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

// The timeline, in client ticks (20 ms).
/** He plants his feet before casting. */
const SETTLE = 12
/** Into the cast, when his hands come forward and the barrage leaves them. */
const LAUNCH_INTO_CAST = 30
const FLIGHT = 28
/** The ice holds the cell this long before the hit or miss shows through it. */
const ICE_HOLD = 45
/** Then it melts away over this long. */
const ICE_FADE = 30
/** A breath between the cast and the tea. */
const BEFORE_SIP = 18
/** Into the sip, when the tea goes down. */
const SLURP_INTO_SIP = 22
/** How long overhead text stays up in the game. */
const SPEECH = 150
/** Into his line, when he turns to go. */
const LEAVE_INTO_SPEECH = 60
const FADE_IN = 15
/** He's faded out by the end of his walk off. */
const FADE_OUT = 40
/** Steps fall twice per walk or run cycle. */
const STEPS_PER_CYCLE = 2
/** Lifted off the ground, the barrage flies from about his hands to the middle of the ice. */
const HAND_HEIGHT = 0.8
const ICE_HEIGHT = 0.45
/** Turned a little towards the viewer from side-on, more so while he drinks and talks. */
const SIDE_ON = Math.PI / 2 - 0.35
const FACING_VIEWER = 0.6

const canvasEl = ref<HTMLCanvasElement | null>(null)
const staged = ref(false)
const speech = ref<{ x: number; y: number; text: string } | null>(null)
const targetPos = ref<{ x: number; y: number } | null>(null)
const burst = ref<ShotResult | null>(null)

interface Clip {
    animation: Animation
    skeleton: Framemap
}

let frame = 0
let startedAt = 0
/** The ice has held the cell long enough for the result to show. */
let landed = false
let impactDone = false
let soloGone = false
let disposed = false
const figures: Figure[] = []
const played = new Set<string>()

/** Plays a sound once per attack, however many frames pass its moment. */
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
        // No WebGL, or the models failed to load: the shot still lands, just without him.
        skip()
    }
})

function skip() {
    landed = true
    soloGone = true
    staged.value = false
    once('clear', () => emit('clear'))
    maybeShowBurst()
}

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    const solo = index.characters['solo-h']
    const anims = index.animations
    const travel = index.effects['ice-barrage-travel']
    const impact = index.effects['ice-barrage-impact']
    const sipModel = solo?.variants?.['tea-sip']
    if (!solo || !sipModel || !travel?.animation || !impact?.animation) throw new Error('export lacks Solo H')
    const need = (key: string) => {
        const entry = anims[key]
        if (!entry) throw new Error(`export lacks ${key}`)
        return entry
    }
    const entries = [need('staff-idle'), need('staff-walk'), need('staff-run'), need('barrage-cast'), need('tea-sip')]

    const [soloModel, sipping, travelModel, impactModel, ...loaded] = await Promise.all([
        loadModel(solo.model),
        loadModel(sipModel),
        loadModel(travel.model),
        loadModel(impact.model),
        loadAnimation(travel.animation.id),
        loadAnimation(impact.animation.id),
        ...entries.map((e) => loadAnimation(e.id)),
    ])
    const [travelAnim, impactAnim, idleAnim, walkAnim, runAnim, castAnim, sipAnim] = loaded as Animation[]
    const [player, effects] = await Promise.all([
        loadFramemap(entries[0]!.framemap),
        loadFramemap(travelAnim!.framemap),
    ])
    if (disposed) return

    const make = (model: typeof soloModel, effect?: { scale: [number, number] }) => {
        const figure = new Figure(model, effect ? { scale: effect.scale, effect: true } : {})
        figures.push(figure)
        return figure
    }
    const caster = make(soloModel)
    const drinker = make(sipping)
    const shards = make(travelModel, travel)
    const ice = make(impactModel, impact)

    const width = window.innerWidth
    const height = window.innerHeight
    const iceWidth = 176
    const plan = planSoloH(
        { x: targetPos.value!.x, y: targetPos.value!.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        caster.height,
        iceWidth,
    )
    const ground = new ScreenGround(width, height, plan.scale)
    for (const effect of [shards, ice]) effect.root.scale.setScalar(plan.iceScale)

    staged.value = true
    await nextTick()
    const canvas = canvasEl.value
    if (!canvas || disposed) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)

    const clips = {
        idle: { animation: idleAnim!, skeleton: player },
        walk: { animation: walkAnim!, skeleton: player },
        run: { animation: runAnim!, skeleton: player },
        cast: { animation: castAnim!, skeleton: player },
        sip: { animation: sipAnim!, skeleton: player },
        travel: { animation: travelAnim!, skeleton: effects },
        impact: { animation: impactAnim!, skeleton: effects },
    } satisfies Record<string, Clip>

    const timeline = timelineOf(plan, castAnim!.ticks, sipAnim!.ticks)
    const view = ground.view()
    let line: string | null = null
    startedAt = performance.now()

    const tick = (now: number) => {
        if (disposed) return
        const t = Math.floor((now - startedAt) / TICK_MS)
        const shown: Figure[] = []
        const solo = soloAt(t, timeline, plan, clips, caster, drinker)
        if (solo) {
            ground.place(solo.figure, solo.x, plan.feetY)
            solo.figure.root.rotation.y = solo.heading
            solo.figure.setOpacity(solo.opacity)
            shown.push(solo.figure)
            if (t >= timeline.speechAt && t < timeline.speechAt + SPEECH) {
                // Picked when he speaks, so it fits the result if that's known by then, and from
                // the shot's seed, so every viewer sees the same line.
                line ??= soloHLine(props.result, seededRoll(props.seed, 'solo-h-line'))
                speech.value = { x: solo.x, y: plan.feetY - ground.rise(caster.height) - 6, text: line }
            } else {
                speech.value = null
            }
        } else {
            speech.value = null
            if (!soloGone) {
                soloGone = true
                maybeDone()
            }
        }

        // The barrage in flight, from his hands to the cell.
        const flown = (t - timeline.launchAt) / FLIGHT
        if (flown >= 0 && flown < 1) {
            shards.show(clips.travel.animation.frames[frameAt(clips.travel.animation, t, true)] ?? null, effects)
            const handX = plan.standX + plan.dir * caster.height * 0.25 * plan.scale
            const x = handX + (targetPos.value!.x - handX) * flown
            const lift = caster.height * (HAND_HEIGHT + (ICE_HEIGHT - HAND_HEIGHT) * flown)
            const centre = shards.centre()
            ground.place(shards, x, plan.feetY + (targetPos.value!.y - plan.feetY) * flown, lift - centre.y * plan.iceScale)
            shown.push(shards)
        }

        // The ice block on the cell.
        const iced = t - timeline.landAt
        const iceGone = Math.min(clips.impact.animation.ticks, ICE_HOLD + ICE_FADE)
        if (iced >= 0 && iced < iceGone) {
            once('impact', () => playSound('/sounds/ice-barrage-impact.m4a'))
            ice.show(clips.impact.animation.frames[frameAt(clips.impact.animation, iced, false)] ?? null, effects)
            ice.setOpacity(iced < ICE_HOLD ? 1 : 1 - (iced - ICE_HOLD) / ICE_FADE)
            ground.place(ice, targetPos.value!.x, targetPos.value!.y + rect.height * 0.3)
            shown.push(ice)
        }
        // The hit or miss shows once the ice has held the cell a moment.
        if (iced >= ICE_HOLD && !landed) {
            landed = true
            maybeShowBurst()
        }
        if (iced >= iceGone) once('clear', () => emit('clear'))

        render(canvas, shown, view)
        if (soloGone && iced >= ICE_HOLD + ICE_FADE) {
            staged.value = false
            return
        }
        frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
}

interface Timeline {
    runInEnd: number
    castAt: number
    launchAt: number
    landAt: number
    sipAt: number
    sipEnd: number
    speechAt: number
    leaveAt: number
    leaveEnd: number
}

function timelineOf(plan: SoloHPlan, castTicks: number, sipTicks: number): Timeline {
    const runInEnd = plan.runIn.ticks
    const castAt = runInEnd + SETTLE
    const launchAt = castAt + LAUNCH_INTO_CAST
    const sipAt = castAt + castTicks + BEFORE_SIP
    const speechAt = sipAt + sipTicks
    const leaveAt = speechAt + LEAVE_INTO_SPEECH
    return {
        runInEnd,
        castAt,
        launchAt,
        landAt: launchAt + FLIGHT,
        sipAt,
        sipEnd: speechAt,
        speechAt,
        leaveAt,
        leaveEnd: leaveAt + plan.walkOut.ticks,
    }
}

/** Where Solo H is and what he's doing `t` ticks in; null once he's gone. */
function soloAt(
    t: number,
    tl: Timeline,
    plan: SoloHPlan,
    clips: Record<'idle' | 'walk' | 'run' | 'cast' | 'sip', Clip>,
    caster: Figure,
    drinker: Figure,
): { figure: Figure; x: number; heading: number; opacity: number } | null {
    const pose = (figure: Figure, clip: Clip, ticks: number, loop: boolean) =>
        figure.show(clip.animation.frames[frameAt(clip.animation, ticks, loop)] ?? null, clip.skeleton)
    const step = (clip: Clip, ticks: number, key: string) => {
        const perStep = clip.animation.ticks / STEPS_PER_CYCLE
        once(`${key}-${Math.floor(ticks / perStep)}`, playFootstep)
    }

    if (t < tl.runInEnd) {
        pose(caster, clips.run, t, true)
        step(clips.run, t, 'in')
        const x = plan.runIn.fromX + (plan.standX - plan.runIn.fromX) * (t / plan.runIn.ticks)
        const opacity = plan.runIn.onScreen ? Math.min(1, t / FADE_IN) : 1
        return { figure: caster, x, heading: plan.dir * SIDE_ON, opacity }
    }
    if (t < tl.leaveAt) {
        let figure = caster
        let heading = plan.dir * SIDE_ON
        if (t >= tl.castAt && t < tl.castAt + clips.cast.animation.ticks) {
            once('cast', () => playSound('/sounds/ice-barrage-cast.m4a'))
            pose(caster, clips.cast, t - tl.castAt, false)
        } else if (t >= tl.sipAt && t < tl.sipEnd) {
            if (t - tl.sipAt >= SLURP_INTO_SIP) once('sip', () => playSound('/sounds/tea-sip.m4a'))
            figure = drinker
            heading = plan.dir * FACING_VIEWER
            pose(drinker, clips.sip, t - tl.sipAt, false)
        } else {
            if (t >= tl.sipEnd) heading = plan.dir * FACING_VIEWER
            pose(caster, clips.idle, t, true)
        }
        return { figure, x: plan.standX, heading, opacity: 1 }
    }
    if (t < tl.leaveEnd) {
        const into = t - tl.leaveAt
        pose(caster, clips.walk, into, true)
        step(clips.walk, into, 'out')
        const x = plan.standX + (plan.walkOut.toX - plan.standX) * (into / plan.walkOut.ticks)
        const opacity = Math.min(1, (plan.walkOut.ticks - into) / FADE_OUT)
        return { figure: caster, x, heading: -plan.dir * SIDE_ON, opacity }
    }
    return null
}

// Reveal once the ice is on the cell AND the real result is known, whichever is later.
// AttackImpact owns the hit/miss/sunk reveal; Solo H carries on with his tea regardless.
watch(() => props.result, maybeShowBurst)

function maybeShowBurst() {
    if (!landed || !props.result || burst.value) return
    burst.value = props.result
    emit('burst')
}

function onImpactDone() {
    impactDone = true
    maybeDone()
}

// The reveal finishes before he's had his tea and left, so wait for both.
function maybeDone() {
    if (impactDone && soloGone) emit('done')
}

onUnmounted(() => {
    disposed = true
    cancelAnimationFrame(frame)
    for (const figure of figures) figure.dispose()
})
</script>
