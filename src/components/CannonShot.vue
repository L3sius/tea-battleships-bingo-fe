<template>
    <canvas v-if="staged" ref="canvasEl" class="cannon-shot" aria-hidden="true" />
    <div v-if="speech" class="overhead-text" :style="{ left: `${speech.x}px`, top: `${speech.y}px` }">
        {{ speech.text }}
    </div>

    <div v-for="(p, i) in trail" :key="'trail-' + i" class="cannon-fire-trail" :style="trailStyle(p, i)"></div>
    <template v-if="muzzle">
        <div class="cannon-muzzle-flash" :style="{ left: `${muzzle.x}px`, top: `${muzzle.y}px` }"></div>
        <div v-for="(p, i) in SMOKE_PUFFS" :key="'smoke-' + i" class="cannon-smoke-puff" :style="smokeStyle(p)"></div>
    </template>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/cannonShot.css'
import '@/assets/overheadText.css'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimation, loadFramemap, loadIndex, loadModel, type Animation, type Framemap } from '@/characters/files'
import { frameAt, TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import {
    aimCannon,
    ballAt,
    COMPASS,
    flightTicks,
    groundToScreen,
    pickGunner,
    planCannon,
    resultLine,
    setupLine,
    turnsTo,
    type CannonAim,
    type CannonPlan,
} from '@/utils/cannon'
import { playFootstep, playSound } from '@/utils/sound'
import AttackImpact from './AttackImpact.vue'

const props = defineProps<{
    targetEl: HTMLElement
    /** null while the real shot is still in flight over the network */
    result: ShotResult | null
    attackerColor: string
    /** Only known once the fire response has come back; null until then. */
    defenderName: string | null
    /** The firing team's members: one of them mans the cannon. */
    crew: string[]
    /** The shot's animation seed, so every viewer sees the same gunner. */
    seed: number
}>()

const emit = defineEmits<{ done: []; burst: [] }>()

// A member of the firing team runs on, sets up a dwarf multicannon part by part as in the game
// (base, stand, barrels, furnace), sweeps the barrels round onto the cell and fires. The ball flies
// over and lands; then they pack the cannon up and walk off. Each step makes the game's own sound
// (rendered from the cache by scripts/export-sounds.mjs). A member without a tea-hub look can't be
// drawn, so a team with none sends a deckhand. Everything is the game's own models and
// animations (src/characters/, exported by scripts/export-characters.mjs), drawn into one
// full-viewport canvas like Solo H.

const PREFERS_REDUCED_MOTION =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

// The timeline, in client ticks (20 ms).
/** The gunner plants their feet before setting up. */
const SETTLE = 6
/** Each part's place animation plays this much faster than the game's, to keep the build brisk. */
const PLACE_RATE = 1.8
/** One part goes down every this long: one sped-up place animation. */
const PART = 32
/** Into a part, when the gunner's hands reach the ground at the bottom of the crouch. */
const DROP = 16
/** A breath between the last part and the barrels starting to turn. */
const BEFORE_TURN = 6
const BEFORE_FIRE = 4
/** The ball leaves the barrels this far into the fire animation. */
const LAUNCH_INTO_FIRE = 2
/** How long the gunner watches after the impact before packing up. */
const BEFORE_PACK = 30
/** How long each line stays over the gunner's head; the game shows overhead text for 150. */
const SETUP_SPEECH = 110
const RESULT_SPEECH = 130
/** After the ball lands (and the result is known), when the gunner has their say. */
const RESULT_SPEECH_DELAY = 6
const FADE_IN = 15
const FADE_OUT = 40
const STEPS_PER_CYCLE = 2
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35
const PARTS = ['cannon-base', 'cannon-stand', 'cannon-barrels', 'cannon'] as const

// Fixed muzzle smoke puffs, as the old cannon had them.
const SMOKE_PUFFS = [
    { dx: -32, delay: 0, sz: 30 },
    { dx: 26, delay: 55, sz: 26 },
    { dx: -16, delay: 105, sz: 34 },
    { dx: 38, delay: 165, sz: 24 },
    { dx: -6, delay: 215, sz: 28 },
    { dx: 20, delay: 275, sz: 22 },
]
const TRAIL_LENGTH = 9

interface Pos {
    x: number
    y: number
}

const canvasEl = ref<HTMLCanvasElement | null>(null)
const staged = ref(false)
const targetPos = ref<Pos | null>(null)
const burst = ref<ShotResult | null>(null)
const muzzle = ref<Pos | null>(null)
const speech = ref<{ x: number; y: number; text: string } | null>(null)
const trail = ref<Pos[]>([])

interface Clip {
    animation: Animation
    skeleton: Framemap
}

let frame = 0
let startedAt = 0
let landed = false
let impactDone = false
let gunnerGone = false
let disposed = false
const figures: Figure[] = []
const played = new Set<string>()

/** Plays something once per attack, however many frames pass its moment. */
function once(key: string, play: () => void) {
    if (played.has(key)) return
    played.add(key)
    play()
}

onMounted(async () => {
    const rect = props.targetEl.getBoundingClientRect()
    targetPos.value = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    if (PREFERS_REDUCED_MOTION) return skip()
    try {
        await stage(rect)
    } catch {
        // No WebGL, or the models failed to load: the shot still lands, just without the cannon.
        skip()
    }
})

function skip() {
    speech.value = null
    landed = true
    gunnerGone = true
    staged.value = false
    muzzle.value = null
    trail.value = []
    maybeShowBurst()
}

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render, PITCH }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    const gunner = pickGunner(props.crew, index.members ?? {}, props.seed)
    const gunnerModel = gunner?.model ?? index.characters['deckhand']?.model
    const ball = index.effects['cannonball']
    const parts = PARTS.map((key) => index.props?.[key]?.model)
    if (!gunnerModel || !ball || parts.some((p) => !p)) throw new Error('export lacks the cannon')
    const need = (key: string) => {
        const entry = index.animations[key]
        if (!entry) throw new Error(`export lacks ${key}`)
        return entry
    }
    const people = [need('idle'), need('walk'), need('run'), need('place')]
    const turns = COMPASS.map((c) => need(`cannon-turn-${c}`))
    const fires = COMPASS.map((c) => need(`cannon-fire-${c}`))

    const [personModel, ballModel, ...partModels] = await Promise.all([
        loadModel(gunnerModel),
        loadModel(ball.model),
        ...parts.map((p) => loadModel(p!)),
    ])
    const [idleAnim, walkAnim, runAnim, placeAnim] = await Promise.all(people.map((e) => loadAnimation(e.id)))
    const [turnAnims, fireAnims, player, cannonSkeleton] = await Promise.all([
        Promise.all(turns.map((e) => loadAnimation(e.id))),
        Promise.all(fires.map((e) => loadAnimation(e.id))),
        loadFramemap(people[0]!.framemap),
        loadFramemap(turns[0]!.framemap),
    ])
    if (disposed) return

    const make = (model: typeof personModel) => {
        const figure = new Figure(model)
        figures.push(figure)
        return figure
    }
    const person = make(personModel)
    const ballFigure = make(ballModel)
    const stages = partModels.map(make)

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const plan = planCannon(
        { x: target.x, y: target.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        person.height,
        boardEdges(rect),
    )
    const aim = aimCannon(plan, target, PITCH)
    const ground = new ScreenGround(width, height, plan.scale)
    ballFigure.root.scale.setScalar(plan.ballScale)
    // Set down turned so the barrels' short sweep ends on the cell.
    for (const part of stages) part.root.rotation.y = -aim.offset

    staged.value = true
    await nextTick()
    const canvas = canvasEl.value
    if (!canvas || disposed) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)

    const clips = {
        idle: { animation: idleAnim!, skeleton: player },
        walk: { animation: walkAnim!, skeleton: player },
        run: { animation: runAnim!, skeleton: player },
        place: { animation: placeAnim!, skeleton: player },
    } satisfies Record<string, Clip>
    const turnClips = turnsTo(aim.compass).map((c) => ({ animation: turnAnims[c]!, skeleton: cannonSkeleton }))
    const fireClip = { animation: fireAnims[aim.compass]!, skeleton: cannonSkeleton }

    const timeline = timelineOf(plan, turnClips, placeAnim!.ticks, flightTicks(aim))
    const view = ground.view()
    const muzzleAt = groundToScreen(plan, aim.muzzle, PITCH)
    startedAt = performance.now()

    const tick = (now: number) => {
        if (disposed) return
        const t = Math.floor((now - startedAt) / TICK_MS)
        const shown: Figure[] = []

        const man = gunnerAt(t, timeline, plan, clips, person)
        if (man) {
            ground.place(person, man.x, plan.feetY)
            person.root.rotation.y = man.heading
            person.setOpacity(man.opacity)
            shown.push(person)
            const text = lineAt(t, timeline)
            speech.value = text ? { x: man.x, y: plan.feetY - ground.rise(person.height) - 6, text } : null
        } else if (!gunnerGone) {
            speech.value = null
            gunnerGone = true
            maybeDone()
        }

        const cannon = cannonAt(t, timeline, stages, turnClips, fireClip)
        if (cannon) {
            ground.place(cannon, plan.cannonX, plan.feetY)
            shown.push(cannon)
        }

        soundsAt(t, timeline, turnClips)
        if (t >= timeline.fireAt) {
            once('fire', () => {
                muzzle.value = { x: muzzleAt.x, y: muzzleAt.y - ground.rise(ballAt(aim, 0).lift) }
                setTimeout(() => (muzzle.value = null), 1300)
            })
        }

        // The ball in flight, from the muzzle to the cell.
        const flown = (t - timeline.launchAt) / (timeline.landAt - timeline.launchAt)
        if (flown >= 0 && flown < 1) {
            const at = ballFlight(aim, plan, flown, PITCH, ground.rise.bind(ground))
            const centre = ballFigure.centre()
            ground.place(ballFigure, at.groundX, at.groundY, at.lift - centre.y * plan.ballScale)
            shown.push(ballFigure)
            trail.value = [...trail.value, { x: at.x, y: at.y }].slice(-TRAIL_LENGTH)
        } else if (trail.value.length) {
            trail.value = []
        }
        if (t >= timeline.landAt && !landed) {
            landed = true
            maybeShowBurst()
        }

        render(canvas, shown, view)
        if (gunnerGone && t >= timeline.landAt) {
            staged.value = false
            return
        }
        frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
}

