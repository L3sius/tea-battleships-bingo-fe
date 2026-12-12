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
import { loadAnimationClips, need, pose } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { loadGuide } from '@/tour/guide'
import { NAME_GAP, overheadX } from '@/utils/overhead'
import { DROP_AT, DROP_LINE_BEFORE, FALL, GREET_AT, lineTicks, planSled, SLED_LINES, sledAt, type SledLine } from '@/utils/sled'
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

/** clear: the present has gone from the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// Earl Grey, the tour's guide, in his Santa hat, sledging across the sky (the game's sled from Troll
// Romance, which has no reindeer, so it just flies). Over the cell he drops a present, which lands
// for the reveal; then he loses control, comes down past the board and crashes. He speaks in the
// tour's voice (public/voice/sled/, cut from tools/voice). He is the tour's model
// (public/guide/); the sled, its poses, the present and the sounds are the game's own
// (src/characters/, scripts/export-characters.mjs, and scripts/sounds.json).

// The timeline, in client ticks (20 ms); the flight's is in utils/sled.ts.
/** The present sits on the tile this long after it lands, then fades. */
const PRESENT_STAYS = 150
/** He lies in the wreck a moment before getting up. */
const CRASH_HOLD = 45
/** Into the crash, when he admits it. */
const STEER_INTO_CRASH = 30
/** After his last line, he fades out. */
const FADE_AFTER_LINE = 10
const FADE = 25
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35
/** He bobs a few pixels as he flies. */
const BOB_PX = 4
const BOB_TICKS = 40
/** The present spins as it falls, this many turns. */
const SPIN = 1.25
/** His head, sitting on the sled, against his standing height. */
const SEATED = 0.8

const speech = ref<{ x: number; y: number; text: string } | null>(null)
/** Who this is, as their name reads in game. */
const NAME = 'Earl Grey'
/** The name over their head, as the game draws a player's; what they say goes above it. */
const nameTag = ref<{ x: number; y: number; text: string; opacity: number } | null>(null)

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // Earl Grey gone, and the present faded from the tile.
        parts: ['earl', 'present'],
        stage,
        onSkip: () => {
            speech.value = null
            nameTag.value = null
            once('clear', () => emit('clear'))
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index, guide] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
        loadGuide(),
    ])
    const [sledModel, presentModel, clips] = await Promise.all([
        loadModel(need(index.items?.sled, 'the sled').model),
        loadModel(need(index.props?.present, 'the present').model),
        loadAnimationClips(index, {
            flying: 'sled-flying',
            crash: 'sled-crash',
            getup: 'sled-getup',
            ready: 'sled-ready',
        }),
    ])
    if (!alive()) return
    // He rides the sled by both being drawn in the same pose: it's an item he'd wear, not part of him.
    const earl = track(new Figure(guide.model))
    const sled = track(new Figure(sledModel))
    const present = track(new Figure(presentModel))

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const size = Math.min(rect.width, rect.height)
    const plan = planSled({ x: target.x, y: target.y, size }, { width, height }, earl.height, props.seed)
    const ground = new ScreenGround(width, height, plan.scale)
    present.root.scale.setScalar(plan.presentPx / (present.height * plan.scale))

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const landAt = DROP_AT + FALL
    const presentGoneAt = landAt + PRESENT_STAYS + FADE
    const getupAt = plan.crashAt + CRASH_HOLD
    const steerAt = plan.crashAt + STEER_INTO_CRASH
    const leaveAt = steerAt + lineTicks('steer') + FADE_AFTER_LINE
    const goneAt = leaveAt + FADE
    const dropLineAt = DROP_AT - DROP_LINE_BEFORE
    const lines: [SledLine, number][] = [
        ['ho-ho-ho', GREET_AT],
        [plan.dropLine, dropLineAt],
        ['whee', plan.swoopAt],
        ['steer', steerAt],
    ]
    const heading = plan.dir * SIDE_ON
    const view = ground.view()
    // Where the present leaves the sled, and lands: sitting on the cell.
    const releaseY = plan.skyY - ground.rise(earl.height * 0.25)
    const restY = target.y + size * 0.25

    animate((t) => {
        const shown: Figure[] = []

        // Earl Grey: flying, coming down, crashing, getting up, gone.
        let said: { x: number; y: number; text: string } | null = null
        let named: typeof nameTag.value = null
        if (t < goneAt) {
            const at = sledAt(plan, t)
            const y = t < plan.swoopAt ? at.y + Math.sin((t / BOB_TICKS) * Math.PI * 2) * BOB_PX : at.y
            const top = y - ground.rise(earl.height * SEATED) - 6
            // In flight what's over his head rides with him, in from off screen; once he's down it's kept on screen.
            const over = (text: string) => (t < plan.crashAt ? at.x : overheadX(at.x, text, width))
            named = { x: over(NAME), y: top, text: NAME, opacity: Math.min(1, (goneAt - t) / FADE) }
            for (const figure of [earl, sled]) {
                if (t < plan.crashAt) pose(figure, clips.flying, t, true)
                else if (t < getupAt) pose(figure, clips.crash, t - plan.crashAt, false)
                else if (t < getupAt + clips.getup.animation.ticks) pose(figure, clips.getup, t - getupAt, false)
                else pose(figure, clips.ready, t, true)
                figure.root.rotation.y = heading
                figure.setOpacity(Math.min(1, (goneAt - t) / FADE))
                ground.place(figure, at.x, y)
                shown.push(figure)
            }
            for (const [line, from] of lines) {
                if (t < from) continue
                once(`say-${line}`, () => playSound(`/voice/sled/${line}.ogg`))
                if (t < from + lineTicks(line)) {
                    const text = SLED_LINES[line].text
                    said = { x: over(text), y: top - NAME_GAP, text }
                }
            }
        } else finish('earl')
        speech.value = said
        nameTag.value = named
        if (t >= 0) once('ride', () => playSound('/sounds/sled-ride.m4a'))
        if (t >= plan.crashAt) once('crash', () => playSound('/sounds/sled-crash.m4a'))

        // The present: falling from the sled, forward onto the cell, spinning; then sitting there.
        if (t >= DROP_AT && t < presentGoneAt) {
            const k = Math.min(1, (t - DROP_AT) / FALL)
            const x = plan.releaseX + (target.x - plan.releaseX) * k
            const y = releaseY + (restY - releaseY) * k * k
            present.root.rotation.y = k * SPIN * Math.PI * 2
            present.setOpacity(Math.min(1, (presentGoneAt - t) / FADE))
            ground.place(present, x, y)
            shown.push(present)
        }
        if (t >= landAt) {
            once('land', () => {
                playSound('/sounds/present-unwrap.m4a')
                strike()
            })
        }
        if (t >= presentGoneAt) {
            finish('present')
            once('clear', () => emit('clear'))
        }

        render(canvas, shown, view)
        return isFinished('earl') && isFinished('present')
    })
}
</script>
