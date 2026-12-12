<template>
    <canvas v-if="staged" ref="canvasEl" class="attack-canvas" aria-hidden="true" />
    <div v-if="nameTag" class="overhead-text overhead-name"
        :style="{ left: `${nameTag.x}px`, top: `${nameTag.y}px`, opacity: nameTag.opacity }">
        {{ nameTag.text }}
    </div>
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
import { eggLine, GODS, planEggs, THROWS, type EggPlan, type God } from '@/utils/eggs'
import { NAME_GAP, overheadX } from '@/utils/overhead'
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

// Chrisog, in his slayer helm and bunny feet, hops in from the side of the screen, stops a few cells off
// and lobs Easter eggs at the cell one after another, a Saradomin, Guthix or Zamorak handegg each
// (the first to land is the reveal), then hops back off. He, his eggs, his throws and the sounds are
// the game's own (src/characters/, exported by scripts/export-characters.mjs, and
// scripts/sounds.json), drawn into one full-viewport canvas like the others.

// The timeline, in client ticks (20 ms).
/** Each hop is the jump played this much faster than the game does. */
const HOP_PACE = 1.4
/** The part of each jump he's off the ground for, as fractions of it: he only moves along then. */
const AIRBORNE_FROM = 0.15
const AIRBORNE_TO = 0.9
/**
 * How high each hop takes him, in his heights. The game's jump for joy hardly leaves the ground
 * (it's a jump on the spot), so he's lifted along an arc on top of it to make it a hop.
 */
const HOP_HEIGHT = 0.25
/** He finds his feet before the first throw. */
const SETTLE = 10
/** One throw after another; each throw is the game's played to fit. */
const THROW_EVERY = 36
/** Into a throw, when the egg leaves his hand. */
const RELEASE = 15
/** How long an egg is in the air. */
const FLIGHT = 26
/** After the last egg lands, before he hops off. */
const LINGER = 20
const FADE = 12
const SPEECH = 90
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35
/** Where an egg leaves his hand, as a share of his height, and how high it arcs over that, in his heights. */
const HAND_HEIGHT = 0.8
const ARC = 0.7
/** An egg's size against the cell's. */
const EGG_SIZE = 0.3
const SPIN = 0.35