/** The left and right edges of the board the target cell is on: every cell beside it in its grid. */
function boardEdges(rect: DOMRect): { left: number; right: number } {
    let left = rect.left
    let right = rect.right
    for (const cell of props.targetEl.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-coord]') ?? []) {
        const r = cell.getBoundingClientRect()
        left = Math.min(left, r.left)
        right = Math.max(right, r.right)
    }
    return { left, right }
}

/** Where the ball is `f` of the way through its flight: the ground under it, its height, and where it shows. */
function ballFlight(aim: CannonAim, plan: CannonPlan, f: number, pitch: number, rise: (units: number) => number) {
    const { ground, lift } = ballAt(aim, f)
    const under = groundToScreen(plan, ground, pitch)
    return { groundX: under.x, groundY: under.y, lift, x: under.x, y: under.y - rise(lift) }
}

interface Timeline {
    runInEnd: number
    buildAt: number
    builtAt: number
    turnAt: number
    fireAt: number
    launchAt: number
    landAt: number
    packAt: number
    packedAt: number
    leaveAt: number
    leaveEnd: number
}

function timelineOf(plan: CannonPlan, turnClips: Clip[], placeTicks: number, flight: number): Timeline {
    const runInEnd = plan.runIn.ticks
    const buildAt = runInEnd + SETTLE
    const builtAt = buildAt + (PARTS.length - 1) * PART + DROP
    const turnAt = builtAt + BEFORE_TURN
    const turning = turnClips.reduce((sum, c) => sum + c.animation.ticks, 0)
    const fireAt = turnAt + turning + BEFORE_FIRE
    const launchAt = fireAt + LAUNCH_INTO_FIRE
    const landAt = launchAt + flight
    const packAt = landAt + BEFORE_PACK
    const leaveAt = packAt + Math.ceil(placeTicks / PLACE_RATE)
    return {
        runInEnd,
        buildAt,
        builtAt,
        turnAt,
        fireAt,
        launchAt,
        landAt,
        packAt,
        packedAt: packAt + DROP,
        leaveAt,
        leaveEnd: leaveAt + plan.walkOut.ticks,
    }
}

