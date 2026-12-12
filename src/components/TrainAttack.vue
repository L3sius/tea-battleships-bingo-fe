<template>
    <div v-if="message" class="game-message" :class="{ leaving: messageLeaving }"
        :style="{ left: `${message.x}px`, top: `${message.y}px` }">
        {{ message.text }}
    </div>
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
import '@/assets/gameMessage.css'
import '@/assets/overheadText.css'
import { ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, need, pose } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { boardBounds } from '@/utils/boardBounds'
import { NAME_GAP, overheadX } from '@/utils/overhead'
import { playSound } from '@/utils/sound'
import { planTrain, tiedLine, TRAIN_SIZE } from '@/utils/train'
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

/** clear: the train has passed the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// Complex, tied to the track across the cell like Zanik in Another Slice of H.A.M., hears the train
// coming. It does: the quest's own locomotive (its boiler and cab, assembled from the pieces the quest
// builds it from) pulling a few mine carts thunders along the rails and through the cell (the hit is
// the reveal), flinging him off, and is gone off the far side before the rails fade. The models and
// the sounds are the game's (src/characters/, exported by scripts/export-characters.mjs, and
// scripts/sounds.json), drawn into one full-viewport canvas like the others.

// The timeline, in client ticks (20 ms).
/** The rails, with Complex tied across them, fade in; and fade out once the train's gone. */
const TRACK_IN = 20
const TRACK_OUT = 20
/** His line, as soon as he's there. */
const SPEECH_AT = 15
const SPEECH = 110
/** The approach rumble builds to the moment the train hits him (public/sounds/train-approach.m4a is 3.6s). */
const APPROACH = 180
/** The train sets off no sooner than this, so there's a moment to take in the rails. */
const EARLIEST_STRIKE = APPROACH + TRACK_IN
/** The whistle, a little before the train comes into sight. */
const WHISTLE_BEFORE = 15
/** He's flung off for this long, fading through the second half. */
const FLING = 45
const MESSAGE_AFTER_STRIKE = 20
const MESSAGE = 150

/** How high he lies, on the sleepers, and how high and how far down the line the train throws him, in game units and train lengths. */
const LYING_LIFT = 12
const FLING_HEIGHT = 260
const FLING_SPIN = 0.25

// The train, in the game's units at the game's size, along its own length (z, the front at +512)
// and across it (x): the quest's locomotive (its boiler, banded, with the cab three tiles across behind
// it) and mine carts, made bigger to match it.
const CART_SCALE = 2.6
const CARTS = 3
const TRAIN_PARTS: { key: string; x: number; z: number; scale?: number }[] = [
    { key: 'train-boiler', x: 0, z: 0 },
    { key: 'train-boiler-bands', x: 0, z: 0 },
    { key: 'train-cab-left', x: -128, z: -576 },
    { key: 'train-cab-middle', x: 0, z: -576 },
    { key: 'train-cab-right', x: 128, z: -576 },
    { key: 'train-cab-roof', x: 0, z: -576 },
    ...Array.from({ length: CARTS }, (_, i) => ({ key: 'mine-cart', x: 0, z: -850 - i * 330, scale: CART_SCALE })),
]
/** From its front (the cowcatcher) to the back of the last cart. */
const FRONT = 512
const TRAIN_LENGTH = FRONT + 850 + (CARTS - 1) * 330 + 61 * CART_SCALE
/** The track, a tile of it at a time: its middle, and its edge turned either way round. */
const TILE = 128

