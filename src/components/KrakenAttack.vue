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
import { onUnmounted, ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, loadEffect, loadNpc, need, pose, type Clip, type Posed } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import {
    EXPLOSIVE_TICKS,
    explosiveAt,
    fleeLine,
    planKraken,
    throwLine,
    WAVE_TICKS,
    waveAt,
    type Flight,
    type KrakenPlan,
} from '@/utils/kraken'
import { overheadX } from '@/utils/overhead'
import { playMusic, playSound } from '@/utils/sound'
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

// A diver in a fishbowl helmet, diving apparatus and flippers swims up beside the cell, lobs a
// fishing explosive into the whirlpool next to it (the way a Slayer task wakes the Kraken) and
// swims for their life. The Kraken rises out of the blast and fires a water wave onto the cell,
// which is the reveal, then sinks back into its whirlpool. The diver, the Kraken, the whirlpool, the
// explosive and the spells are the game's own models and animations (src/characters/, exported by
// scripts/export-characters.mjs), drawn into one full-viewport canvas like Solo H; the sounds are
// the game's own too (scripts/sounds.json).

// The timeline, in client ticks (20 ms).
/** The diver treads water a moment before throwing. */
const TREAD = 12
/** Into the throw, when the explosive leaves their hand, and when they turn to flee. */
const RELEASE = 20
const FLEE_INTO_THROW = 34
/** After the blast, when the Kraken starts to rise (it shows a little later in its own animation). */
const ARISE_AFTER_BLAST = 10
/** The whirlpool gives way to the Kraken this far into its rising. */
const WHIRL_HIDES = 15
/** Into its rising, when it's up enough to strike: the rest of the animation is it settling. */
const STRIKE_INTO_ARISE = 70
/** Into its attack, when the water wave leaves it. */
const LAUNCH_INTO_ATTACK = 30
/** After the wave lands, how long it waits before it sinks. */
const DIVE_AFTER_IMPACT = 90
/** Its sinking: the first part of its death animation, before it holds hidden for good. */
const DIVE_TICKS = 100
/** Into its sinking, when the whirlpool swirls back over it. */
const WHIRL_RETURNS = 40
const WHIRL_FADE = 20
/** The throw line stays up until just after they turn to flee; then they shout the other. */
const FLEE_SPEECH_AFTER = 4
const FLEE_SPEECH = 60
const FADE_IN = 15
const FADE_OUT = 30
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35
/** The Kraken turns further, so its face shows as it strikes. */
const KRAKEN_TURN = Math.PI / 3
/**
 * How far under the water the diver's feet are in each pose, in game units: everything below the
 * waterline is hidden, so they swim in it rather than on it. The game's throw is a standing throw,
 * so only their top half shows above the water; the fast swim is an underwater stroke, half under.
 */
const DEPTH = { swim: 10, tread: 20, throwing: 100, fleeing: 80 } as const
/** How high over the water their lines go. */
const SPEECH_HEIGHT = 120
/** The explosive is tiny at the game's size; the blast is drawn bigger than the game's too. */
const EXPLOSIVE_SCALE = 2
const BLAST_SCALE = 1.5
/** The blast goes off on top of the whirlpool, not under it. */
const BLAST_LIFT = 20
/**
 * Its music, Troubled Waters (from the OSRS Wiki's recording), quietly under it from the blast that
 * wakes it until it's gone: a cut whose swell lands about when its wave does (scripts/sounds.json
 * says how it was made).
 */
const MUSIC = '/sounds/kraken-music.m4a'
const MUSIC_LEVEL = 0.7

let releaseMusic: (() => void) | null = null
onUnmounted(() => releaseMusic?.())