/** When the result line went up: once the ball has landed and the result is known. */
let resultSpokenAt: number | null = null

/**
 * What the gunner says `t` ticks in, if anything: a line while the cannon goes up, then one to fit
 * the result. Both come from the shot's seed, so every viewer sees the same.
 */
function lineAt(t: number, tl: Timeline): string | null {
    const setupFrom = tl.buildAt + DROP
    if (t >= setupFrom && t < setupFrom + SETUP_SPEECH) return setupLine(props.seed)
    if (resultSpokenAt === null && props.result && t >= tl.landAt + RESULT_SPEECH_DELAY) resultSpokenAt = t
    if (resultSpokenAt !== null && props.result && t < resultSpokenAt + RESULT_SPEECH)
        return resultLine(props.result, props.seed)
    return null
}

/**
 * The game's cannon sounds, each once as `t` passes its moment: a clunk as each part goes down
 * and again as it's packed up, the whirr of each turn, the shot, and the ball striking.
 */
function soundsAt(t: number, tl: Timeline, turnClips: Clip[]) {
    PARTS.forEach((_, i) => {
        if (t >= tl.buildAt + DROP + i * PART) once(`setup-${i}`, () => playSound('/sounds/cannon-setup.m4a'))
    })
    let turnAt = tl.turnAt
    turnClips.forEach((clip, i) => {
        if (t >= turnAt) once(`turn-${i}`, () => playSound('/sounds/cannon-turn.m4a'))
        turnAt += clip.animation.ticks
    })
    if (t >= tl.fireAt) once('fire-sound', () => playSound('/sounds/cannon-fire.m4a'))
    if (t >= tl.landAt) once('hit-sound', () => playSound('/sounds/cannon-hit.m4a'))
    if (t >= tl.packedAt) once('pack', () => playSound('/sounds/cannon-setup.m4a'))
}

