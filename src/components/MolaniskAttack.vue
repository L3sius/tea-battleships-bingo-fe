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
import { loadAnimationClips, loadNpc, need, pose, type Clip } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
import { boardBounds } from '@/utils/boardBounds'
import {
    bellLine,
    carriedLine,
    collateralLine,
    hitsplats,
    planMolanisk,
    SWARM,
    type MolaniskPlan,
} from '@/utils/molanisk'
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

/** clear: the molanisks have left the tile, so a ship sunk there can be seen going down. */
const emit = defineEmits<{ done: []; burst: []; clear: [] }>()

// Parala, whose attack this is, walks up beside the cell and rings his slayer bell. The molanisks
// that answer it scuttle in from both sides, pick him up and carry him off to the cell, drop him in
// the middle of it and set about it (the first bite is the reveal), and about him: he takes a few hits and
// dies, and they scuttle off. Parala, his bell, the molanisks and their animations are the game's
// own (src/characters/, exported by scripts/export-characters.mjs), drawn into one full-viewport
// canvas like the others; so are the sounds (scripts/sounds.json).

// The timeline, in client ticks (20 ms).
/** He plants his feet before ringing. */
const SETTLE = 8
/** Into the ringing, when the molanisks start to come; each sets off a little after the last. */
const SWARM_INTO_RING = 20
const SWARM_STAGGER = 4
/** How long they take to reach him. */
const SCUTTLE = 50
/** Picking him up, and carrying him to the cell. */
const LIFT = 12
const CARRY = 55
/** Setting him down, and spreading round the cell. */
const DROP = 8
const SPREAD = 20
/** Each molanisk starts biting a little after the last; into its bite, when its jaws land. */
const ATTACK_STAGGER = 8
const BITE = 30
/** After the first bites, when they start on him: a hit every so often, then he dies. */
const HURT_AFTER_ATTACK = 25
const HITS = 3
const HIT_EVERY = 28
const HIT_SHOW = 40
const DIE_AFTER_HITS = 10
/** He lies there a moment, then fades as he would respawning. */
const FADE_AFTER_DEATH = 60
const FADE_OUT = 30
/** After he dies, when the molanisks scuttle off, and how long it takes them. */
const LEAVE_AFTER_DEATH = 30
const LEAVE = 70
const LEAVE_FADE = 20
/** They're off the tile this far into leaving. */
const CLEAR_INTO_LEAVE = 15
const FADE_IN = 15
const SPEECH = 110
const MESSAGE = 150
const STEPS_PER_CYCLE = 2
/** The molanisks' walk is a quick scuttle. */
const SCUTTLE_RATE = 2
/** Turned a little towards the viewer from side-on, like Solo H. */
const SIDE_ON = Math.PI / 2 - 0.35
/** How high they hold him, in game units: about a molanisk's back. */
const CARRY_LIFT = 70
/** How high over him, lying, his line goes, in game units. */
const LYING_SPEECH = 50

interface Pos {
    x: number
    y: number
}

