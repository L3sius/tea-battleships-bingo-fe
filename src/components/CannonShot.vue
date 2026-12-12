<template>
    <canvas v-if="staged" ref="canvasEl" class="attack-canvas" aria-hidden="true" />
    <div v-if="nameTag" class="overhead-text overhead-name"
        :style="{ left: `${nameTag.x}px`, top: `${nameTag.y}px`, opacity: nameTag.opacity }">
        {{ nameTag.text }}
    </div>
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
import '@/assets/attackCanvas.css'
import '@/assets/cannonShot.css'
import '@/assets/overheadText.css'
import { ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClip, loadAnimationClips, need, pose, type Clip } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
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
import { boardBounds } from '@/utils/boardBounds'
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

const muzzle = ref<Pos | null>(null)
const speech = ref<{ x: number; y: number; text: string } | null>(null)
/** The name over their head, as the game draws a player's; what they say goes above it. */
const nameTag = ref<{ x: number; y: number; text: string; opacity: number } | null>(null)
const trail = ref<Pos[]>([])

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        parts: ['gunner'],
        stage,
        onSkip: () => {
            speech.value = null
            nameTag.value = null
            muzzle.value = null
            trail.value = []
        },
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render, PITCH }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    const gunner = pickGunner(props.crew, index.members ?? {}, props.seed)
    const ball = need(index.effects['cannonball'], 'the cannonball')
    const [personModel, ballModel, partModels, clips, turnsByCompass, firesByCompass] = await Promise.all([
        loadModel(need(gunner?.model ?? index.characters['deckhand']?.model, 'a gunner')),
        loadModel(ball.model),
        Promise.all(PARTS.map((key) => loadModel(need(index.props?.[key]?.model, key)))),
        loadAnimationClips(index, { idle: 'idle', walk: 'walk', run: 'run', place: 'place' }),
        Promise.all(COMPASS.map((c) => loadAnimationClip(index, `cannon-turn-${c}`))),
        Promise.all(COMPASS.map((c) => loadAnimationClip(index, `cannon-fire-${c}`))),
    ])
    if (!alive()) return

    const person = track(new Figure(personModel))
    const ballFigure = track(new Figure(ballModel))
    const stages = partModels.map((model) => track(new Figure(model)))

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const plan = planCannon(
        { x: target.x, y: target.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        person.height,
        boardBounds(props.targetEl),
    )
    const aim = aimCannon(plan, target, PITCH)
    const ground = new ScreenGround(width, height, plan.scale)
    ballFigure.root.scale.setScalar(plan.ballScale)
    // Set down turned so the barrels' short sweep ends on the cell.
    for (const part of stages) part.root.rotation.y = -aim.offset

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const turnClips = turnsTo(aim.compass).map((c) => turnsByCompass[c]!)
    const fireClip = firesByCompass[aim.compass]!

    const timeline = timelineOf(plan, turnClips, clips.place.animation.ticks, flightTicks(aim))
    const view = ground.view()
    const muzzleAt = groundToScreen(plan, aim.muzzle, PITCH)

    animate((t) => {
        const shown: Figure[] = []

        const man = gunnerAt(t, timeline, plan, clips, person)
        if (man) {
            ground.place(person, man.x, plan.feetY)
            person.root.rotation.y = man.heading
            person.setOpacity(man.opacity)
            shown.push(person)
            const top = plan.feetY - ground.rise(person.height) - 6
            // Only a crew member has a name; the deckhand standing in for a crew with no looks doesn't.
            nameTag.value = gunner ? { x: overheadX(man.x, gunner.name, width), y: top, text: gunner.name, opacity: man.opacity } : null
            const text = lineAt(t, timeline)
            speech.value = text ? { x: overheadX(man.x, text, width), y: top - (gunner ? NAME_GAP : 0), text } : null
        } else if (!isFinished('gunner')) {
            speech.value = null
            nameTag.value = null
            finish('gunner')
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
        if (t >= timeline.landAt) once('strike', strike)

        render(canvas, shown, view)
        return isFinished('gunner') && t >= timeline.landAt
    })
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
        pose(figure, fireClip, t - tl.fireAt, false)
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
            pose(figure, clip, into, false)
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
    const step = (clip: Clip, ticks: number, key: string) => {
        const perStep = clip.animation.ticks / STEPS_PER_CYCLE
        once(`${key}-${Math.floor(ticks / perStep)}`, playFootstep)
    }
    const facing = plan.dir * SIDE_ON

    if (t < tl.runInEnd) {
        pose(person, clips.run, t, true)
        step(clips.run, t, 'in')
        const x = plan.runIn.fromX + (plan.standX - plan.runIn.fromX) * (t / plan.runIn.ticks)
        const opacity = plan.runIn.onScreen ? Math.min(1, t / FADE_IN) : 1
        return { x, heading: facing, opacity }
    }
    if (t < tl.leaveAt) {
        const building = t - tl.buildAt
        if (building >= 0 && building < PARTS.length * PART) {
            // The place animation starts over for every part.
            pose(person, clips.place, (building % PART) * PLACE_RATE, false)
        } else if (t >= tl.packAt) {
            pose(person, clips.place, (t - tl.packAt) * PLACE_RATE, false)
        } else {
            pose(person, clips.idle, t, true)
        }
        return { x: plan.standX, heading: facing, opacity: 1 }
    }
    if (t < tl.leaveEnd) {
        const into = t - tl.leaveAt
        pose(person, clips.walk, into, true)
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
</script>