/** Which stage of the cannon shows `t` ticks in, posed; null before the base is down and once it's packed. */
function cannonAt(t: number, tl: Timeline, stages: Figure[], turnClips: Clip[], fireClip: Clip): Figure | null {
    if (t < tl.buildAt + DROP || t >= tl.packedAt) return null
    // Each stage model holds the parts before it, so only the newest shows.
    const placed = Math.min(PARTS.length - 1, Math.floor((t - tl.buildAt - DROP) / PART))
    const figure = stages[placed]!
    if (placed < PARTS.length - 1) {
        figure.show(null, null)
        return figure
    }
    if (t >= tl.fireAt) {
        figure.show(fireClip.animation.frames[frameAt(fireClip.animation, t - tl.fireAt, false)] ?? null, fireClip.skeleton)
        return figure
    }
    // Turning: each clip turns the barrels one compass point clockwise, ending on its own.
    let into = t - tl.turnAt
    if (into < 0 || !turnClips.length) {
        figure.show(null, null)
        return figure
    }
    for (const clip of turnClips) {
        if (into < clip.animation.ticks) {
            figure.show(clip.animation.frames[frameAt(clip.animation, into, false)] ?? null, clip.skeleton)
            return figure
        }
        into -= clip.animation.ticks
    }
    const last = turnClips[turnClips.length - 1]!
    figure.show(last.animation.frames[last.animation.frames.length - 1] ?? null, last.skeleton)
    return figure
}