const speech = ref<{ x: number; y: number; text: string } | null>(null)
/** Who this is, as their name reads in game. */
const NAME = 'Chrisog'
/** The name over their head, as the game draws a player's; what they say goes above it. */
const nameTag = ref<{ x: number; y: number; text: string; opacity: number } | null>(null)

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // Chrisog hopped off, and every egg landed.
        parts: ['chrisog', 'eggs'],
        stage,
        onSkip: () => {
            speech.value = null
            nameTag.value = null
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index] = await Promise.all([import('@/characters/stage'), loadIndex()])
    const chrisog = need(index.characters['chrisog'], 'Chrisog')
    const [hopper, throwers, eggEffects, clips] = await Promise.all([
        loadModel(chrisog.model),
        Promise.all(GODS.map((god) => loadModel(need(chrisog.variants?.[`egg-throw-${god}`], `Chrisog's ${god} egg`)))),
        Promise.all(GODS.map((god) => loadEffect(index, `egg-${god}`))),
        loadAnimationClips(index, {
            idle: 'idle',
            hop: 'jump-for-joy',
            saradomin: 'egg-throw-saradomin',
            guthix: 'egg-throw-guthix',
            zamorak: 'egg-throw-zamorak',
        }),
    ])
    if (!alive()) return
    const him = track(new Figure(hopper))
    const throwing = Object.fromEntries(GODS.map((god, i) => [god, track(new Figure(throwers[i]!))])) as Record<God, Figure>
    const effectOf = Object.fromEntries(GODS.map((god, i) => [god, eggEffects[i]!])) as Record<God, (typeof eggEffects)[number]>

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const size = Math.min(rect.width, rect.height)
    const plan = planEggs({ x: target.x, y: target.y, size }, { width, height }, him.height, props.seed)
    const ground = new ScreenGround(width, height, plan.scale)
    const eggs = plan.eggs.map((egg) => {
        const effect = effectOf[egg.god]
        const figure = track(new Figure(effect.model, { scale: effect.scale }))
        pose(figure, effect, 0, true)
        figure.root.scale.setScalar(Math.max(1, (size * EGG_SIZE) / (figure.height * plan.scale)))
        return { ...egg, figure, effect }
    })

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const tl = timelineOf(plan, Math.ceil(clips.hop.animation.ticks / HOP_PACE))
    const view = ground.view()
    const line = eggLine(props.seed)
    const c = plan.chrisog
    const side = plan.dir * SIDE_ON
    const handX = c.x + plan.dir * him.height * plan.scale * 0.15
    const handLift = him.height * HAND_HEIGHT

    animate((t) => {
        const shown: Figure[] = []

        const bunny = chrisogAt(t, tl, plan, clips, him, throwing)
        if (bunny) {
            bunny.figure.root.rotation.y = bunny.heading
            bunny.figure.setOpacity(bunny.opacity)
            ground.place(bunny.figure, bunny.x, c.feetY, bunny.lift)
            shown.push(bunny.figure)
            const top = c.feetY - ground.rise(him.height + bunny.lift) - 6
            const talking = t >= tl.arriveAt && t < tl.arriveAt + SPEECH
            nameTag.value = { x: overheadX(bunny.x, NAME, width), y: top, text: NAME, opacity: bunny.opacity }
            speech.value = talking ? { x: overheadX(bunny.x, line, width), y: top - NAME_GAP, text: line } : null
        } else {
            speech.value = null
            nameTag.value = null
            finish('chrisog')
        }

        // The eggs, each in an arc from his hand to the cell.
        eggs.forEach((egg, i) => {
            const flown = (t - tl.releaseAt[i]!) / FLIGHT
            if (flown < 0) return
            if (flown >= 1) {
                once(`splat-${i}`, () => playSound('/sounds/egg-splat.m4a'))
                if (i === 0) once('strike', strike)
                return
            }
            once(`throw-${i}`, () => playSound('/sounds/throw.m4a'))
            pose(egg.figure, egg.effect, t, true)
            egg.figure.root.rotation.z = -plan.dir * (t - tl.releaseAt[i]!) * SPIN
            const x = handX + (egg.x - handX) * flown
            const y = c.feetY + (egg.y - c.feetY) * flown
            const lift = handLift * (1 - flown) + him.height * ARC * 4 * flown * (1 - flown)
            const centre = egg.figure.centre()
            ground.place(egg.figure, x, y, lift - centre.y * egg.figure.root.scale.y)
            shown.push(egg.figure)
        })
        if (t >= tl.releaseAt[THROWS - 1]! + FLIGHT) finish('eggs')

        render(canvas, shown, view)
        return isFinished('chrisog') && isFinished('eggs')
    })

    /**
     * Where Chrisog is and what he's doing `t` ticks in: hopping up, throwing his eggs, hopping
     * back. Null once he's gone.
     */
    function chrisogAt(
        t: number,
        tl: Timeline,
        plan: EggPlan,
        clips: Record<'idle' | 'hop' | God, Clip>,
        him: Figure,
        throwing: Record<God, Figure>,
    ): { figure: Figure; x: number; lift: number; heading: number; opacity: number } | null {
        const hopping = (fromX: number, toX: number, into: number) => {
            const hop = Math.floor(into / tl.hopTicks)
            const inHop = (into % tl.hopTicks) / tl.hopTicks
            pose(him, clips.hop, (into % tl.hopTicks) * HOP_PACE, false)
            if (inHop >= AIRBORNE_TO) once(`land-${fromX}-${hop}`, () => playSound('/sounds/rabbit-jump.m4a'))
            const air = Math.min(1, Math.max(0, (inHop - AIRBORNE_FROM) / (AIRBORNE_TO - AIRBORNE_FROM)))
            const along = (hop + air * air * (3 - 2 * air)) / c.hops
            return { x: fromX + (toX - fromX) * along, lift: him.height * HOP_HEIGHT * Math.sin(Math.PI * air) }
        }
        if (t < tl.arriveAt) {
            const at = hopping(c.fromX, c.x, t)
            return { figure: him, ...at, heading: side, opacity: c.onScreen ? Math.min(1, t / FADE) : 1 }
        }
        if (t < tl.leaveAt) {
            const i = Math.floor((t - tl.throwAt) / THROW_EVERY)
            const egg = plan.eggs[i]
            if (t >= tl.throwAt && egg) {
                const clip = clips[egg.god]
                const into = (t - tl.throwAt) % THROW_EVERY
                pose(throwing[egg.god], clip, (into * clip.animation.ticks) / THROW_EVERY, false)
                return { figure: throwing[egg.god], x: c.x, lift: 0, heading: side, opacity: 1 }
            }
            pose(him, clips.idle, t, true)
            return { figure: him, x: c.x, lift: 0, heading: side, opacity: 1 }
        }
        if (t < tl.goneAt) {
            const into = t - tl.leaveAt
            const at = hopping(c.x, c.fromX, into)
            const opacity = c.onScreen ? Math.min(1, (tl.goneAt - t) / FADE) : 1
            return { figure: him, ...at, heading: -side, opacity }
        }
        return null
    }
}

interface Timeline {
    hopTicks: number
    arriveAt: number
    throwAt: number
    releaseAt: number[]
    leaveAt: number
    goneAt: number
}

function timelineOf(plan: EggPlan, hopTicks: number): Timeline {
    const arriveAt = plan.chrisog.hops * hopTicks
    const throwAt = arriveAt + SETTLE
    const releaseAt = plan.eggs.map((_, i) => throwAt + i * THROW_EVERY + RELEASE)
    // He watches the last egg land before hopping off.
    const leaveAt = Math.max(throwAt + plan.eggs.length * THROW_EVERY, releaseAt[releaseAt.length - 1]! + FLIGHT + LINGER)
    return { hopTicks, arriveAt, throwAt, releaseAt, leaveAt, goneAt: leaveAt + plan.chrisog.hops * hopTicks }
}
</script>
