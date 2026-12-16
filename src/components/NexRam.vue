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
import { loadAnimationClips, loadEffect, loadNpc, need, pose } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { HIS_NAME, NEX_SIZE, nexRamLines, planNexRam, RAM_NAME } from '@/utils/nexRam'
import { NAME_GAP, overheadX } from '@/utils/overhead'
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

/** clear: Nex has gone from beside the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// Ram Effect walks onto the cell and calls Nex out. She appears beside it, laughs at him, and
// curses him with her smoke spell (the reveal): when the smoke clears he's a ram, which bleats and
// bolts back the way he came while she gloats, then vanishes the way she came. He, Nex, the ram, her spells
// and their sounds are the game's own (src/characters/, exported by scripts/export-characters.mjs,
// and scripts/sounds.json), drawn into one full-viewport canvas like the others.

// The timeline, in client ticks (20 ms).
const CHALLENGE_AT = 10
const SPEECH = 100
/** He stops on the cell and waits a moment before she answers. */
const SETTLE = 20
/** She fades in through her summoning. */
const NEX_IN = 20
/** Into her arrival, when she laughs at him. */
const TAUNT_INTO_ARRIVAL = 100
/** Into her arrival, when she casts. */
const CAST_INTO_ARRIVAL = 200
/** Into her cast, when the smoke leaves her hands. */
const RELEASE = 38
const FLIGHT = 18
/** Into the smoke on him, when it's thick enough to hide the swap. */
const SWAP_INTO_SMOKE = 24
const BAA_INTO_RAM = 20
/** The ram stands bewildered this long before it bolts. */
const RAM_BOLTS_INTO_RAM = 60
/** Into the bolt, when she leaves. */
const NEX_LEAVES_INTO_BOLT = 90
const FADE = 20
const PUFF_OPACITY = 0.8
const FADE_IN = 15
const STEPS_PER_CYCLE = 2
/** The ram's legs go this much faster than its walk, as it sprints. */
const RAM_LEGS = 2.5
/** The curse flies to about his chest, from about her hands. */
const CHEST = 0.6
const HANDS = 0.55
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35
/**
 * Her fight's music, Zaros Zeitgeist (from the OSRS Wiki's recording), quietly under it from her
 * summoning until she's gone: a cut of the build into its full section, which lands about when she
 * casts (scripts/sounds.json says how it was made).
 */
const MUSIC = '/sounds/nex-music.m4a'
const MUSIC_LEVEL = 0.7

let releaseMusic: (() => void) | null = null
onUnmounted(() => releaseMusic?.())

