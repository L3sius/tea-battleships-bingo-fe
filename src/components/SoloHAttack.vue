<template>
    <canvas v-if="staged" ref="canvasEl" class="attack-canvas" aria-hidden="true" />
    <div v-if="speech" class="overhead-text" :style="{ left: `${speech.x}px`, top: `${speech.y}px` }">
        {{ speech.text }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/attackCanvas.css'
import '@/assets/overheadText.css'
import { ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, loadEffect, need, pose, type Clip } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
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

const speech = ref<{ x: number; y: number; text: string } | null>(null)

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // The ice melting off the tile doesn't hold the attack up: it says so with `clear`.
        parts: ['solo'],
        stage,
        onSkip: () => {
            speech.value = null
            once('clear', () => emit('clear'))
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    const solo = need(index.characters['solo-h'], 'Solo H')
    const [soloModel, sipping, travel, impact, clips] = await Promise.all([
        loadModel(solo.model),
        loadModel(need(solo.variants?.['tea-sip'], 'Solo H with his tea')),
        loadEffect(index, 'ice-barrage-travel'),
        loadEffect(index, 'ice-barrage-impact'),
        loadAnimationClips(index, {
            idle: 'staff-idle',
            walk: 'staff-walk',
            run: 'staff-run',
            cast: 'barrage-cast',
            sip: 'tea-sip',
        }),
    ])
    if (!alive()) return

    const caster = track(new Figure(soloModel))
    const drinker = track(new Figure(sipping))
    const shards = track(new Figure(travel.model, { scale: travel.scale, effect: true }))
    const ice = track(new Figure(impact.model, { scale: impact.scale, effect: true }))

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

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const timeline = timelineOf(plan, clips.cast.animation.ticks, clips.sip.animation.ticks)
    const view = ground.view()
    let line: string | null = null

    animate((t) => {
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
            finish('solo')
        }

        // The barrage in flight, from his hands to the cell.
        const flown = (t - timeline.launchAt) / FLIGHT
        if (flown >= 0 && flown < 1) {
            pose(shards, travel, t, true)
            const handX = plan.standX + plan.dir * caster.height * 0.25 * plan.scale
            const x = handX + (targetPos.value!.x - handX) * flown
            const lift = caster.height * (HAND_HEIGHT + (ICE_HEIGHT - HAND_HEIGHT) * flown)
            const centre = shards.centre()
            ground.place(shards, x, plan.feetY + (targetPos.value!.y - plan.feetY) * flown, lift - centre.y * plan.iceScale)
            shown.push(shards)
        }

        // The ice block on the cell.
        const iced = t - timeline.landAt
        const iceGone = Math.min(impact.animation.ticks, ICE_HOLD + ICE_FADE)
        if (iced >= 0 && iced < iceGone) {
            once('impact', () => playSound('/sounds/ice-barrage-impact.m4a'))
            pose(ice, impact, iced, false)
            ice.setOpacity(iced < ICE_HOLD ? 1 : 1 - (iced - ICE_HOLD) / ICE_FADE)
            ground.place(ice, targetPos.value!.x, targetPos.value!.y + rect.height * 0.3)
            shown.push(ice)
        }
        // The hit or miss shows once the ice has held the cell a moment.
        if (iced >= ICE_HOLD) once('strike', strike)
        if (iced >= iceGone) once('clear', () => emit('clear'))

        render(canvas, shown, view)
        return isFinished('solo') && iced >= ICE_HOLD + ICE_FADE
    })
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
</script>
