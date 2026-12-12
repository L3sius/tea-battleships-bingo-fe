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
    <div v-for="s in splats" :key="s.id" class="hitsplat" :style="{ left: `${s.x}px`, top: `${s.y}px` }">
        {{ s.damage }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/attackCanvas.css'
import '@/assets/gameMessage.css'
import '@/assets/hitsplat.css'
import '@/assets/overheadText.css'
import { ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, loadNpc, need, pose } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { boardBounds } from '@/utils/boardBounds'
import { hitLine, planTrees, strollLine } from '@/utils/draynorTrees'
import { NAME_GAP, overheadX } from '@/utils/overhead'
import { playFootstep, playSound } from '@/utils/sound'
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

/** clear: the trees have gone from the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// Vyturys, who died to a tree in Draynor Manor's garden, strolls up to the cell, where three of
// those trees stand. They lash out at him one after another (the first hit is the reveal) until he
// dies, again. He, the trees, their attack and its sound are the game's own (src/characters/,
// exported by scripts/export-characters.mjs, and scripts/sounds.json), drawn into one
// full-viewport canvas like the others.

// The timeline, in client ticks (20 ms).
/** The trees fade in as he sets off, and out once he's gone. */
const TREES_IN = 25
const TREES_OUT = 25
/** His stroll line comes a little into the walk. */
const STROLL_AT = 10
const SPEECH = 100
/** He stops and looks about before the first tree goes for him. */
const SETTLE = 20
/** One tree's attack after another; into each, when its branches land. */
const HIT_EVERY = 35
const CONTACT = 30
const HIT_SHOW = 40
/** After the last hit he dies, lies a moment, and fades as he would respawning. */
const DIE_AFTER_HITS = 12
const FADE_AFTER_DEATH = 60
const FADE_OUT = 30
const FADE_IN = 15
const MESSAGE = 150
const STEPS_PER_CYCLE = 2
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35

const speech = ref<{ x: number; y: number; text: string } | null>(null)
/** Who this is, as their name reads in game. */
const NAME = 'Vyturys'
/** The name over their head, as the game draws a player's; what they say goes above it. */
const nameTag = ref<{ x: number; y: number; text: string; opacity: number } | null>(null)
const splats = ref<{ id: number; x: number; y: number; damage: number }[]>([])
const message = ref<{ x: number; y: number; text: string } | null>(null)
const messageLeaving = ref(false)

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // Vyturys dead and gone, and the trees faded away.
        parts: ['vyturys', 'trees'],
        stage,
        onSkip: () => {
            speech.value = null
            nameTag.value = null
            splats.value = []
            message.value = null
            once('clear', () => emit('clear'))
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render, PITCH }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    const vyturys = need(index.characters['vyturys'], 'Vyturys')
    const [hisModel, tree, clips] = await Promise.all([
        loadModel(vyturys.model),
        loadNpc(index, 'draynor-tree'),
        loadAnimationClips(index, {
            idle: 'idle',
            walk: 'walk',
            block: 'block',
            die: 'die',
            lash: 'draynor-tree-attack',
        }),
    ])
    if (!alive()) return
    const him = track(new Figure(hisModel))

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const size = Math.min(rect.width, rect.height)
    const plan = planTrees({ x: target.x, y: target.y, size }, { width, height }, him.height, props.seed)
    const ground = new ScreenGround(width, height, plan.scale)
    const board = boardBounds(props.targetEl)
    const trees = plan.trees.map(() => track(new Figure(tree.model, { scale: tree.scale })))

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const v = plan.vyturys
    const arriveAt = v.walkTicks
    const contactAt = plan.hits.map((_, i) => arriveAt + SETTLE + i * HIT_EVERY + CONTACT)
    const dieAt = contactAt[contactAt.length - 1]! + DIE_AFTER_HITS
    const goneAt = dieAt + FADE_AFTER_DEATH + FADE_OUT
    const treesGoneAt = goneAt + TREES_OUT
    const view = ground.view()
    const side = plan.dir * SIDE_ON
    const lines = { stroll: strollLine(props.seed), hit: hitLine(props.seed) }
    /** Facing the way from (x, y) to (toX, toY) on the screen, as the ground runs. */
    const facing = (x: number, y: number, toX: number, toY: number) => Math.atan2(toX - x, (toY - y) / Math.sin(PITCH))

    animate((t) => {
        const shown: Figure[] = []

        // The trees: still, until each in turn lashes out at him.
        const treesShown = Math.min(1, t / TREES_IN, (treesGoneAt - t) / TREES_OUT)
        if (treesShown > 0) {
            trees.forEach((figure, i) => {
                const at = plan.trees[i]!
                const hit = plan.hits.findIndex((h) => h.tree === i)
                const lashing = t - (contactAt[hit]! - CONTACT)
                if (lashing >= 0 && lashing < clips.lash.animation.ticks) {
                    pose(figure, clips.lash, lashing, false)
                    once(`lash-${i}`, () => playSound('/sounds/tree-attack.m4a'))
                } else pose(figure, clips.lash, 0, false)
                figure.root.rotation.y = facing(at.x, at.y, v.x, v.feetY)
                figure.setOpacity(treesShown)
                ground.place(figure, at.x, at.y)
                shown.push(figure)
            })
        } else finish('trees')

        // Vyturys: strolling up, looking about, taking the hits, dying.
        if (t < goneAt) {
            let x = v.x
            if (t < arriveAt) {
                pose(him, clips.walk, t, true)
                once(`step-${Math.floor(t / (clips.walk.animation.ticks / STEPS_PER_CYCLE))}`, playFootstep)
                x = v.fromX + (v.x - v.fromX) * (t / arriveAt)
            } else if (t >= dieAt) pose(him, clips.die, t - dieAt, false)
            else {
                const since = contactAt.filter((at) => at <= t).pop()
                if (since !== undefined && t - since < clips.block.animation.ticks) pose(him, clips.block, t - since, false)
                else pose(him, clips.idle, t, true)
            }
            him.root.rotation.y = side
            const fadingIn = v.onScreen ? Math.min(1, t / FADE_IN) : 1
            const opacity = Math.min(fadingIn, (goneAt - t) / FADE_OUT)
            him.setOpacity(opacity)
            ground.place(him, x, v.feetY)
            shown.push(him)

            const strolling = t >= STROLL_AT && t < STROLL_AT + SPEECH
            const hurt = t >= contactAt[0]! && t < Math.min(contactAt[0]! + SPEECH, dieAt)
            const text = strolling ? lines.stroll : hurt ? lines.hit : null
            const top = v.feetY - ground.rise(him.height) - 6
            nameTag.value = { x: overheadX(x, NAME, width), y: top, text: NAME, opacity }
            speech.value = text ? { x: overheadX(x, text, width), y: top - NAME_GAP, text } : null
            const chest = v.feetY - ground.rise(him.height * 0.6)
            splats.value = plan.hits.flatMap((h, k) => {
                const into = t - contactAt[k]!
                // Each lands a little off the last, as the game's do when they stack.
                return into >= 0 && into < HIT_SHOW ? [{ id: k, x: v.x + (k - 1) * 14, y: chest - (k % 2) * 12, damage: h.damage }] : []
            })
        } else {
            speech.value = null
            nameTag.value = null
            splats.value = []
            finish('vyturys')
        }

        contactAt.forEach((at, k) => {
            if (t >= at) {
                once(`hit-${k}`, () => {
                    if (k === 0) strike()
                    playSound('/sounds/player-hit.m4a')
                })
            }
        })
        if (t >= dieAt) {
            once('die', () => {
                playSound('/sounds/player-death.m4a')
                message.value = { x: (board.left + board.right) / 2, y: Math.max(8, board.top - 10), text: 'Oh dear, you are dead!' }
            })
        }
        if (t >= dieAt + MESSAGE) {
            once('message-out', () => {
                messageLeaving.value = true
                setTimeout(() => (message.value = null), 600)
            })
        }
        if (t >= treesGoneAt) once('clear', () => emit('clear'))

        render(canvas, shown, view)
        return isFinished('vyturys') && isFinished('trees') && t > dieAt + MESSAGE
    })
}
</script>