const speech = ref<{ x: number; y: number; text: string } | null>(null)
/** Who this is, as their name reads in game. */
const NAME = 'Parala'
/** The name over their head, as the game draws a player's; what they say goes above it. */
const nameTag = ref<{ x: number; y: number; text: string; opacity: number } | null>(null)
const splats = ref<{ id: number; x: number; y: number; damage: number }[]>([])
const message = ref<{ x: number; y: number; text: string } | null>(null)
const messageLeaving = ref(false)

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        // Parala gone, and the molanisks off the tile and away.
        parts: ['parala', 'swarm'],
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
    const parala = need(index.characters['parala'], 'Parala')
    const [walker, ringer, molaniskNpc, clips] = await Promise.all([
        loadModel(parala.model),
        loadModel(need(parala.variants?.['ring-bell'], 'Parala with his bell')),
        loadNpc(index, 'molanisk'),
        loadAnimationClips(index, {
            idle: 'idle',
            walk: 'walk',
            ring: 'ring-bell',
            panic: 'panic',
            block: 'block',
            die: 'die',
            ready: 'molanisk-ready',
            scuttle: 'molanisk-walk',
            bite: 'molanisk-attack',
        }),
    ])
    if (!alive()) return
    const him = track(new Figure(walker))
    const ringing = track(new Figure(ringer))
    const swarm = Array.from({ length: SWARM }, () =>
        track(new Figure(molaniskNpc.model, { scale: molaniskNpc.scale })),
    )

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const plan = planMolanisk(
        { x: target.x, y: target.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        him.height,
        props.seed,
    )
    const ground = new ScreenGround(width, height, plan.scale)
    const board = boardBounds(props.targetEl)

    const [canvas] = (await openCanvases(width, height)) ?? []
    if (!canvas) return

    const tl = timelineOf(plan, clips.ring.animation.ticks)
    const view = ground.view()
    const damage = hitsplats(props.seed, HITS)
    /** Facing the way from (x, y) to (toX, toY) on the screen, as the ground runs. */
    const facing = (x: number, y: number, toX: number, toY: number) => Math.atan2(toX - x, (toY - y) / Math.sin(PITCH))

    animate((t) => {
        const shown: Figure[] = []

        // Parala.
        const man = paralaAt(t, tl, plan, clips, him, ringing)
        if (man) {
            man.figure.root.rotation.set(0, man.heading, man.lying * -plan.dir * (Math.PI / 2))
            man.figure.setOpacity(man.opacity)
            // Lying, he's centred over the molanisks rather than standing on his feet there.
            const across = man.lying * him.height * 0.5 * plan.scale * plan.dir
            ground.place(man.figure, man.x - across, man.y, man.lift)
            shown.push(man.figure)
            const text = lineAt(t, tl)
            // Lying, his line goes just over him rather than over where his head would be standing.
            const over = him.height * (1 - man.lying) + man.lift + LYING_SPEECH * man.lying
            const top = man.y - ground.rise(over) - 6
            nameTag.value = { x: overheadX(man.x, NAME, width), y: top, text: NAME, opacity: man.opacity }
            speech.value = text ? { x: overheadX(man.x, text, width), y: top - NAME_GAP, text } : null
            splats.value = splatsAt(t, tl, damage, man.x, man.y - ground.rise(him.height * 0.6))
        } else {
            speech.value = null
            nameTag.value = null
            splats.value = []
            finish('parala')
        }

        // The molanisks.
        swarm.forEach((figure, i) => {
            const bug = molaniskAt(t, i, tl, plan, clips, figure, facing)
            if (!bug) return
            figure.root.rotation.y = bug.heading
            figure.setOpacity(bug.opacity)
            ground.place(figure, bug.x, bug.y)
            shown.push(figure)
        })

        soundsAt(t, tl)
        if (t >= tl.strikeAt) once('strike', strike)
        if (t >= tl.dieAt) {
            once('message', () => {
                message.value = { x: (board.left + board.right) / 2, y: Math.max(8, board.top - 10), text: 'Oh dear, you are dead!' }
            })
        }
        if (t >= tl.dieAt + MESSAGE) {
            once('message-out', () => {
                messageLeaving.value = true
                setTimeout(() => (message.value = null), 600)
            })
        }
        if (t >= tl.leaveAt + CLEAR_INTO_LEAVE) once('clear', () => emit('clear'))
        if (t >= tl.goneAt) finish('swarm')

        render(canvas, shown, view)
        return isFinished('parala') && isFinished('swarm')
    })
}

interface Timeline {
    arriveAt: number
    ringAt: number
    swarmAt: number
    liftAt: number
    carryAt: number
    dropAt: number
    attackAt: number
    strikeAt: number
    hurtAt: number
    dieAt: number
    fadeAt: number
    leaveAt: number
    goneAt: number
}

function timelineOf(plan: MolaniskPlan, ringTicks: number): Timeline {
    const arriveAt = plan.parala.walkIn.ticks
    const ringAt = arriveAt + SETTLE
    const swarmAt = ringAt + SWARM_INTO_RING
    // They pick him up once he's done ringing and the last of them is under him.
    const liftAt = Math.max(ringAt + ringTicks, swarmAt + (SWARM - 1) * SWARM_STAGGER + SCUTTLE)
    const carryAt = liftAt + LIFT
    const dropAt = carryAt + CARRY
    const attackAt = dropAt + DROP + SPREAD
    const hurtAt = attackAt + HURT_AFTER_ATTACK
    const dieAt = hurtAt + HITS * HIT_EVERY + DIE_AFTER_HITS
    const leaveAt = dieAt + LEAVE_AFTER_DEATH
    return {
        arriveAt,
        ringAt,
        swarmAt,
        liftAt,
        carryAt,
        dropAt,
        attackAt,
        strikeAt: attackAt + BITE,
        hurtAt,
        dieAt,
        fadeAt: dieAt + FADE_AFTER_DEATH,
        leaveAt,
        goneAt: leaveAt + LEAVE,
    }
}

