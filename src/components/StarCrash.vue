<template>
    <div v-if="message" class="star-sighted" :class="{ leaving: messageLeaving }"
        :style="{ left: `${message.x}px`, top: `${message.y}px` }">
        {{ message.text }}
    </div>
    <div v-if="shadow" class="star-shadow" :style="shadowStyle"></div>
    <div v-for="(p, i) in trail" :key="'trail-' + i" class="star-trail" :style="trailStyle(p, i)"></div>
    <canvas v-if="staged" ref="canvasEl" class="attack-canvas" aria-hidden="true" />
    <div v-for="s in speech" :key="s.who" class="overhead-text" :style="{ left: `${s.x}px`, top: `${s.y}px` }">
        {{ s.text }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/attackCanvas.css'
import '@/assets/starCrash.css'
import '@/assets/overheadText.css'
import { computed, ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, need, pose, type Clip } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { seededRoll } from '@/utils/seeded'
import { playFootstep, playSound } from '@/utils/sound'
import {
    FALL_TICKS,
    incomingLine,
    miningLine,
    planStar,
    sightedMessage,
    SPOTS,
    starAt,
    starResultLine,
    type Prospector,
    type StarPlan,
} from '@/utils/star'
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

/** clear: the star has gone from the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// The game announces a shooting star heading for the cell. Three prospectors run up and wait
// while it comes down on a slant with a burning trail, crashes in a cloud of dust (the reveal),
// and they mine it until it crumbles away, cheer and wander off. The star, its landing and
// crumbling, the prospectors and their mining are the game's own models and animations
// (src/characters/, exported by scripts/export-characters.mjs), drawn into one full-viewport
// canvas like Solo H; the sounds are the game's own too (scripts/sounds.json).

// The timeline, in client ticks (20 ms).
/** Each prospector sets off this long after the one before. */
const RUN_STAGGER = 10
/** Long enough to read the message before the star shows. */
const FALL_AT = 60
/** The game's landing animation starts with the star's last drop; it touches down this far in. */
const CONTACT = 9
/** The prospectors start mining once the dust has gone up. */
const MINE_AFTER_LANDING = 30
const MINE_TICKS = 200
/** Each prospector's swings are this far behind the one before, so the picks don't strike as one. */
const SWING_STAGGER = 18
/** Into the mining animation, when the pick strikes. */
const STRIKE = 26
/** Into the game's crumbling animation, when the star sinks; the rest is its dust settling. */
const SINK = 26
const CRUMBLE_TICKS = 90
const INCOMING_SPEECH_AT = FALL_AT + 15
const SPEECH = 110
const RESULT_SPEECH_AFTER = 30
const RESULT_SPEECH = 130
const MINING_SPEECH_AFTER = 170
/** The game message stays up until the dust has risen. */
const MESSAGE_AFTER_LANDING = 50
const FADE_IN = 15
const FADE_OUT = 40
const STEPS_PER_CYCLE = 2
const SPIN_PER_TICK = 0.05
const TRAIL_LENGTH = 22

interface Pos {
    x: number
    y: number
}

const message = ref<{ x: number; y: number; text: string } | null>(null)
const messageLeaving = ref(false)
const shadow = ref<{ x: number; y: number; size: number; opacity: number } | null>(null)
const speech = ref<{ who: number; x: number; y: number; text: string }[]>([])
const trail = ref<Pos[]>([])

let resultSpokenAt: number | null = null

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // The crew leaving, and the star gone from the tile.
        parts: ['crew', 'star'],
        stage,
        onSkip: () => {
            message.value = null
            speech.value = []
            trail.value = []
            shadow.value = null
            clearTile()
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

/** The game message, over the middle of the board the cell is on. */
function showMessage(rect: DOMRect) {
    let top = rect.top
    let left = rect.left
    let right = rect.right
    for (const cell of props.targetEl.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-coord]') ?? []) {
        const r = cell.getBoundingClientRect()
        top = Math.min(top, r.top)
        left = Math.min(left, r.left)
        right = Math.max(right, r.right)
    }
    const coord = props.targetEl.dataset.coord ?? ''
    message.value = { x: (left + right) / 2, y: Math.max(8, top - 10), text: sightedMessage(coord) }
}

async function stage(rect: DOMRect) {
    showMessage(rect)
    const [{ Figure, ScreenGround, render, PITCH }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    const [fallingStar, landingStar, crewMeshes, clips] = await Promise.all([
        loadModel(need(index.props?.['star']?.model, 'the star')),
        loadModel(need(index.props?.['star-landing']?.model, 'the landed star')),
        Promise.all(
            SPOTS.map((_, i) => loadModel(need(index.characters[`prospector-${i + 1}`]?.model, 'the prospectors'))),
        ),
        loadAnimationClips(index, {
            idle: 'idle',
            walk: 'walk',
            run: 'run',
            mine: 'mine',
            cheer: 'cheer',
            impact: 'star-impact',
            crumble: 'star-despawn',
        }),
    ])
    if (!alive()) return

    const falling = track(new Figure(fallingStar))
    const landing = track(new Figure(landingStar))
    // Which of the three looks stands where: the seed's pick, so not always the same one in front.
    const turn = Math.floor(seededRoll(props.seed, 'star-crew') * SPOTS.length)
    const crew = SPOTS.map((_, i) => track(new Figure(crewMeshes[(i + turn) % SPOTS.length]!)))

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const plan = planStar(
        { x: target.x, y: target.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        crew[0]!.height,
        PITCH,
        props.seed,
    )
    const ground = new ScreenGround(width, height, plan.scale)

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const { impact, crumble } = clips
    const timeline = timelineOf(clips.cheer.animation.ticks)
    const view = ground.view()

    animate((t) => {
        const shown: Figure[] = []

        const lines: typeof speech.value = []
        let anyone = false
        plan.prospectors.forEach((p, i) => {
            const figure = crew[i]!
            const at = prospectorAt(t, i, timeline, p, clips, figure)
            if (!at) return
            anyone = true
            ground.place(figure, at.x, p.feetY)
            figure.root.rotation.y = at.heading
            figure.setOpacity(at.opacity)
            shown.push(figure)
            const text = lineAt(t, i, timeline)
            if (text) lines.push({ who: i, x: at.x, y: p.feetY - ground.rise(figure.height) - 6, text })
        })
        speech.value = lines
        if (!anyone && t >= timeline.leaveAt) finish('crew')

        const star = starFigureAt(t, timeline, plan, falling, landing, impact, crumble, ground.rise.bind(ground))
        if (star) {
            ground.place(star.figure, star.x, star.y, star.lift)
            shown.push(star.figure)
        }
        if (t >= timeline.goneAt) clearTile()

        soundsAt(t, timeline)
        if (t >= timeline.landAt) once('strike', strike)
        if (t >= timeline.landAt + MESSAGE_AFTER_LANDING) {
            once('message-out', () => {
                messageLeaving.value = true
                setTimeout(() => (message.value = null), 600)
            })
        }

        render(canvas, shown, view)
        return isFinished('crew') && isFinished('star')
    })
}

interface Timeline {
    fallAt: number
    landAt: number
    mineAt: number
    crumbleAt: number
    goneAt: number
    cheerAt: number
    leaveAt: number
}

function timelineOf(cheerTicks: number): Timeline {
    const landAt = FALL_AT + FALL_TICKS
    const mineAt = landAt + MINE_AFTER_LANDING
    const crumbleAt = mineAt + MINE_TICKS
    const cheerAt = crumbleAt + SINK
    return {
        fallAt: FALL_AT,
        landAt,
        mineAt,
        crumbleAt,
        goneAt: crumbleAt + CRUMBLE_TICKS,
        cheerAt,
        leaveAt: cheerAt + cheerTicks,
    }
}

/**
 * Which star shows `t` ticks in and where: the falling rock until it lands, then the game's landing
 * (from the moment it touches down), the landed rock, and its crumbling. Null before and after.
 */
function starFigureAt(
    t: number,
    tl: Timeline,
    plan: StarPlan,
    falling: Figure,
    landing: Figure,
    impact: Clip,
    crumble: Clip,
    rise: (units: number) => number,
): { figure: Figure; x: number; y: number; lift: number } | null {
    const spin = (Math.min(t, tl.landAt) - tl.fallAt) * SPIN_PER_TICK
    if (t < tl.fallAt || t >= tl.goneAt) {
        if (shadow.value) shadow.value = null
        if (trail.value.length) trail.value = []
        return null
    }
    if (t < tl.landAt) {
        const f = (t - tl.fallAt) / FALL_TICKS
        const at = starAt(plan, f)
        const x = plan.x + at.east * plan.scale
        falling.root.rotation.y = spin
        falling.show(null, null)
        const centre = falling.centre()
        trail.value = [...trail.value, { x, y: plan.y - rise(at.lift + centre.y) }].slice(-TRAIL_LENGTH)
        shadow.value = { x: plan.x, y: plan.y, size: 240 * plan.scale, opacity: Math.min(0.6, f) }
        return { figure: falling, x, y: plan.y, lift: at.lift }
    }
    if (trail.value.length) trail.value = []
    if (shadow.value) shadow.value = null
    landing.root.rotation.y = spin
    const clip = t >= tl.crumbleAt ? crumble : impact
    const into = t >= tl.crumbleAt ? t - tl.crumbleAt : t - tl.landAt + CONTACT
    pose(landing, clip, into, false)
    return { figure: landing, x: plan.x, y: plan.y, lift: 0 }
}

/** What prospector `who` says `t` ticks in, if anything: one each, the same for every viewer. */
function lineAt(t: number, who: number, tl: Timeline): string | null {
    if (who === 0) return t >= INCOMING_SPEECH_AT && t < INCOMING_SPEECH_AT + SPEECH ? incomingLine(props.seed) : null
    if (who === 1) {
        if (resultSpokenAt === null && props.result && t >= tl.landAt + RESULT_SPEECH_AFTER) resultSpokenAt = t
        if (resultSpokenAt !== null && props.result && t < resultSpokenAt + RESULT_SPEECH)
            return starResultLine(props.result, props.seed)
        return null
    }
    const from = tl.landAt + MINING_SPEECH_AFTER
    return t >= from && t < from + SPEECH ? miningLine(props.seed) : null
}

/** The game's star sounds, each once as `t` passes its moment, and a pick striking on every swing. */
function soundsAt(t: number, tl: Timeline) {
    if (t >= tl.fallAt) once('fall', () => playSound('/sounds/star-fall.m4a'))
    if (t >= tl.landAt) once('land', () => playSound('/sounds/star-land.m4a'))
    if (t >= tl.crumbleAt) once('crumble', () => playSound('/sounds/star-despawn.m4a'))
}

/** Where prospector `who` is and what they're doing `t` ticks in; null before they set off and once they've gone. */
function prospectorAt(
    t: number,
    who: number,
    tl: Timeline,
    p: Prospector,
    clips: Record<'idle' | 'walk' | 'run' | 'mine' | 'cheer', Clip>,
    figure: Figure,
): { x: number; heading: number; opacity: number } | null {
    const step = (clip: Clip, ticks: number, key: string) => {
        const perStep = clip.animation.ticks / STEPS_PER_CYCLE
        once(`${key}-${who}-${Math.floor(ticks / perStep)}`, playFootstep)
    }
    const running = p.dir * (Math.PI / 2 - 0.35)
    const setOff = who * RUN_STAGGER
    const arrive = setOff + p.runIn.ticks

    if (t < setOff) return null
    if (t < arrive) {
        const into = t - setOff
        pose(figure, clips.run, into, true)
        step(clips.run, into, 'in')
        const x = p.runIn.fromX + (p.x - p.runIn.fromX) * (into / p.runIn.ticks)
        const opacity = p.runIn.onScreen ? Math.min(1, into / FADE_IN) : 1
        return { x, heading: running, opacity }
    }
    if (t < tl.leaveAt) {
        const swinging = t - tl.mineAt - who * SWING_STAGGER
        if (swinging >= 0 && t < tl.crumbleAt) {
            pose(figure, clips.mine, swinging, true)
            const swing = Math.floor((swinging - STRIKE) / clips.mine.animation.ticks)
            if (swinging >= STRIKE)
                once(`strike-${who}-${swing}`, () => playSound(`/sounds/star-mine-${(swing % 2) + 1}.m4a`))
        } else if (t >= tl.cheerAt) {
            pose(figure, clips.cheer, t - tl.cheerAt, false)
        } else {
            pose(figure, clips.idle, t, true)
        }
        return { x: p.x, heading: p.heading, opacity: 1 }
    }
    const into = t - tl.leaveAt
    if (into < p.walkOut.ticks) {
        pose(figure, clips.walk, into, true)
        step(clips.walk, into, 'out')
        const x = p.x + (p.walkOut.toX - p.x) * (into / p.walkOut.ticks)
        const opacity = Math.min(1, (p.walkOut.ticks - into) / FADE_OUT)
        return { x, heading: -running, opacity }
    }
    return null
}

const shadowStyle = computed(() => {
    const s = shadow.value
    if (!s) return {}
    return {
        left: `${s.x - s.size / 2}px`,
        top: `${s.y - s.size * 0.2}px`,
        width: `${s.size}px`,
        height: `${s.size * 0.4}px`,
        opacity: s.opacity,
    }
})

function trailStyle(p: Pos, i: number) {
    const alpha = (i + 1) / trail.value.length
    const sz = 8 + alpha * 26
    return {
        left: `${p.x - sz / 2}px`,
        top: `${p.y - sz / 2}px`,
        width: `${sz}px`,
        height: `${sz}px`,
        background: `rgba(255,${Math.floor(150 + alpha * 100)},${Math.floor(60 + alpha * 160)},${(alpha * 0.8).toFixed(2)})`,
        boxShadow: `0 0 ${Math.floor(sz * 1.6)}px rgba(255,170,60,${(alpha * 0.7).toFixed(2)})`,
    }
}

/** The star has gone from the tile, so the board can show what's under it. */
function clearTile() {
    if (isFinished('star')) return
    emit('clear')
    finish('star')
}
</script>