const speech = ref<{ x: number; y: number; text: string } | null>(null)

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        parts: ['diver', 'kraken'],
        stage,
        onSkip: () => (speech.value = null),
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index] = await Promise.all([import('@/characters/stage'), loadIndex()])
    const fx = (key: string) => loadEffect(index, key)
    const [diverModel, clips, krakenNpc, whirlpoolNpc, explosiveFx, blastFx, splashFx, waveFx, impactFx] = await Promise.all([
        loadModel(need(index.characters['diver']?.model, 'the diver')),
        loadAnimationClips(index, {
            swim: 'swim',
            tread: 'swim-ready',
            throwing: 'throw',
            fleeing: 'swim-fast',
            arise: 'kraken-arise',
            attack: 'kraken-attack',
            idle: 'kraken-idle',
            dive: 'kraken-death',
            swirl: 'whirlpool',
        }),
        loadNpc(index, 'kraken'),
        loadNpc(index, 'kraken-whirlpool'),
        fx('explosive-travel'),
        fx('explosion'),
        fx('water-splash'),
        fx('water-wave-travel'),
        fx('water-wave-impact'),
    ])
    if (!alive()) return
    const { swim, tread, throwing, fleeing, arise, attack, idle, dive, swirl } = clips
    const diver = track(new Figure(diverModel, { aboveGround: true }))
    const kraken = track(new Figure(krakenNpc.model, { scale: krakenNpc.scale }))
    const whirlpool = track(new Figure(whirlpoolNpc.model, { scale: whirlpoolNpc.scale }))
    const effect = (e: typeof explosiveFx, aboveGround = false): Posed => ({
        ...e,
        figure: track(new Figure(e.model, { scale: e.scale, effect: true, aboveGround })),
    })
    const explosive = effect(explosiveFx)
    // The blast and its spray burst up out of the water, not down through it.
    const blast = effect(blastFx, true)
    const splash = effect(splashFx, true)
    const wave = effect(waveFx)
    const impact = effect(impactFx)

    const width = window.innerWidth
    const height = window.innerHeight
    const plan = planKraken(
        { x: targetPos.value!.x, y: targetPos.value!.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        diver.height,
    )
    const ground = new ScreenGround(width, height, plan.scale)
    for (const big of [kraken, whirlpool]) big.root.scale.setScalar(plan.krakenScale)
    explosive.figure.root.scale.setScalar(EXPLOSIVE_SCALE)
    for (const e of [blast, splash]) e.figure.root.scale.setScalar(BLAST_SCALE)
    // Facing the cell, and towards the viewer so its face shows.
    kraken.root.rotation.y = -plan.dir * KRAKEN_TURN

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const timeline = timelineOf(plan, throwing.animation.ticks)
    const view = ground.view()
    /** Plays effect `e` `into` ticks in at `at`, if it's playing. */
    const play = (e: Posed, into: number, at: Flight, shown: Figure[], loop = false) => {
        if (into < 0 || (!loop && into >= e.animation.ticks)) return
        pose(e.figure, e, into, loop)
        ground.place(e.figure, at.x, at.y, at.lift)
        shown.push(e.figure)
    }

    animate((t) => {
        const tl = timeline
        const shown: Figure[] = []

        // The diver.
        const man = diverAt(t, tl, plan, { swim, tread, throwing, fleeing }, diver)
        if (man) {
            ground.place(diver, man.x, plan.diver.feetY, -man.depth)
            diver.root.rotation.y = man.heading
            diver.setOpacity(man.opacity)
            shown.push(diver)
            const text = lineAt(t, tl)
            speech.value = text
                ? { x: overheadX(man.x, text, width), y: plan.diver.feetY - ground.rise(SPEECH_HEIGHT) - 6, text }
                : null
        } else if (!isFinished('diver')) {
            speech.value = null
            finish('diver')
        }

        // The whirlpool: swirling from the start until the Kraken breaks it, and back as it sinks.
        const whirled = whirlpoolOpacity(t, tl)
        if (whirled > 0) {
            pose(whirlpool, swirl, t, true)
            whirlpool.setOpacity(whirled)
            ground.place(whirlpool, plan.whirl.x, plan.whirl.y)
            shown.push(whirlpool)
        }

        // The explosive's lob into the whirlpool, and its blast.
        const lobbed = (t - tl.releaseAt) / EXPLOSIVE_TICKS
        if (lobbed >= 0 && lobbed < 1) play(explosive, t - tl.releaseAt, explosiveAt(plan, lobbed), shown, true)
        const atWhirl = { x: plan.whirl.x, y: plan.whirl.y, lift: BLAST_LIFT }
        play(blast, t - tl.blastAt, atWhirl, shown)
        play(splash, t - tl.blastAt, atWhirl, shown)

        // The Kraken: rising, striking, waiting, sinking.
        if (t >= tl.ariseAt && t < tl.goneAt) {
            if (t < tl.attackAt) pose(kraken, arise, t - tl.ariseAt, false)
            else if (t < tl.attackAt + attack.animation.ticks) pose(kraken, attack, t - tl.attackAt, false)
            else if (t < tl.diveAt) pose(kraken, idle, t - tl.attackAt, true)
            else pose(kraken, dive, t - tl.diveAt, false)
            ground.place(kraken, plan.whirl.x, plan.whirl.y)
            shown.push(kraken)
        }

        // Its water wave onto the cell, and the splash there: the reveal.
        const flown = (t - tl.launchAt) / WAVE_TICKS
        if (flown >= 0 && flown < 1) play(wave, t - tl.launchAt, waveAt(plan, flown), shown, true)
        play(impact, t - tl.impactAt, { x: plan.cell.x, y: plan.cell.y, lift: 0 }, shown)

        soundsAt(t, tl)
        if (t >= tl.impactAt) once('strike', strike)
        if (t >= tl.goneAt) {
            releaseMusic?.()
            finish('kraken')
        }

        render(canvas, shown, view)
        return isFinished('diver') && isFinished('kraken')
    })
}

interface Timeline {
    arriveAt: number
    throwAt: number
    releaseAt: number
    fleeAt: number
    fleeEnd: number
    blastAt: number
    ariseAt: number
    attackAt: number
    launchAt: number
    impactAt: number
    diveAt: number
    goneAt: number
}