const ease = (f: number) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f))
const along = (from: Pos, to: Pos, f: number): Pos => ({ x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f })

/** Where Parala's feet are while they carry him, `into` ticks into the carry. */
function carriedAt(plan: MolaniskPlan, into: number): Pos {
    const p = plan.parala
    return along({ x: p.x, y: p.feetY }, p.drop, ease(into / CARRY))
}

/**
 * Where Parala is and what he's doing `t` ticks in: walking up, ringing, carried off flat on his
 * back and flailing, set down, hit, dead. Null once he's faded away.
 */
function paralaAt(
    t: number,
    tl: Timeline,
    plan: MolaniskPlan,
    clips: Record<'idle' | 'walk' | 'ring' | 'panic' | 'block' | 'die', Clip>,
    him: Figure,
    ringing: Figure,
): { figure: Figure; x: number; y: number; lift: number; lying: number; heading: number; opacity: number } | null {
    const p = plan.parala
    const side = plan.dir * SIDE_ON
    const standing = { lift: 0, lying: 0, heading: side, opacity: 1 }
    if (t < tl.arriveAt) {
        pose(him, clips.walk, t, true)
        once(`step-${Math.floor(t / (clips.walk.animation.ticks / STEPS_PER_CYCLE))}`, playFootstep)
        const x = p.walkIn.fromX + (p.x - p.walkIn.fromX) * (t / p.walkIn.ticks)
        const opacity = p.walkIn.onScreen ? Math.min(1, t / FADE_IN) : 1
        return { figure: him, x, y: p.feetY, ...standing, opacity }
    }
    if (t < tl.liftAt) {
        const ringed = t - tl.ringAt
        if (ringed >= 0 && ringed < clips.ring.animation.ticks) {
            pose(ringing, clips.ring, ringed, false)
            return { figure: ringing, x: p.x, y: p.feetY, ...standing }
        }
        pose(him, clips.idle, t, true)
        return { figure: him, x: p.x, y: p.feetY, ...standing }
    }
    if (t < tl.dropAt) {
        // Up onto their backs, then away to the cell, flailing.
        const lifted = ease((t - tl.liftAt) / LIFT)
        const at = carriedAt(plan, Math.max(0, t - tl.carryAt))
        pose(him, clips.panic, t - tl.liftAt, true)
        return { figure: him, x: at.x, y: at.y, lift: CARRY_LIFT * lifted, lying: lifted, heading: 0, opacity: 1 }
    }
    if (t < tl.fadeAt + FADE_OUT) {
        // Dropped on the cell: dazed, then hit, then dead.
        const fallen = 1 - ease((t - tl.dropAt) / DROP)
        const heading = -side
        if (t >= tl.dieAt) pose(him, clips.die, t - tl.dieAt, false)
        else if (t >= tl.hurtAt) pose(him, clips.block, (t - tl.hurtAt) % HIT_EVERY, false)
        else pose(him, clips.idle, t, true)
        const opacity = Math.min(1, (tl.fadeAt + FADE_OUT - t) / FADE_OUT)
        return { figure: him, x: p.drop.x, y: p.drop.y, lift: CARRY_LIFT * fallen, lying: fallen, heading, opacity }
    }
    return null
}

/**
 * Where molanisk `i` is and what it's doing `t` ticks in: scuttling up under Parala, carrying him,
 * spreading round the cell, biting, scuttling off. Null before it comes and once it's gone.
 */