const speeches = ref<{ who: string; x: number; y: number; text: string }[]>([])
const names = ref<{ who: string; x: number; y: number; text: string; opacity: number }[]>([])

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // The ram run off, and Nex gone.
        parts: ['ram', 'nex'],
        stage,
        onSkip: () => {
            speeches.value = []
            names.value = []
            once('clear', () => emit('clear'))
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index] = await Promise.all([import('@/characters/stage'), loadIndex()])
    const ramEffect = need(index.characters['ram-effect'], 'Ram Effect')
    const [hisModel, nexNpc, ramNpc, summon, smoke, smokeHit, puff, clips] = await Promise.all([
        loadModel(ramEffect.model),
        loadNpc(index, 'nex'),
        loadNpc(index, 'ram'),
        loadEffect(index, 'nex-summon'),
        loadEffect(index, 'nex-smoke-travel'),
        loadEffect(index, 'nex-smoke-impact'),
        loadEffect(index, 'smokepuff-large'),
        loadAnimationClips(index, {
            idle: 'idle',
            walk: 'walk',
            nexReady: 'nex-ready',
            nexArrive: 'nex-turmoil',
            nexCast: 'nex-cast',
            ramReady: 'ram-ready',
            ramWalk: 'ram-walk',
        }),
    ])
    if (!alive()) return
    const him = track(new Figure(hisModel))
    const nex = track(new Figure(nexNpc.model, { scale: nexNpc.scale }))
    const ram = track(new Figure(ramNpc.model, { scale: ramNpc.scale }))
    const effect = (e: typeof smoke) => track(new Figure(e.model, { scale: e.scale, effect: true }))
    const summoning = effect(summon)
    const leaving = effect(summon)
    const smoking = effect(smoke)
    const smoked = effect(smokeHit)
    const puffing = effect(puff)

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const plan = planNexRam({ x: target.x, y: target.y, size: Math.min(rect.width, rect.height) }, { width, height }, him.height)
    const ground = new ScreenGround(width, height, plan.scale)
    // Nex is a boss, but kept to a size that leaves the board in view.
    const nexScale = (NEX_SIZE * him.height) / nex.height
    nex.root.scale.setScalar(nexScale)
    const nexHeight = nex.height * nexScale

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const h = plan.him
    const arriveAt = h.walkTicks
    const summonAt = arriveAt + SETTLE
    const tauntAt = summonAt + TAUNT_INTO_ARRIVAL
    const castAt = summonAt + CAST_INTO_ARRIVAL
    const launchAt = castAt + RELEASE
    const hitAt = launchAt + FLIGHT
    const swapAt = hitAt + SWAP_INTO_SMOKE
    const boltAt = swapAt + RAM_BOLTS_INTO_RAM
    const ramGoneAt = boltAt + plan.ram.ticks
    const nexLeavesAt = boltAt + NEX_LEAVES_INTO_BOLT
    const nexGoneAt = nexLeavesAt + FADE
    const lines = nexRamLines(props.seed)
    const view = ground.view()
    const towardsNex = plan.dir * SIDE_ON
    const towardsHim = -plan.dir * SIDE_ON
    const ramRunsOff = plan.ram.toX > -width * 0.05 && plan.ram.toX < width * 1.05

    /** Plays a spot effect `into` ticks in, at a point on the ground, lifted by `lift` game units. */
    const spot = (fig: Figure, e: typeof smoke, into: number, x: number, y: number, lift = 0) => {
        if (into < 0 || into >= e.animation.ticks) return false
        pose(fig, e, into, false)
        ground.place(fig, x, y, lift)
        return true
    }

    animate((t) => {
        const shown: Figure[] = []
        const said: typeof speeches.value = []
        const named: typeof names.value = []
        const head = (feetY: number, tall: number) => feetY - ground.rise(tall) - 6
        // A named character's lines go above their name.
        const say = (who: string, text: string, x: number, feetY: number, tall: number) =>
            said.push({ who, x: overheadX(x, text, width), y: head(feetY, tall) - (who === 'nex' ? 0 : NAME_GAP), text })
        const name = (who: string, text: string, x: number, feetY: number, tall: number, opacity: number) =>
            named.push({ who, x: overheadX(x, text, width), y: head(feetY, tall), text, opacity })

        // Ram Effect: walking up to the cell and calling her out, until the smoke takes him.
        if (t < swapAt) {
            let x = h.x
            if (t < arriveAt) {
                pose(him, clips.walk, t, true)
                once(`step-${Math.floor(t / (clips.walk.animation.ticks / STEPS_PER_CYCLE))}`, playFootstep)
                x = h.fromX + (h.x - h.fromX) * (t / arriveAt)
            } else pose(him, clips.idle, t, true)
            him.root.rotation.y = towardsNex
            const opacity = h.onScreen ? Math.min(1, t / FADE_IN) : 1
            him.setOpacity(opacity)
            ground.place(him, x, h.feetY)
            shown.push(him)
            name('him', HIS_NAME, x, h.feetY, him.height, opacity)
            if (t >= CHALLENGE_AT && t < CHALLENGE_AT + SPEECH) say('him', lines.challenge, x, h.feetY, him.height)
        }

        // The ram he's become: bewildered, then bolting back the way he came.
        if (t >= swapAt && t < ramGoneAt) {
            let x = h.x
            if (t < boltAt) {
                pose(ram, clips.ramReady, t - swapAt, true)
                ram.root.rotation.y = towardsNex
            } else {
                const into = t - boltAt
                pose(ram, clips.ramWalk, into * RAM_LEGS, true)
                ram.root.rotation.y = towardsHim
                x = h.x + (plan.ram.toX - h.x) * (into / plan.ram.ticks)
            }
            // Off screen it just leaves; stopped short by a wide window, it fades on its way.
            const opacity = ramRunsOff ? 1 : Math.min(1, (ramGoneAt - t) / FADE)
            ram.setOpacity(opacity)
            ground.place(ram, x, h.feetY)
            shown.push(ram)
            name('ram', RAM_NAME, x, h.feetY, ram.height, opacity)
            if (t >= swapAt + BAA_INTO_RAM) {
                once('baa', () => playSound('/sounds/ram-baa.m4a'))
                if (t < swapAt + BAA_INTO_RAM + SPEECH * 0.6) say('ram', lines.baa, x, h.feetY, ram.height)
            }
        } else if (t >= ramGoneAt) finish('ram')

        // Nex: summoned beside the cell, laughing, casting, gloating, gone.
        if (t >= summonAt && t < nexGoneAt) {
            const into = t - summonAt
            once('summon', () => playSound('/sounds/nex-arrive.m4a'))
            once('music', () => (releaseMusic = playMusic(MUSIC, MUSIC_LEVEL)))
            if (t >= castAt && t < castAt + clips.nexCast.animation.ticks) {
                once('cast', () => playSound('/sounds/nex-cast.m4a'))
                pose(nex, clips.nexCast, t - castAt, false)
            } else if (into < clips.nexArrive.animation.ticks) pose(nex, clips.nexArrive, into, false)
            else pose(nex, clips.nexReady, t, true)
            nex.root.rotation.y = towardsHim
            nex.setOpacity(Math.min(1, into / NEX_IN, (nexGoneAt - t) / FADE))
            ground.place(nex, plan.nex.x, plan.nex.feetY)
            shown.push(nex)
            if (spot(summoning, summon, into, plan.nex.x, plan.nex.feetY)) shown.push(summoning)

            if (t >= tauntAt) once('laugh', () => playSound('/sounds/nex-laugh.m4a'))
            const text =
                t >= tauntAt && t < tauntAt + SPEECH
                    ? lines.taunt
                    : t >= castAt && t < castAt + SPEECH * 0.8
                      ? lines.cast
                      : t >= boltAt && t < boltAt + SPEECH
                        ? lines.parting
                        : null
            if (text) say('nex', text, plan.nex.x, plan.nex.feetY, nexHeight)
        }
        if (t >= nexLeavesAt) {
            once('leave', () => playSound('/sounds/nex-leave.m4a'))
            if (spot(leaving, summon, t - nexLeavesAt, plan.nex.x, plan.nex.feetY)) shown.push(leaving)
        }
        if (t >= nexGoneAt) {
            releaseMusic?.()
            finish('nex')
        }

        // Her curse in flight, from her hands to his chest.
        const flown = (t - launchAt) / FLIGHT
        if (flown >= 0 && flown < 1) {
            pose(smoking, smoke, t - launchAt, true)
            const x = plan.nex.x + (h.x - plan.nex.x) * flown
            const y = plan.nex.feetY + (h.feetY - plan.nex.feetY) * flown
            const lift = nexHeight * HANDS + (him.height * CHEST - nexHeight * HANDS) * flown
            ground.place(smoking, x, y, lift)
            shown.push(smoking)
        }
        // The smoke on him, and the puff that hides the swap; the reveal comes with it.
        if (t >= hitAt) {
            once('smoked', () => {
                playSound('/sounds/ram-smoked.m4a')
                strike()
            })
            if (spot(smoked, smokeHit, t - hitAt, h.x, h.feetY)) shown.push(smoked)
            // The game's puff is a solid cloud; a little see-through, and thinning away, it reads as smoke.
            if (spot(puffing, puff, t - hitAt, h.x, h.feetY)) {
                puffing.setOpacity(PUFF_OPACITY * Math.min(1, (puff.animation.ticks - (t - hitAt)) / FADE))
                shown.push(puffing)
            }
        }

        if (t >= nexGoneAt && t >= ramGoneAt) once('clear', () => emit('clear'))
        speeches.value = said
        names.value = named
        render(canvas, shown, view)
        return isFinished('ram') && isFinished('nex')
    })
}
</script>