const speech = ref<{ x: number; y: number; text: string } | null>(null)
/** Who this is, as their name reads in game. */
const NAME = 'Complex'
/** The name over their head, as the game draws a player's; what they say goes above it. */
const nameTag = ref<{ x: number; y: number; text: string; opacity: number } | null>(null)
const message = ref<{ x: number; y: number; text: string } | null>(null)
const messageLeaving = ref(false)

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // Complex flung off, the train gone, and the rails faded away.
        parts: ['complex', 'train', 'track'],
        stage,
        onSkip: () => {
            speech.value = null
            nameTag.value = null
            message.value = null
            once('clear', () => emit('clear'))
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render }, index] = await Promise.all([import('@/characters/stage'), loadIndex()])
    const complex = need(index.characters['complex'], 'Complex')
    const propModel = (key: string) => loadModel(need(index.props?.[key]?.model, key))
    const [hisModel, partModels, middleModel, edgeModel, clips] = await Promise.all([
        loadModel(complex.model),
        Promise.all(TRAIN_PARTS.map((part) => propModel(part.key))),
        propModel('track-middle'),
        propModel('track-edge'),
        loadAnimationClips(index, { panic: 'panic' }),
    ])
    if (!alive()) return
    const him = track(new Figure(hisModel))

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const size = Math.min(rect.width, rect.height)
    const plan = planTrain({ x: target.x, y: target.y, size }, { width, height }, him.height, TRAIN_LENGTH, props.seed)
    const ground = new ScreenGround(width, height, plan.scale)
    const board = boardBounds(props.targetEl)
    /** The train points down the line the way it goes: its front (+z) towards +x, or -x. */
    const turn = (plan.dir * Math.PI) / 2
    /** Where something `x` across and `z` along the train sits from the train's middle, in world units. */
    const offset = (x: number, z: number) => ({
        x: (x * Math.cos(turn) + z * Math.sin(turn)) * TRAIN_SIZE,
        z: (-x * Math.sin(turn) + z * Math.cos(turn)) * TRAIN_SIZE,
    })

    const train = TRAIN_PARTS.map((part, i) => {
        const figure = track(new Figure(partModels[i]!, { aboveGround: true }))
        figure.root.rotation.y = turn
        figure.root.scale.setScalar(TRAIN_SIZE * (part.scale ?? 1))
        return { figure, at: offset(part.x, part.z) }
    })

    // The rails, laid once from one side of the screen to the other along the cell's row.
    const tilePx = TILE * TRAIN_SIZE * plan.scale
    const rails: Figure[] = []
    for (let x = target.x % tilePx - tilePx; x < width + tilePx; x += tilePx) {
        for (const across of [-TILE, 0, TILE]) {
            const figure = track(new Figure(across === 0 ? middleModel : edgeModel))
            // The edge piece is the same either side of the middle, turned round.
            figure.root.rotation.y = turn + (across > 0 ? Math.PI : 0)
            figure.root.scale.setScalar(TRAIN_SIZE)
            ground.place(figure, x, target.y)
            figure.root.position.z += offset(across, 0).z
            rails.push(figure)
        }
    }

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const strikeAt = Math.max(EARLIEST_STRIKE, plan.strikeTicks)
    const setOffAt = strikeAt - plan.strikeTicks
    const clearAt = setOffAt + plan.clearTicks
    const trainGoneAt = setOffAt + plan.goneTicks
    const view = ground.view()
    const line = tiedLine(props.seed)
    const frontPx = FRONT * TRAIN_SIZE * plan.scale

    animate((t) => {
        const shown: Figure[] = []

        // The rails.
        const railsShown = Math.min(1, t / TRACK_IN, (trainGoneAt + TRACK_OUT - t) / TRACK_OUT)
        if (railsShown > 0) {
            for (const figure of rails) figure.setOpacity(railsShown)
            shown.push(...rails)
        } else finish('track')

        // Complex, tied across them and struggling, until the train sends him flying.
        const flung = (t - strikeAt) / FLING
        if (flung < 1) {
            pose(him, clips.panic, t, true)
            const lift = LYING_LIFT + (flung > 0 ? FLING_HEIGHT * 4 * flung * (1 - flung) : 0)
            const x = target.x + (flung > 0 ? plan.dir * plan.speed * 0.7 * (t - strikeAt) : 0)
            // Lying along the rails: on his back, turned over sideways, his middle on the cell.
            const roll = -plan.dir * (Math.PI / 2) + (flung > 0 ? plan.dir * FLING_SPIN * (t - strikeAt) : 0)
            him.root.rotation.set(0, 0, roll)
            const opacity = Math.min(1, t / TRACK_IN, flung > 0.5 ? 2 * (1 - flung) : 1)
            him.setOpacity(opacity)
            ground.place(him, x - him.height * 0.5 * plan.scale * plan.dir, target.y, lift)
            shown.push(him)
            const talking = t >= SPEECH_AT && t < SPEECH_AT + SPEECH && flung < 0
            const top = target.y - ground.rise(LYING_LIFT + 50) - 6
            // His name rides with him when the train flings him.
            nameTag.value = { x: overheadX(x, NAME, width), y: top - ground.rise(lift - LYING_LIFT), text: NAME, opacity }
            speech.value = talking ? { x: overheadX(target.x, line, width), y: top - NAME_GAP, text: line } : null
        } else {
            speech.value = null
            nameTag.value = null
            finish('complex')
        }

        // The train.
        if (t >= setOffAt && t < trainGoneAt) {
            const frontX = plan.startX + plan.dir * plan.speed * (t - setOffAt)
            const middleX = frontX - plan.dir * frontPx
            for (const part of train) {
                ground.place(part.figure, middleX, target.y)
                part.figure.root.position.x += part.at.x
                part.figure.root.position.z += part.at.z
                shown.push(part.figure)
            }
        }
        if (t >= trainGoneAt) finish('train')

        if (t >= strikeAt - APPROACH) once('approach', () => playSound('/sounds/train-approach.m4a'))
        if (t >= setOffAt - WHISTLE_BEFORE) once('whistle', () => playSound('/sounds/train-whistle.m4a'))
        if (t >= strikeAt) {
            once('strike', () => {
                strike()
                playSound('/sounds/train-hit.m4a')
                playSound('/sounds/train-pass.m4a')
                playSound('/sounds/player-death.m4a')
            })
        }
        if (t >= strikeAt + MESSAGE_AFTER_STRIKE) {
            once('message', () => {
                message.value = { x: (board.left + board.right) / 2, y: Math.max(8, board.top - 10), text: 'Oh dear, you are dead!' }
            })
        }
        if (t >= strikeAt + MESSAGE_AFTER_STRIKE + MESSAGE) {
            once('message-out', () => {
                messageLeaving.value = true
                setTimeout(() => (message.value = null), 600)
            })
        }
        if (t >= clearAt) once('clear', () => emit('clear'))

        render(canvas, shown, view)
        return isFinished('complex') && isFinished('train') && isFinished('track') && t > strikeAt + MESSAGE_AFTER_STRIKE + MESSAGE
    })
}
</script>