/** Where the gunner is and what they're doing `t` ticks in; null once they're gone. */
function gunnerAt(
    t: number,
    tl: Timeline,
    plan: CannonPlan,
    clips: Record<'idle' | 'walk' | 'run' | 'place', Clip>,
    person: Figure,
): { x: number; heading: number; opacity: number } | null {
    const pose = (clip: Clip, ticks: number, loop: boolean) =>
        person.show(clip.animation.frames[frameAt(clip.animation, ticks, loop)] ?? null, clip.skeleton)
    const step = (clip: Clip, ticks: number, key: string) => {
        const perStep = clip.animation.ticks / STEPS_PER_CYCLE
        once(`${key}-${Math.floor(ticks / perStep)}`, playFootstep)
    }
    const facing = plan.dir * SIDE_ON

    if (t < tl.runInEnd) {
        pose(clips.run, t, true)
        step(clips.run, t, 'in')
        const x = plan.runIn.fromX + (plan.standX - plan.runIn.fromX) * (t / plan.runIn.ticks)
        const opacity = plan.runIn.onScreen ? Math.min(1, t / FADE_IN) : 1
        return { x, heading: facing, opacity }
    }
    if (t < tl.leaveAt) {
        const building = t - tl.buildAt
        if (building >= 0 && building < PARTS.length * PART) {
            // The place animation starts over for every part.
            pose(clips.place, (building % PART) * PLACE_RATE, false)
        } else if (t >= tl.packAt) {
            pose(clips.place, (t - tl.packAt) * PLACE_RATE, false)
        } else {
            pose(clips.idle, t, true)
        }
        return { x: plan.standX, heading: facing, opacity: 1 }
    }
    if (t < tl.leaveEnd) {
        const into = t - tl.leaveAt
        pose(clips.walk, into, true)
        step(clips.walk, into, 'out')
        const x = plan.standX + (plan.walkOut.toX - plan.standX) * (into / plan.walkOut.ticks)
        const opacity = Math.min(1, (plan.walkOut.ticks - into) / FADE_OUT)
        return { x, heading: -facing, opacity }
    }
    return null
}

function smokeStyle(p: { dx: number; delay: number; sz: number }) {
    if (!muzzle.value) return {}
    return {
        left: `${muzzle.value.x - p.sz / 2}px`,
        top: `${muzzle.value.y - p.sz / 2}px`,
        width: `${p.sz}px`,
        height: `${p.sz}px`,
        animationDelay: `${p.delay}ms`,
        '--dx': `${p.dx}px`,
    }
}

function trailStyle(p: Pos, i: number) {
    const alpha = (i + 1) / trail.value.length
    const sz = 5 + alpha * 9
    return {
        left: `${p.x - sz / 2}px`,
        top: `${p.y - sz / 2}px`,
        width: `${sz}px`,
        height: `${sz}px`,
        background: `rgba(255,${Math.floor(80 + alpha * 90)},${Math.floor(alpha * 30)},${(alpha * 0.72).toFixed(2)})`,
        boxShadow: `0 0 ${Math.floor(sz * 1.8)}px rgba(255,110,20,${(alpha * 0.6).toFixed(2)})`,
    }
}

// Reveal once the ball is on the cell AND the real result is known, whichever is later.
// AttackImpact owns the hit/miss/sunk reveal; the gunner packs up regardless.
watch(() => props.result, maybeShowBurst)

function maybeShowBurst() {
    if (!landed || !props.result || burst.value) return
    burst.value = props.result
    emit('burst')
}

function onImpactDone() {
    impactDone = true
    maybeDone()
}

// The reveal finishes before the gunner has packed up and left, so wait for both.
function maybeDone() {
    if (impactDone && gunnerGone) emit('done')
}

onUnmounted(() => {
    disposed = true
    cancelAnimationFrame(frame)
    for (const figure of figures) figure.dispose()
})
</script>
