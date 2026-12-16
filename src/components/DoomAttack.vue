<template>
    <canvas v-if="staged" ref="canvasEl" class="attack-canvas" aria-hidden="true" />
    <div v-for="n in names" :key="'name-' + n.who" class="overhead-text overhead-name"
        :style="{ left: `${n.x}px`, top: `${n.y}px`, opacity: n.opacity }">
        {{ n.text }}
    </div>
    <div v-for="s in speeches" :key="s.who" class="overhead-text" :style="{ left: `${s.x}px`, top: `${s.y}px` }">
        {{ s.text }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/attackCanvas.css'
import '@/assets/overheadText.css'
import { onUnmounted, ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, loadEffect, loadSkeletalNpc, need, pose, type SkeletalClip } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { doomLines, planDoom } from '@/utils/doom'
import { GODS } from '@/utils/eggs'
import { NAME_GAP, overheadX } from '@/utils/overhead'
import { seededPick } from '@/utils/seeded'
import { playFootstep, playMusic, playSound } from '@/utils/sound'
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

// Solo H runs in and Chrisog hops in either side of the cell, arguing about whose delve is deeper.
// It comes to blows (an Easter egg for Solo H, an Ice Barrage for Chrisog), and the ground behind
// the cell opens: the Doom of Mokhaiotl climbs out and answers them both, with his rock throw or
// with the charged beam they were too busy to interrupt. It lands on the cell (the reveal) and
// takes them with it, and he burrows back down. Everyone, their spells, Doom's attacks and the
// sounds are the game's own (src/characters/, exported by scripts/export-characters.mjs, and
// scripts/sounds.json); Doom moves by the newer skeletal animations (src/characters/skin.ts) and
// plays the sounds the game plays on their frames.

// The timeline, in client ticks (20 ms).
/** Their argument: a line each, this far apart, each up this long. */
const FIRST_LINE_AT = 10
const LINE_EVERY = 55
const SPEECH = 70
/** After the last word, before the first throw. */
const BEFORE_FIGHT = 30
/** Into Chrisog's throw, when the egg leaves his hand. */
const EGG_RELEASE = 20
const EGG_FLIGHT = 22
/** After the egg hits him, before Solo H casts back. */
const BEFORE_CAST = 10
/** Into the cast, when the barrage leaves his hands. */
const LAUNCH_INTO_CAST = 30
const ICE_FLIGHT = 24
/** Into the ice, when it's fully formed round Chrisog; it's held there until he's hit. */
const ICE_FORMED = 45
/** After the ice lands, before the ground behind the cell opens. */
const BEFORE_EMERGE = 10
/** Doom's skeletal animations play this much faster than the game's: the bit with him in is long enough. */
const DOOM_PACE = 1.3
/** When they react to him, into his emerging. */
const NOTICE_INTO_EMERGE = 30
const FROZEN_INTO_EMERGE = 75
/** Into his attack, when Chrisog answers Solo H's warning. */
const ANSWER_INTO_ATTACK = 45
/** Into the rock throw (at the game's pace), when the rocks leave his hands; one after another. */
const ROCK_RELEASE = 38
const ROCK_EVERY = 8
const ROCK_FLIGHT = 30
/** Into the beam's firing, when it leaves him, and how long its head takes to reach the cell. */
const BEAM_RELEASE = 6
const BEAM_FLIGHT = 16
/** The beam holds on the cell this long after its head lands, then fades. */
const BEAM_HOLD = 24
const BEAM_FADE = 12
/** How many segments trail the beam's head. */
const BEAM_SEGMENTS = 6
/** After the hit, before Doom burrows back down. */
const BEFORE_BURROW = 40
/** They lie there this long before fading out. */
const DEAD_FOR = 50
const FADE = 30
const FADE_IN = 15
const STEPS_PER_CYCLE = 2
/** Chrisog's hops, as in his egg attack: the jump for joy, quicker and lifted along an arc. */
const HOP_PACE = 1.4
const AIRBORNE_FROM = 0.15
const AIRBORNE_TO = 0.9
const HOP_HEIGHT = 0.25
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35
/** Heights as shares of a player's: where a hand throws from, where a chest is hit. */
const HAND = 0.8
const CHEST = 0.55
const EGG_ARC = 0.5
/** Sizes as shares of a player's height: an egg, a rock, the ice round Chrisog, the beam. */
const EGG_SIZE = 0.18
const ROCK_SIZE = 0.35
const ICE_SIZE = 0.85
const BEAM_SIZE = 0.45
/** How wide the ice barrage's block is, in game units. */
const ICE_WIDTH = 176
/** The dust where a rock lands, as wide as this many cells. */
const DUST_SIZE = 1.3
/** The rock impact's height in game units, which DUST_SIZE scales from. */
const DUST_UNITS = 200
/** Where Doom's hands are as he throws, as a share of his height. */
const DOOM_HANDS = 0.85
/**
 * The middle of his charge-up as the game places it, in game units from his feet: a little to one
 * side, up at his mouth and towards the viewer, in front of him. The beam leaves from there.
 */
const CHARGE_AT = { x: 20, up: 113, towards: 204 }
/**
 * His fight's music, The Doom (from the OSRS Wiki's recording), quietly under it all from the moment
 * the ground opens until he's gone: a cut of the build into its full section, which lands about
 * when his attack does (scripts/sounds.json says how it was made).
 */
const MUSIC = '/sounds/doom-music.m4a'
const MUSIC_LEVEL = 0.7

let releaseMusic: (() => void) | null = null
onUnmounted(() => releaseMusic?.())

const speeches = ref<{ who: string; x: number; y: number; text: string }[]>([])
const names = ref<{ who: string; x: number; y: number; text: string; opacity: number }[]>([])

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // Both lie still and faded, Doom has burrowed away, and his attack has cleared.
        parts: ['solo', 'chrisog', 'doom', 'attack'],
        stage,
        onSkip: () => {
            speeches.value = []
            names.value = []
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render, PITCH }, index] = await Promise.all([import('@/characters/stage'), loadIndex()])
    const soloEntry = need(index.characters['solo-h'], 'Solo H')
    const chrisogEntry = need(index.characters['chrisog'], 'Chrisog')
    const god = seededPick(GODS, props.seed, 'doom-egg')
    const [soloModel, chrisogModel, throwerModel, doomNpc, egg, iceTravel, iceBlock, rocks, rockDust, charge, beamHead, beamMiddle, beamHit, moundUp, moundDown, clips] =
        await Promise.all([
            loadModel(soloEntry.model),
            loadModel(chrisogEntry.model),
            loadModel(need(chrisogEntry.variants?.[`egg-throw-${god}`], `Chrisog's ${god} egg`)),
            loadSkeletalNpc(index, 'doom', {
                emerge: 'doom-emerge',
                idle: 'doom-idle',
                rocks: 'doom-rock-throw',
                charge: 'doom-beam-charge',
                charging: 'doom-beam-charge-loop',
                fire: 'doom-beam-fire',
                burrow: 'doom-burrow',
            }),
            loadEffect(index, `egg-${god}`),
            loadEffect(index, 'ice-barrage-travel'),
            loadEffect(index, 'ice-barrage-impact'),
            Promise.all(['doom-rock-1', 'doom-rock-2', 'doom-rock-3'].map((key) => loadEffect(index, key))),
            loadEffect(index, 'doom-rock-impact'),
            loadEffect(index, 'doom-charge'),
            loadEffect(index, 'doom-beam-head'),
            loadEffect(index, 'doom-beam-middle'),
            loadEffect(index, 'doom-beam-impact'),
            loadEffect(index, 'doom-mound-emerge'),
            loadEffect(index, 'doom-mound-burrow'),
            loadAnimationClips(index, {
                run: 'staff-run',
                staffIdle: 'staff-idle',
                cast: 'barrage-cast',
                block: 'block',
                idle: 'idle',
                hop: 'jump-for-joy',
                throw: `egg-throw-${god}`,
                die: 'die',
            }),
        ])
    if (!alive()) return

    const solo = track(new Figure(soloModel))
    const chrisog = track(new Figure(chrisogModel))
    const thrower = track(new Figure(throwerModel))
    // Doom comes up out of the ground: what's still below it mustn't show under the board.
    const doom = track(new Figure(doomNpc.model, { scale: doomNpc.scale, aboveGround: true }))
    const effect = (e: typeof egg, options: { effect?: boolean; glow?: boolean } = { effect: true }) =>
        track(new Figure(e.model, { scale: e.scale, ...options }))
    const eggFigure = effect(egg, {})
    const iceShards = effect(iceTravel)
    const ice = effect(iceBlock)
    const rockFigures = rocks.map((rock) => effect(rock, {}))
    const dusts = rocks.map(() => effect(rockDust))
    const charging = effect(charge, { glow: true })
    const head = effect(beamHead)
    const segments = Array.from({ length: BEAM_SEGMENTS }, () => effect(beamMiddle))
    const beamImpact = effect(beamHit)
    const moundIn = effect(moundUp, {})
    const moundOut = effect(moundDown, {})

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const size = Math.min(rect.width, rect.height)
    const tall = solo.height
    const plan = planDoom({ x: target.x, y: target.y, size }, { width, height }, tall, props.seed)
    const ground = new ScreenGround(width, height, plan.scale)

    // Sizes, in the shared scene's game units.
    const doomTall = plan.doom.size * tall
    const doomScale = doomTall / ((doom.height * doomNpc.scale[1]) / 128)
    doom.root.scale.setScalar(doomScale)
    for (const f of [charging, moundIn, moundOut]) f.root.scale.setScalar(doomScale)
    eggFigure.root.scale.setScalar((EGG_SIZE * tall) / Math.max(1, eggFigure.height))
    ice.root.scale.setScalar((ICE_SIZE * tall) / ICE_WIDTH)
    iceShards.root.scale.setScalar((ICE_SIZE * tall) / ICE_WIDTH)
    rockFigures.forEach((f) => f.root.scale.setScalar((ROCK_SIZE * tall) / Math.max(1, f.height)))
    const dustScale = (size * DUST_SIZE) / (DUST_UNITS * plan.scale)
    dusts.forEach((f) => f.root.scale.setScalar(dustScale))
    const beamScale = (BEAM_SIZE * tall) / Math.max(1, head.height)
    for (const f of [head, ...segments, beamImpact]) f.root.scale.setScalar(beamScale)
    // The beam's impact trails back the way it came: up the screen, towards him.
    beamImpact.root.rotation.y = Math.PI

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    // When everything happens.
    const hopTicks = Math.ceil(clips.hop.animation.ticks / HOP_PACE)
    const arriveAt = Math.max(plan.solo.ticks, plan.chrisog.hops * hopTicks)
    const lineAt = (i: number) => FIRST_LINE_AT + i * LINE_EVERY
    const throwAt = Math.max(arriveAt + 10, lineAt(3) + BEFORE_FIGHT)
    const eggLandsAt = throwAt + EGG_RELEASE + EGG_FLIGHT
    const castAt = eggLandsAt + BEFORE_CAST
    const iceLaunchAt = castAt + LAUNCH_INTO_CAST
    const iceLandsAt = iceLaunchAt + ICE_FLIGHT
    const emergeAt = iceLandsAt + BEFORE_EMERGE
    const paced = (ticks: number) => Math.ceil(ticks / DOOM_PACE)
    const attackAt = emergeAt + paced(doomNpc.clips.emerge.ticks)
    const d = doomNpc.clips
    const rockLandsAt = [0, 1, 2].map((i) => attackAt + ROCK_RELEASE + i * ROCK_EVERY + ROCK_FLIGHT)
    const chargeEnd = attackAt + d.charge.ticks + d.charging.ticks
    const beamAt = chargeEnd + BEAM_RELEASE
    const beamLandsAt = beamAt + BEAM_FLIGHT
    const attackEnd = plan.attack === 'rocks' ? attackAt + d.rocks.ticks : chargeEnd + d.fire.ticks
    // Rocks: Solo H's, Chrisog's, then the cell's. The beam takes the cell and both of them.
    const strikeAt = plan.attack === 'rocks' ? rockLandsAt[2]! : beamLandsAt
    const soloDiesAt = plan.attack === 'rocks' ? rockLandsAt[0]! : beamLandsAt
    const chrisogDiesAt = plan.attack === 'rocks' ? rockLandsAt[1]! : beamLandsAt
    const burrowAt = Math.max(strikeAt + BEFORE_BURROW, attackEnd)
    const doomGoneAt = burrowAt + paced(d.burrow.ticks)
    const beamGoneAt = beamLandsAt + BEAM_HOLD + BEAM_FADE
    const lines = doomLines(props.seed, plan.attack)
    const view = ground.view()

    // Where things are on the ground.
    const s = plan.solo
    const c = plan.chrisog
    const feetY = plan.feetY
    const cellFeetY = target.y + size * 0.3
    const rockTargets = [
        { x: s.x, y: feetY, lift: tall * CHEST },
        { x: c.x, y: feetY, lift: tall * CHEST },
        { x: target.x, y: cellFeetY, lift: 0 },
    ]
    // The beam leaves from his charge, in front of his mouth, and lands on the cell.
    const beamFrom = {
        x: plan.doom.x + CHARGE_AT.x * doomScale * plan.scale,
        y: plan.doom.feetY + CHARGE_AT.towards * doomScale * plan.scale * Math.sin(PITCH),
        lift: CHARGE_AT.up * doomScale,
    }
    const beamTo = { x: target.x, y: cellFeetY, lift: tall * 0.3 }
    const along = (k: number) => ({
        x: beamFrom.x + (beamTo.x - beamFrom.x) * k,
        y: beamFrom.y + (beamTo.y - beamFrom.y) * k,
        lift: beamFrom.lift + (beamTo.lift - beamFrom.lift) * k,
    })

    /** Plays the game's sounds on a skeletal clip's frames, `into` ticks (at the game's pace) in. */
    const doomSounds = (name: string, clip: SkeletalClip, into: number) => {
        for (const [tick, id] of clip.sounds) {
            if (into >= tick) once(`${name}-${tick}`, () => playSound(`/sounds/doom-${id}.m4a`))
        }
    }
    /** Poses a spot effect `into` ticks in at a point on the ground; false once it's over. */
    const spot = (fig: Figure, e: typeof egg, into: number, x: number, y: number, lift = 0, loop = false) => {
        if (into < 0 || (!loop && into >= e.animation.ticks)) return false
        pose(fig, e, into, loop)
        ground.place(fig, x, y, lift)
        return true
    }

    animate((t) => {
        const shown: Figure[] = []
        const said: typeof speeches.value = []
        const named: typeof names.value = []
        const top = (lift = 0) => feetY - ground.rise(tall + lift) - 6
        const say = (who: string, text: string, x: number, lift = 0) =>
            said.push({ who, x: overheadX(x, text, width), y: top(lift) - NAME_GAP, text })
        const name = (who: string, text: string, x: number, opacity: number, lift = 0) =>
            named.push({ who, x: overheadX(x, text, width), y: top(lift), text, opacity })
        const saying = (at: number) => t >= at && t < at + SPEECH

        // Solo H: running in, arguing, egged, casting back, then flattened.
        const soloAt = soloPose(t)
        if (soloAt) {
            solo.root.rotation.y = soloAt.heading
            solo.setOpacity(soloAt.opacity)
            ground.place(solo, soloAt.x, feetY)
            shown.push(solo)
            name('solo', 'Solo H', soloAt.x, soloAt.opacity)
            const line = saying(lineAt(1))
                ? lines.scoff
                : saying(lineAt(3))
                  ? lines.challenge
                  : saying(emergeAt + NOTICE_INTO_EMERGE)
                    ? lines.notice
                    : saying(attackAt)
                      ? lines.warning
                      : null
            if (line && t < soloDiesAt) say('solo', line, soloAt.x)
        } else finish('solo')

        // Chrisog: hopping in, arguing, throwing, frozen, then flattened.
        const bunny = chrisogPose(t)
        if (bunny) {
            bunny.figure.root.rotation.y = bunny.heading
            bunny.figure.setOpacity(bunny.opacity)
            ground.place(bunny.figure, bunny.x, feetY, bunny.lift)
            shown.push(bunny.figure)
            name('chrisog', 'Chrisog', bunny.x, bunny.opacity, bunny.lift)
            const line = saying(lineAt(0))
                ? lines.brag
                : saying(lineAt(2))
                  ? lines.doubt
                  : saying(emergeAt + FROZEN_INTO_EMERGE)
                    ? lines.frozen
                    : saying(attackAt + ANSWER_INTO_ATTACK)
                      ? lines.answer
                      : null
            if (line && t < chrisogDiesAt) say('chrisog', line, bunny.x, bunny.lift)
        } else finish('chrisog')

        // The egg, in an arc from Chrisog's hand to Solo H's chest.
        const eggFlown = (t - throwAt - EGG_RELEASE) / EGG_FLIGHT
        if (eggFlown >= 0 && eggFlown < 1) {
            once('throw', () => playSound('/sounds/throw.m4a'))
            pose(eggFigure, egg, t, true)
            eggFigure.root.rotation.z = -c.dir * t * 0.35
            const lift = tall * (HAND + (CHEST - HAND) * eggFlown + EGG_ARC * 4 * eggFlown * (1 - eggFlown))
            ground.place(eggFigure, c.x + (s.x - c.x) * eggFlown, feetY, lift)
            shown.push(eggFigure)
        }
        if (t >= eggLandsAt) once('splat', () => playSound('/sounds/egg-splat.m4a'))

        // The barrage, from Solo H's hands to Chrisog, and the ice that holds him.
        const iceFlown = (t - iceLaunchAt) / ICE_FLIGHT
        if (iceFlown >= 0 && iceFlown < 1) {
            pose(iceShards, iceTravel, t, true)
            const lift = tall * (HAND + (CHEST - HAND) * iceFlown)
            ground.place(iceShards, s.x + (c.x - s.x) * iceFlown, feetY, lift - iceShards.centre().y * iceShards.root.scale.y)
            shown.push(iceShards)
        }
        if (t >= iceLandsAt && t < chrisogDiesAt + FADE / 2) {
            once('ice', () => playSound('/sounds/ice-barrage-impact.m4a'))
            pose(ice, iceBlock, Math.min(t - iceLandsAt, ICE_FORMED), false)
            // It shatters as he's hit.
            ice.setOpacity(t < chrisogDiesAt ? 1 : 1 - (t - chrisogDiesAt) / (FADE / 2))
            ground.place(ice, c.x, feetY + size * 0.05)
            shown.push(ice)
        }

        // Doom: up out of the ground, attacking, watching, back down.
        if (t >= emergeAt) once('music', () => (releaseMusic = playMusic(MUSIC, MUSIC_LEVEL)))
        if (t >= emergeAt && t < doomGoneAt) {
            const [clip, from, loop, key] = doomClip(t)
            const into = (t - from) * (key === 'emerge' || key === 'burrow' ? DOOM_PACE : 1)
            doomSounds(key, clip, loop ? into % clip.ticks : into)
            doom.showSkinned(doomNpc.skin, clip.animation, into, loop)
            ground.place(doom, plan.doom.x, plan.doom.feetY)
            shown.push(doom)

            // The mound he comes up through and goes back down into.
            if (t < burrowAt) {
                pose(moundIn, moundUp, Math.min((t - emergeAt) * DOOM_PACE, moundUp.animation.ticks - 1), false)
                ground.place(moundIn, plan.doom.x, plan.doom.feetY)
                shown.push(moundIn)
            } else {
                const into = (t - burrowAt) * DOOM_PACE
                pose(moundOut, moundDown, Math.min(into, moundDown.animation.ticks - 1), false)
                moundOut.setOpacity(Math.min(1, (doomGoneAt - t) / FADE))
                ground.place(moundOut, plan.doom.x, plan.doom.feetY)
                shown.push(moundOut)
            }
        } else if (t >= doomGoneAt) {
            releaseMusic?.()
            finish('doom')
        }

        if (plan.attack === 'rocks') {
            // The rocks rain down, Solo H's first, the cell's last.
            rockTargets.forEach((to, i) => {
                const launchAt = rockLandsAt[i]! - ROCK_FLIGHT
                const flown = (t - launchAt) / ROCK_FLIGHT
                const rock = rockFigures[i]!
                if (flown >= 0 && flown < 1) {
                    pose(rock, rocks[i]!, t - launchAt, true)
                    rock.root.rotation.z = (t - launchAt) * 0.2
                    const fromLift = doomTall * DOOM_HANDS
                    const lift = fromLift + (to.lift - fromLift) * flown + doomTall * 0.6 * 4 * flown * (1 - flown)
                    ground.place(rock, plan.doom.x + (to.x - plan.doom.x) * flown, plan.doom.feetY + (to.y - plan.doom.feetY) * flown, lift)
                    shown.push(rock)
                }
                if (t >= rockLandsAt[i]! && spot(dusts[i]!, rockDust, t - rockLandsAt[i]!, to.x, to.y)) shown.push(dusts[i]!)
            })
            if (t >= rockLandsAt[2]! + rockDust.animation.ticks) finish('attack')
        } else {
            // The charge in front of his mouth, until it's let go.
            if (t >= attackAt && t < beamAt) {
                pose(charging, charge, t - attackAt, true)
                ground.place(charging, plan.doom.x, plan.doom.feetY)
                shown.push(charging)
            }
            // The beam: its head, then the segments it leaves behind, held on the cell a moment.
            const flown = (t - beamAt) / BEAM_FLIGHT
            if (flown >= 0 && flown < 1) {
                const at = along(flown)
                if (spot(head, beamHead, t - beamAt, at.x, at.y, at.lift, true)) shown.push(head)
            }
            if (t >= beamAt && t < beamGoneAt) {
                const opacity = Math.min(1, (beamGoneAt - t) / BEAM_FADE)
                segments.forEach((segment, i) => {
                    const k = (i + 0.5) / BEAM_SEGMENTS
                    if (flown < k) return
                    const at = along(k)
                    if (spot(segment, beamMiddle, t - beamAt, at.x, at.y, at.lift, true)) {
                        segment.setOpacity(opacity)
                        shown.push(segment)
                    }
                })
            }
            if (t >= beamLandsAt && spot(beamImpact, beamHit, t - beamLandsAt, beamTo.x, beamTo.y, beamTo.lift)) {
                shown.push(beamImpact)
            }
            if (t >= Math.max(beamGoneAt, beamLandsAt + beamHit.animation.ticks)) finish('attack')
        }
        if (t >= strikeAt) once('strike', strike)

        speeches.value = said
        names.value = named
        render(canvas, shown, view)
        return isFinished('solo') && isFinished('chrisog') && isFinished('doom') && isFinished('attack')
    })

    /** Doom's clip `t` ticks in, when it started, whether it loops, and its name. */
    function doomClip(t: number): [SkeletalClip, number, boolean, string] {
        if (t >= burrowAt) return [d.burrow, burrowAt, false, 'burrow']
        if (t < attackAt) return [d.emerge, emergeAt, false, 'emerge']
        if (plan.attack === 'rocks') {
            if (t < attackAt + d.rocks.ticks) return [d.rocks, attackAt, false, 'rocks']
        } else {
            if (t < attackAt + d.charge.ticks) return [d.charge, attackAt, false, 'charge']
            if (t < chargeEnd) return [d.charging, attackAt + d.charge.ticks, true, 'charging']
            if (t < chargeEnd + d.fire.ticks) return [d.fire, chargeEnd, false, 'fire']
        }
        return [d.idle, attackEnd, true, 'idle']
    }

    /** Where Solo H is and what he's doing `t` ticks in; null once he's faded away. */
    function soloPose(t: number): { x: number; heading: number; opacity: number } | null {
        const facing = s.dir * SIDE_ON
        if (t < s.ticks) {
            pose(solo, clips.run, t, true)
            const perStep = clips.run.animation.ticks / STEPS_PER_CYCLE
            once(`solo-step-${Math.floor(t / perStep)}`, playFootstep)
            const x = s.fromX + (s.x - s.fromX) * (t / s.ticks)
            return { x, heading: facing, opacity: s.onScreen ? Math.min(1, t / FADE_IN) : 1 }
        }
        if (t >= soloDiesAt) {
            const dead = t - soloDiesAt
            if (dead >= DEAD_FOR + FADE) return null
            once('solo-dies', () => playSound('/sounds/player-death.m4a'))
            pose(solo, clips.die, dead, false)
            return { x: s.x, heading: facing, opacity: Math.min(1, (DEAD_FOR + FADE - dead) / FADE) }
        }
        if (t >= castAt && t < castAt + clips.cast.animation.ticks) {
            once('cast', () => playSound('/sounds/ice-barrage-cast.m4a'))
            pose(solo, clips.cast, t - castAt, false)
        } else if (t >= eggLandsAt && t < castAt) pose(solo, clips.block, t - eggLandsAt, false)
        else pose(solo, clips.staffIdle, t, true)
        return { x: s.x, heading: facing, opacity: 1 }
    }

    /** Where Chrisog is and what he's doing `t` ticks in; null once he's faded away. */
    function chrisogPose(t: number): { figure: Figure; x: number; lift: number; heading: number; opacity: number } | null {
        const facing = c.dir * SIDE_ON
        const arrivesAt = c.hops * hopTicks
        if (t < arrivesAt) {
            const hop = Math.floor(t / hopTicks)
            const inHop = (t % hopTicks) / hopTicks
            pose(chrisog, clips.hop, (t % hopTicks) * HOP_PACE, false)
            if (inHop >= AIRBORNE_TO) once(`land-${hop}`, () => playSound('/sounds/rabbit-jump.m4a'))
            const air = Math.min(1, Math.max(0, (inHop - AIRBORNE_FROM) / (AIRBORNE_TO - AIRBORNE_FROM)))
            const way = (hop + air * air * (3 - 2 * air)) / c.hops
            return {
                figure: chrisog,
                x: c.fromX + (c.x - c.fromX) * way,
                lift: tall * HOP_HEIGHT * Math.sin(Math.PI * air),
                heading: facing,
                opacity: c.onScreen ? Math.min(1, t / FADE_IN) : 1,
            }
        }
        if (t >= chrisogDiesAt) {
            const dead = t - chrisogDiesAt
            if (dead >= DEAD_FOR + FADE) return null
            once('chrisog-dies', () => playSound('/sounds/player-death.m4a'))
            pose(chrisog, clips.die, dead, false)
            return { figure: chrisog, x: c.x, lift: 0, heading: facing, opacity: Math.min(1, (DEAD_FOR + FADE - dead) / FADE) }
        }
        if (t >= throwAt && t < throwAt + clips.throw.animation.ticks) {
            pose(thrower, clips.throw, t - throwAt, false)
            return { figure: thrower, x: c.x, lift: 0, heading: facing, opacity: 1 }
        }
        // Frozen in the ice, he stops where he is.
        pose(chrisog, clips.idle, t >= iceLandsAt ? iceLandsAt : t, true)
        return { figure: chrisog, x: c.x, lift: 0, heading: facing, opacity: 1 }
    }
}

</script>