function molaniskAt(
    t: number,
    i: number,
    tl: Timeline,
    plan: MolaniskPlan,
    clips: Record<'ready' | 'scuttle' | 'bite', Clip>,
    figure: Figure,
    facing: (x: number, y: number, toX: number, toY: number) => number,
): { x: number; y: number; heading: number; opacity: number } | null {
    const m = plan.swarm[i]!
    const p = plan.parala
    const setOff = tl.swarmAt + i * SWARM_STAGGER
    const under = (feet: Pos): Pos => ({ x: feet.x + m.under.dx, y: feet.y + m.under.dy })
    const moving = (from: Pos, to: Pos, f: number) => {
        const at = along(from, to, f)
        return { ...at, heading: facing(from.x, from.y, to.x, to.y) }
    }
    if (t < setOff) return null
    if (t < setOff + SCUTTLE) {
        pose(figure, clips.scuttle, (t - setOff) * SCUTTLE_RATE, true)
        return { ...moving(m.from, under({ x: p.x, y: p.feetY }), (t - setOff) / SCUTTLE), opacity: 1 }
    }
    if (t < tl.carryAt) {
        pose(figure, clips.ready, t, true)
        const at = under({ x: p.x, y: p.feetY })
        return { ...at, heading: facing(at.x, at.y, p.drop.x, p.drop.y), opacity: 1 }
    }
    if (t < tl.dropAt) {
        pose(figure, clips.scuttle, t * SCUTTLE_RATE, true)
        const at = under(carriedAt(plan, t - tl.carryAt))
        return { ...at, heading: facing(p.x, p.feetY, p.drop.x, p.drop.y), opacity: 1 }
    }
    const dropped = under(p.drop)
    if (t < tl.attackAt) {
        pose(figure, clips.scuttle, t * SCUTTLE_RATE, true)
        return { ...moving(dropped, m.at, ease((t - tl.dropAt) / (DROP + SPREAD))), opacity: 1 }
    }
    const toCell = facing(m.at.x, m.at.y, plan.cell.x, plan.cell.y)
    if (t < tl.leaveAt) {
        const biting = t - tl.attackAt - i * ATTACK_STAGGER
        if (biting >= 0) pose(figure, clips.bite, biting, true)
        else pose(figure, clips.ready, t, true)
        // One at a time, they turn on Parala too.
        const heading = i === 0 && t >= tl.hurtAt ? facing(m.at.x, m.at.y, p.drop.x, p.drop.y) : toCell
        return { ...m.at, heading, opacity: 1 }
    }
    if (t < tl.goneAt) {
        const into = t - tl.leaveAt
        pose(figure, clips.scuttle, into * SCUTTLE_RATE, true)
        return { ...moving(m.at, m.leave, into / LEAVE), opacity: Math.min(1, (LEAVE - into) / LEAVE_FADE) }
    }
    return null
}

/** The hit splats over Parala `t` ticks in: each for a moment after its hit. */
function splatsAt(t: number, tl: Timeline, damage: number[], x: number, y: number) {
    return damage.flatMap((d, k) => {
        const into = t - tl.hurtAt - k * HIT_EVERY
        // Each lands a little off the last, as the game's do when they stack.
        return into >= 0 && into < HIT_SHOW ? [{ id: k, x: x + (k - 1) * 14, y: y - (k % 2) * 12, damage: d }] : []
    })
}

/** What Parala says `t` ticks in, if anything: as he rings, as they carry him off, as they turn on him. */
function lineAt(t: number, tl: Timeline): string | null {
    if (t >= tl.ringAt && t < tl.ringAt + SPEECH) return bellLine(props.seed)
    if (t >= tl.liftAt && t < Math.min(tl.liftAt + SPEECH, tl.dropAt + 20)) return carriedLine(props.seed)
    if (t >= tl.hurtAt && t < tl.dieAt) return collateralLine(props.seed)
    return null
}

/** The game's sounds, each once as `t` passes its moment. */
function soundsAt(t: number, tl: Timeline) {
    if (t >= tl.ringAt) once('bell', () => playSound('/sounds/molanisk-bell.m4a'))
    for (let i = 0; i < SWARM; i++) {
        if (t >= tl.attackAt + i * ATTACK_STAGGER + BITE)
            once(`bite-${i}`, () => playSound('/sounds/molanisk-attack.m4a'))
    }
    for (let k = 0; k < HITS; k++) {
        if (t >= tl.hurtAt + k * HIT_EVERY) {
            once(`hit-${k}`, () => {
                playSound('/sounds/molanisk-hit.m4a')
                playSound('/sounds/player-hit.m4a')
            })
        }
    }
    if (t >= tl.dieAt) once('death', () => playSound('/sounds/player-death.m4a'))
}
</script>
