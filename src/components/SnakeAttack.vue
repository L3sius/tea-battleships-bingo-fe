<template>
    <canvas v-if="staged" ref="canvasEl" class="attack-canvas" aria-hidden="true" />
    <svg v-if="snakes.length" class="snake-attack" :class="{ leaving }" :width="vw" :height="vh"
        :viewBox="`0 0 ${vw} ${vh}`" aria-hidden="true">
        <defs>
            <pattern v-for="s in snakes" :id="s.patternId" :key="s.patternId" patternUnits="userSpaceOnUse"
                :width="s.tile" :height="s.tile" :patternTransform="s.patternTransform">
                <image :href="s.variant.pattern" x="0" y="0" :width="s.tile" :height="s.tile" />
            </pattern>
        </defs>
        <g v-for="s in snakes" :key="s.id">
            <path class="snake-attack-body" :d="s.d" :fill="`url(#${s.patternId})`" :stroke="s.variant.edge" />
            <image :href="s.variant.head" :width="s.headW" :height="s.headH" :transform="s.headTransform" />
        </g>
    </svg>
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
import '@/assets/snakeAttack.css'
import { ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, need, pose, type Clip } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import { TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { NAME_GAP, overheadX } from '@/utils/overhead'
import { seededRoll } from '@/utils/seeded'
import { charmLine, planCharm, RUN_PACE, type CharmPlan } from '@/utils/snakeCharm'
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

/** clear: the snakes have left the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// Complex runs in from the bottom corner, sits down a couple of cells off and plays his snake flute,
// and the sug snakes come to his tune: they pour in from every other side of the screen and all
// strike the tile at the same instant (the reveal), bite at it a while and fade, and he gets up and
// runs back off. Complex, his flute and its notes are the game's own (src/characters/,
// exported by scripts/export-characters.mjs; the tune in scripts/sounds.json), drawn into a
// full-viewport canvas like the others.
//
// The snakes are the snakes-and-ladders ribbon: a tapered outline filled with the scale texture,
// heads leading, but rebuilt every frame so a travelling side-to-side wave makes them slither. The
// wave dies out near the tile, so every head lands dead-centre.

// Art and edge colours from the snakes-and-ladders repo (src/utils/snakeColors.ts);
// the images here are web-sized copies of public/images/snake_*.png.
const VARIANTS = [
    { head: '/images/snakes/head_green.png', pattern: '/images/snakes/pattern_green.png', edge: '#0b3d1f' },
    { head: '/images/snakes/head_pink.png', pattern: '/images/snakes/pattern_pink.png', edge: '#4a0e42' },
    { head: '/images/snakes/head_blue.png', pattern: '/images/snakes/pattern_blue.png', edge: '#0b2b4a' },
]
const HEAD_ASPECT = 1298 / 1254

const IS_MOBILE = typeof window !== 'undefined' && window.innerWidth < 768

const COUNT = IS_MOBILE ? 6 : 10

// Complex's part, in client ticks (20 ms).
/** He plants his feet before sitting down to play. */
const SETTLE = 6
/** Into his charming (sitting down, raising the flute), when it's at his lips and the tune starts. */
const TUNE_INTO_CHARM = 40
/** Into the tune, when the snakes set off. */
const SNAKES_INTO_TUNE = 15
/** Once the snakes have gone he gets up (his sitting down played backwards, this much faster), and stands a moment. */
const STAND_UP_PACE = 2
const STOOD = 8
const FADE = 15
const SPEECH = 100
const STEPS_PER_CYCLE = 2
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35

// The snakes' part, timed to public/sounds/snake.m4a: 4.67s of slithering while the snakes close
// in, then the damage part until 7.44s. Every head strikes as the damage starts, and they keep
// biting at the tile until it ends.
/** Setting off → every head on the tile at once. */
const APPROACH_MS = 4670
/** Biting stops and the snakes fade out. */
const BITE_END_MS = 7440
const BITE_HZ = 3
/** How far a head pulls back between bites. */
const BITE_DEPTH = IS_MOBILE ? 12 : 18
/** Must match the opacity transition on .snake-attack.leaving. */
const LEAVE_MS = 450
const BODY_SAMPLES = 36
const SLITHER_HZ = 2.2
/** How far from the tile the wave starts fading, so heads converge exactly. */
const SETTLE_DIST = 140

interface Variant {
    head: string
    pattern: string
    edge: string
}

interface SnakeView {
    id: number
    patternId: string
    variant: Variant
    tile: number
    headW: number
    headH: number
    d: string
    patternTransform: string
    headTransform: string
}

interface SnakeRun {
    sx: number
    sy: number
    /** unit vector from spawn towards the tile */
    dx: number
    dy: number
    /** spawn → tile distance */
    dist: number
    length: number
    headW: number
    headH: number
    widthHead: number
    amp: number
    wavelength: number
    phase: number
}

const vw = ref(0)
const vh = ref(0)
const snakes = ref<SnakeView[]>([])
const leaving = ref(false)
const speech = ref<{ x: number; y: number; text: string } | null>(null)
/** Who this is, as their name reads in game. */
const NAME = 'Complex'
/** The name over their head, as the game draws a player's; what they say goes above it. */
const nameTag = ref<{ x: number; y: number; text: string; opacity: number } | null>(null)
let runs: SnakeRun[] = []

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // Complex ran off, and the snakes faded away.
        parts: ['complex', 'snakes'],
        stage,
        onSkip: () => {
            speech.value = null
            nameTag.value = null
            snakes.value = []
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
    const complex = need(index.characters['complex'], 'Complex')
    const [walker, charmer, clips] = await Promise.all([
        loadModel(complex.model),
        loadModel(need(complex.variants?.['snake-charm'], 'Complex with his snake flute')),
        loadAnimationClips(index, {
            idle: 'idle',
            run: 'run',
            charm: 'snake-charm',
            charmLoop: 'snake-charm-loop',
        }),
    ])
    if (!alive()) return
    const him = track(new Figure(walker))
    const charming = track(new Figure(charmer))

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const plan = planCharm(
        { x: target.x, y: target.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        him.height,
        props.seed,
        COUNT,
    )
    const ground = new ScreenGround(width, height, plan.scale)

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return
    vw.value = width
    vh.value = height
    spawn(target.x, target.y, plan)

    const tl = timelineOf(plan, Math.ceil(clips.charm.animation.ticks / STAND_UP_PACE))
    const view = ground.view()
    const line = charmLine(props.seed)
    /** Facing the way from (x, y) to (toX, toY) on the screen, as the ground runs. */
    const facing = (x: number, y: number, toX: number, toY: number) => Math.atan2(toX - x, (toY - y) / Math.sin(PITCH))

    animate((t) => {
        const shown: Figure[] = []

        const man = complexAt(t, tl, plan, clips, him, charming, facing)
        if (man) {
            man.figure.root.rotation.y = man.heading
            man.figure.setOpacity(man.opacity)
            ground.place(man.figure, man.x, man.y)
            shown.push(man.figure)
            const top = man.y - ground.rise(him.height) - 6
            const talking = t >= tl.arriveAt && t < tl.arriveAt + SPEECH
            nameTag.value = { x: overheadX(man.x, NAME, width), y: top, text: NAME, opacity: man.opacity }
            speech.value = talking ? { x: overheadX(man.x, line, width), y: top - NAME_GAP, text: line } : null
        } else {
            speech.value = null
            nameTag.value = null
            finish('complex')
        }

        if (t >= tl.tuneAt) once('tune', () => playSound('/sounds/snake-flute.m4a'))
        if (t >= tl.snakesAt) {
            once('snakes', () => playSound('/sounds/snake.m4a'))
            drawSnakes((t - tl.snakesAt) * TICK_MS)
        }
        if (t >= tl.strikeAt) once('strike', strike)
        if (t >= tl.biteEndAt) once('leaving', () => (leaving.value = true))
        if (t >= tl.snakesGoneAt) {
            once('clear', () => {
                snakes.value = []
                emit('clear')
            })
            finish('snakes')
        }

        render(canvas, shown, view)
        return isFinished('complex') && isFinished('snakes')
    })
}

interface Timeline {
    arriveAt: number
    charmAt: number
    tuneAt: number
    snakesAt: number
    strikeAt: number
    biteEndAt: number
    snakesGoneAt: number
    stopAt: number
    stoodAt: number
    leaveAt: number
    goneAt: number
}

const ticksOf = (ms: number) => Math.round(ms / TICK_MS)

function timelineOf(plan: CharmPlan, standUpTicks: number): Timeline {
    const arriveAt = plan.complex.runTicks
    const charmAt = arriveAt + SETTLE
    const tuneAt = charmAt + TUNE_INTO_CHARM
    const snakesAt = tuneAt + SNAKES_INTO_TUNE
    const biteEndAt = snakesAt + ticksOf(BITE_END_MS)
    const snakesGoneAt = biteEndAt + ticksOf(LEAVE_MS)
    // He plays on until his snakes have gone.
    const stopAt = snakesGoneAt
    const stoodAt = stopAt + standUpTicks
    const leaveAt = stoodAt + STOOD
    return {
        arriveAt,
        charmAt,
        tuneAt,
        snakesAt,
        strikeAt: snakesAt + ticksOf(APPROACH_MS),
        biteEndAt,
        snakesGoneAt,
        stopAt,
        stoodAt,
        leaveAt,
        goneAt: leaveAt + plan.complex.runTicks,
    }
}

/**
 * Where Complex is and what he's doing `t` ticks in: running up from the corner, sitting playing
 * his flute, getting up and running back. Null once he's gone.
 */
function complexAt(
    t: number,
    tl: Timeline,
    plan: CharmPlan,
    clips: Record<'idle' | 'run' | 'charm' | 'charmLoop', Clip>,
    him: Figure,
    charming: Figure,
    facing: (x: number, y: number, toX: number, toY: number) => number,
): { figure: Figure; x: number; y: number; heading: number; opacity: number } | null {
    const c = plan.complex
    const side = plan.dir * SIDE_ON
    const running = (from: { x: number; y: number }, to: { x: number; y: number }, into: number) => {
        pose(him, clips.run, into * RUN_PACE, true)
        const step = Math.floor((into * RUN_PACE) / (clips.run.animation.ticks / STEPS_PER_CYCLE))
        once(`step-${from.x}-${step}`, playFootstep)
        const f = into / c.runTicks
        return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, heading: facing(from.x, from.y, to.x, to.y) }
    }
    const stand = { x: c.x, y: c.feetY }
    if (t < tl.arriveAt) {
        const at = running(c.from, stand, t)
        return { figure: him, ...at, opacity: c.onScreen ? Math.min(1, t / FADE) : 1 }
    }
    if (t < tl.stopAt) {
        const into = t - tl.charmAt
        if (into < 0) {
            pose(him, clips.idle, t, true)
            return { figure: him, ...stand, heading: side, opacity: 1 }
        }
        const intro = clips.charm.animation.ticks
        if (into < intro) pose(charming, clips.charm, into, false)
        else pose(charming, clips.charmLoop, into - intro, true)
        return { figure: charming, ...stand, heading: side, opacity: 1 }
    }
    if (t < tl.stoodAt) {
        const left = clips.charm.animation.ticks - (t - tl.stopAt) * STAND_UP_PACE
        pose(charming, clips.charm, Math.max(0, left), false)
        return { figure: charming, ...stand, heading: side, opacity: 1 }
    }
    if (t < tl.leaveAt) {
        pose(him, clips.idle, t, true)
        return { figure: him, ...stand, heading: side, opacity: 1 }
    }
    if (t < tl.goneAt) {
        const into = t - tl.leaveAt
        const at = running(stand, c.from, into)
        return { figure: him, ...at, opacity: c.onScreen ? Math.min(1, (c.runTicks - into) / FADE) : 1 }
    }
    return null
}

/** Distance along a ray from (x, y) until it's `margin` px outside the viewport. */
function exitDistance(x: number, y: number, ux: number, uy: number, margin: number) {
    const hits: number[] = []
    if (ux > 0) hits.push((vw.value + margin - x) / ux)
    if (ux < 0) hits.push((-margin - x) / ux)
    if (uy > 0) hits.push((vh.value + margin - y) / uy)
    if (uy < 0) hits.push((-margin - y) / uy)
    return Math.min(...hits.filter((t) => t > 0))
}

function spawn(tx: number, ty: number, plan: CharmPlan) {
    const roll = (min: number, max: number, salt: string) => min + seededRoll(props.seed, salt) * (max - min)
    const uid = Math.random().toString(36).slice(2, 8)
    const colourStart = Math.floor(seededRoll(props.seed, 'snake-colour') * VARIANTS.length)
    runs = []
    const views: SnakeView[] = []
    plan.snakeAngles.forEach((angle, i) => {
        const ux = Math.cos(angle)
        const uy = Math.sin(angle)
        const headW = IS_MOBILE ? roll(38, 48, `snake-${i}-head`) : roll(52, 70, `snake-${i}-head`)
        const length = IS_MOBILE ? roll(120, 170, `snake-${i}-length`) : roll(170, 260, `snake-${i}-length`)
        // Start fully off-screen: head plus the whole body beyond the edge.
        const dist = exitDistance(tx, ty, ux, uy, headW + length)
        const run: SnakeRun = {
            sx: tx + ux * dist,
            sy: ty + uy * dist,
            dx: -ux,
            dy: -uy,
            dist,
            length,
            headW,
            headH: headW * HEAD_ASPECT,
            widthHead: headW * 0.55,
            amp: roll(14, 22, `snake-${i}-amp`) * (IS_MOBILE ? 0.7 : 1),
            wavelength: roll(110, 160, `snake-${i}-wave`),
            phase: roll(0, Math.PI * 2, `snake-${i}-phase`),
        }
        runs.push(run)
        const variant = VARIANTS[(colourStart + i) % VARIANTS.length]!
        views.push({
            id: i,
            patternId: `snake-scales-${uid}-${i}`,
            variant,
            tile: run.widthHead * 1.15,
            headW: run.headW,
            headH: run.headH,
            d: '',
            patternTransform: '',
            headTransform: '',
        })
    })
    snakes.value = views
}

/** Accelerates into the strike rather than easing out of it. */
const approach = (u: number) => 0.6 * u + 0.4 * u * u

/** Lays out every snake `t` ms after they set off. */
function drawSnakes(t: number) {
    const u = Math.min(1, t / APPROACH_MS)
    const wave = (2 * Math.PI * SLITHER_HZ * t) / 1000

    runs.forEach((r, i) => {
        const view = snakes.value[i]
        if (!view) return
        // After the strike, each head jabs in and out at the tile on its own beat
        // (eased in over 150ms so none of them jump back at the moment of impact).
        const sinceStrike = t - APPROACH_MS
        const bite =
            sinceStrike > 0
                ? BITE_DEPTH *
                  Math.min(1, sinceStrike / 150) *
                  Math.abs(Math.sin((Math.PI * BITE_HZ * sinceStrike) / 1000 + r.phase))
                : 0
        const head = r.dist * approach(u) - bite
        const nx = -r.dy
        const ny = r.dx

        // Centre line from head (k = 0) back to tail, riding a travelling wave.
        const pts: { x: number; y: number }[] = []
        for (let k = 0; k <= BODY_SAMPLES; k++) {
            const s = head - (r.length * k) / BODY_SAMPLES
            const settle = Math.max(0, Math.min(1, (r.dist - s) / SETTLE_DIST))
            const off = r.amp * settle * Math.sin((2 * Math.PI * s) / r.wavelength + r.phase - wave)
            pts.push({ x: r.sx + r.dx * s + nx * off, y: r.sy + r.dy * s + ny * off })
        }

        // Tapered ribbon around it (thick behind the head, thin at the tail).
        const left: string[] = []
        const right: string[] = []
        for (let k = 0; k <= BODY_SAMPLES; k++) {
            const a = pts[Math.max(0, k - 1)]!
            const b = pts[Math.min(BODY_SAMPLES, k + 1)]!
            const tx = a.x - b.x
            const ty = a.y - b.y
            const len = Math.hypot(tx, ty) || 1
            const half = (3 + (r.widthHead - 3) * Math.pow(1 - k / BODY_SAMPLES, 1.4)) / 2
            const p = pts[k]!
            left.push(`${(p.x - (ty / len) * half).toFixed(1)} ${(p.y + (tx / len) * half).toFixed(1)}`)
            right.push(`${(p.x + (ty / len) * half).toFixed(1)} ${(p.y - (tx / len) * half).toFixed(1)}`)
        }
        const tail = pts[BODY_SAMPLES]!
        view.d = `M ${left.join(' L ')} Q ${tail.x.toFixed(1)} ${tail.y.toFixed(1)} ${right.reverse().join(' L ')} Z`

        // Scales ride along with the body instead of sliding underneath it.
        const angleDeg = (Math.atan2(r.dy, r.dx) * 180) / Math.PI
        view.patternTransform = `translate(${r.sx.toFixed(1)} ${r.sy.toFixed(1)}) rotate(${angleDeg.toFixed(1)}) translate(${head.toFixed(1)} 0)`

        // Faces stay upright (they're faces) with a lean into the travel direction and a wobble.
        const lead = pts[0]!
        const cx = lead.x + r.dx * r.headW * 0.15
        const cy = lead.y + r.dy * r.headW * 0.15
        const tilt = r.dx * 12 + 8 * Math.sin(wave * 0.75 + r.phase)
        view.headTransform = `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${tilt.toFixed(1)}) translate(${(-r.headW / 2).toFixed(1)} ${(-r.headH / 2).toFixed(1)})`
    })
}
</script>