function timelineOf(plan: KrakenPlan, throwTicks: number): Timeline {
    const arriveAt = plan.diver.swimIn.ticks
    const throwAt = arriveAt + TREAD
    const releaseAt = throwAt + RELEASE
    const fleeAt = throwAt + Math.min(throwTicks, FLEE_INTO_THROW)
    const blastAt = releaseAt + EXPLOSIVE_TICKS
    const ariseAt = blastAt + ARISE_AFTER_BLAST
    const attackAt = ariseAt + STRIKE_INTO_ARISE
    const launchAt = attackAt + LAUNCH_INTO_ATTACK
    const impactAt = launchAt + WAVE_TICKS
    const diveAt = impactAt + DIVE_AFTER_IMPACT
    return {
        arriveAt,
        throwAt,
        releaseAt,
        fleeAt,
        fleeEnd: fleeAt + plan.diver.flee.ticks,
        blastAt,
        ariseAt,
        attackAt,
        launchAt,
        impactAt,
        diveAt,
        goneAt: diveAt + DIVE_TICKS,
    }
}

/** How much of the whirlpool shows `t` ticks in: fading in, broken by the Kraken, back as it sinks and fading out. */
function whirlpoolOpacity(t: number, tl: Timeline): number {
    const hides = tl.ariseAt + WHIRL_HIDES
    if (t < hides) return Math.min(1, t / WHIRL_FADE)
    const back = tl.diveAt + WHIRL_RETURNS
    if (t < back || t >= tl.goneAt) return 0
    return Math.min(1, (t - back) / WHIRL_FADE, (tl.goneAt - t) / WHIRL_FADE)
}

/**
 * Where the diver is and what they're doing `t` ticks in: swimming up, treading water, throwing,
 * swimming off as fast as they can. Null once they're gone.
 */
function diverAt(
    t: number,
    tl: Timeline,
    plan: KrakenPlan,
    clips: Record<'swim' | 'tread' | 'throwing' | 'fleeing', Clip>,
    figure: Figure,
): { x: number; heading: number; opacity: number; depth: number } | null {
    const d = plan.diver
    const facing = plan.dir * SIDE_ON
    const stroke = (clip: Clip, ticks: number, key: string) =>
        once(`${key}-${Math.floor(ticks / clip.animation.ticks)}`, () => playSound('/sounds/swim.m4a'))
    if (t < tl.arriveAt) {
        pose(figure, clips.swim, t, true)
        stroke(clips.swim, t, 'in')
        const x = d.swimIn.fromX + (d.x - d.swimIn.fromX) * (t / d.swimIn.ticks)
        return { x, heading: facing, opacity: d.swimIn.onScreen ? Math.min(1, t / FADE_IN) : 1, depth: DEPTH.swim }
    }
    if (t < tl.throwAt) {
        pose(figure, clips.tread, t - tl.arriveAt, true)
        return { x: d.x, heading: facing, opacity: 1, depth: DEPTH.tread }
    }
    if (t < tl.fleeAt) {
        pose(figure, clips.throwing, t - tl.throwAt, false)
        return { x: d.x, heading: facing, opacity: 1, depth: DEPTH.throwing }
    }
    if (t < tl.fleeEnd) {
        const into = t - tl.fleeAt
        pose(figure, clips.fleeing, into, true)
        stroke(clips.fleeing, into, 'out')
        // Off at a sprint from the start, the way they came.
        const f = into / d.flee.ticks
        const x = d.x + (d.flee.toX - d.x) * f
        return { x, heading: -facing, opacity: Math.min(1, (d.flee.ticks - into) / FADE_OUT), depth: DEPTH.fleeing }
    }
    return null
}

/** What the diver shouts `t` ticks in, if anything: as they throw, then as soon as they flee. */
function lineAt(t: number, tl: Timeline): string | null {
    const fleeing = tl.fleeAt + FLEE_SPEECH_AFTER
    if (t >= tl.throwAt && t < fleeing) return throwLine(props.seed)
    if (t >= fleeing && t < fleeing + FLEE_SPEECH) return fleeLine(props.seed)
    return null
}

/** The game's sounds, each once as `t` passes its moment. */
function soundsAt(t: number, tl: Timeline) {
    if (t >= 0) once('whirl', () => playSound('/sounds/whirlpool.m4a'))
    if (t >= tl.releaseAt) once('throw', () => playSound('/sounds/throw.m4a'))
    if (t >= tl.blastAt) once('music', () => (releaseMusic = playMusic(MUSIC, MUSIC_LEVEL)))
    if (t >= tl.blastAt) {
        once('blast', () => playSound('/sounds/explosion.m4a'))
        once('splash', () => playSound('/sounds/water-splash.m4a'))
    }
    if (t >= tl.ariseAt + WHIRL_HIDES) once('rise', () => playSound('/sounds/kraken-rise.m4a'))
    if (t >= tl.launchAt) once('attack', () => playSound('/sounds/kraken-attack.m4a'))
    if (t >= tl.impactAt) once('hit', () => playSound('/sounds/kraken-hit.m4a'))
    if (t >= tl.diveAt) once('dive', () => playSound('/sounds/kraken-dive.m4a'))
    if (t >= tl.diveAt + WHIRL_RETURNS) once('whirl-back', () => playSound('/sounds/whirlpool.m4a'))
}
</script>
