<template>
    <canvas v-if="staged" ref="glowEl" class="god-spells-glow" aria-hidden="true" />
    <canvas v-if="staged" ref="canvasEl" class="god-spells" aria-hidden="true" />
    <div v-for="s in speech" :key="s.who" class="overhead-text" :style="{ left: `${s.x}px`, top: `${s.y}px` }">
        {{ s.text }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/godSpells.css'
import '@/assets/overheadText.css'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ShotResult } from '@/api/types'
import {
    loadAnimation,
    loadFramemap,
    loadIndex,
    loadModel,
    type Animation,
    type Framemap,
} from '@/characters/files'
import { frameAt, groundCrossing, TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import { castLine, exchange, GODS, planGodSpells, type God } from '@/utils/godSpells'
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

const emit = defineEmits<{ done: []; burst: [] }>()

// Three wizards, one for each god of the Mage Arena, teleport in round the cell and cast their
// god spells on it in turn: Saradomin Strike, Claws of Guthix, Flames of Zamorak. Zamorak's flames
// are the reveal. They bicker about the result, then teleport out. The wizards, their robes, the
// spells and the teleports are the game's own models and animations (src/characters/, exported by
// scripts/export-characters.mjs), drawn into one full-viewport canvas like Solo H; the sounds are
// the game's own too (scripts/sounds.json).

const PREFERS_REDUCED_MOTION =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

// The timeline, in client ticks (20 ms).
/** Each wizard teleports in, and later out, this long after the one before. */
const TELEPORT_STAGGER = 15
/** How high a teleport's swirl is drawn, in game units: round the wizard's middle, not their feet. */
const TELEPORT_LIFT = 85
/** When Saradomin starts casting, once everyone has arrived; the others follow a beat apart. */
const FIRST_CAST = 100
const CAST_STAGGER = 45
/** Into the cast, when the spell shows on the cell. */
const SPELL_DELAY = 20
/** Into Zamorak's flames, when the result is revealed. */
const REVEAL_INTO_FLAMES = 6
const CAST_SPEECH = 80
/** After the reveal (and the result is known), when the bickering starts, and each line after the last. */
const BANTER_AFTER = 40
const BANTER_STEP = 70
const BANTER_SPEECH = 100
/** After the last line goes up, when they start to leave. */
const LEAVE_AFTER_BANTER = 60
/** If the result still isn't known this long after the reveal was due, they leave without a word. */
const GIVE_UP = 300

const SPELLS: Record<God, string> = {
    saradomin: 'saradomin-strike',
    guthix: 'claws-of-guthix',
    zamorak: 'flames-of-zamorak',
}
const TELEPORTS: Record<God, string> = {
    saradomin: 'teleport-blue',
    guthix: 'teleport-green',
    zamorak: 'teleport-red',
}

interface Pos {
    x: number
    y: number
}

const canvasEl = ref<HTMLCanvasElement | null>(null)
/** The teleports' swirls, drawn apart and blurred into a glow under everything else. */
const glowEl = ref<HTMLCanvasElement | null>(null)
const staged = ref(false)
const targetPos = ref<Pos | null>(null)
const burst = ref<ShotResult | null>(null)
const speech = ref<{ who: number; x: number; y: number; text: string }[]>([])

interface Clip {
    animation: Animation
    skeleton: Framemap
}

/** A spell or teleport effect: its own model, posed by its own animation. */
interface Effect extends Clip {
    figure: Figure
}

let frame = 0
let startedAt = 0
let revealed = false
let impactDone = false
let wizardsGone = false
let disposed = false
/** When the bickering started: once the reveal is due and the result is known. */
let banterAt: number | null = null
const figures: Figure[] = []
const played = new Set<string>()

/** Does something once per attack, however many frames pass its moment. */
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
        // No WebGL, or the models failed to load: the shot still lands, just without the wizards.
        skip()
    }
})

function skip() {
    speech.value = []
    staged.value = false
    revealed = true
    wizardsGone = true
    maybeShowBurst()
}

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render, PITCH }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    function need<T>(value: T | null | undefined, what: string): T {
        if (!value) throw new Error(`export lacks ${what}`)
        return value
    }
    const people = ['staff-idle', 'god-cast', 'teleport-in', 'teleport-out'].map((key) =>
        need(index.animations[key], key),
    )
    const [idleAnim, castAnim, arriveAnim, leaveAnim] = await Promise.all(people.map((e) => loadAnimation(e.id)))
    const player = await loadFramemap(people[0]!.framemap)
    const wizardModels = await Promise.all(
        GODS.map((god) => loadModel(need(index.characters[`${god}-wizard`]?.model, `the ${god} wizard`))),
    )
    /** A spell strikes the cell (centred on where it meets the ground, nothing shown under it); a teleport glows. */
    const loadEffect = async (key: string, kind: 'spell' | 'glowing spell' | 'teleport'): Promise<Effect> => {
        const entry = need(index.effects[key], key)
        const animation = need(entry.animation, `${key}'s animation`)
        const [model, anim, skeleton] = await Promise.all([
            loadModel(entry.model),
            loadAnimation(animation.id),
            loadFramemap(animation.framemap),
        ])
        const spell = kind !== 'teleport'
        const figure = new Figure(model, {
            scale: entry.scale,
            effect: true,
            glow: kind !== 'spell',
            aboveGround: spell,
        })
        if (spell) figure.centreOn(groundCrossing(model, skeleton, anim.frames))
        figures.push(figure)
        return { figure, animation: anim, skeleton }
    }
    // The bolt is light; the claws and the flames are solid enough as they are.
    const spells = await Promise.all(
        GODS.map((god) => loadEffect(SPELLS[god], god === 'saradomin' ? 'glowing spell' : 'spell')),
    )
    const arrivals = await Promise.all(GODS.map(() => loadEffect('teleport-in', 'teleport')))
    const departures = await Promise.all(GODS.map((god) => loadEffect(TELEPORTS[god], 'teleport')))
    if (disposed) return

    const wizards = wizardModels.map((model) => {
        const figure = new Figure(model)
        figures.push(figure)
        return figure
    })

    const width = window.innerWidth
    const height = window.innerHeight
    const target = targetPos.value!
    const plan = planGodSpells(
        { x: target.x, y: target.y, size: Math.min(rect.width, rect.height) },
        { width, height },
        wizards[0]!.height,
        PITCH,
    )
    const ground = new ScreenGround(width, height, plan.scale)

    staged.value = true
    await nextTick()
    const canvas = canvasEl.value
    const glowCanvas = glowEl.value
    if (!canvas || !glowCanvas || disposed) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    for (const c of [canvas, glowCanvas]) {
        c.width = Math.round(width * ratio)
        c.height = Math.round(height * ratio)
    }

    const clips = {
        idle: { animation: idleAnim!, skeleton: player },
        cast: { animation: castAnim!, skeleton: player },
        arrive: { animation: arriveAnim!, skeleton: player },
        leave: { animation: leaveAnim!, skeleton: player },
    }
    const revealAt = castAt(GODS.length - 1) + SPELL_DELAY + REVEAL_INTO_FLAMES
    const view = ground.view()
    startedAt = performance.now()

    const tick = (now: number) => {
        if (disposed) return
        const t = Math.floor((now - startedAt) / TICK_MS)
        const shown: Figure[] = []
        const glowing: Figure[] = []

        // Too late, and they've already gone without a word.
        if (banterAt === null && props.result && t >= revealAt + BANTER_AFTER && t < revealAt + GIVE_UP) banterAt = t
        const leaveAt =
            banterAt !== null ? banterAt + (GODS.length - 1) * BANTER_STEP + LEAVE_AFTER_BANTER : revealAt + GIVE_UP

        const lines: typeof speech.value = []
        let anyone = false
        plan.wizards.forEach((w, i) => {
            const figure = wizards[i]!
            const onTile = wizardAt(t, i, leaveAt, clips, figure)
            const arriving = t - i * TELEPORT_STAGGER
            showEffect(arrivals[i]!, arriving, w.x, w.feetY, glowing, TELEPORT_LIFT)
            const leaving = t - leaveAt - i * TELEPORT_STAGGER
            showEffect(departures[i]!, leaving, w.x, w.feetY, glowing, TELEPORT_LIFT)
            if (arriving >= 0) once(`arrive-${i}`, () => playSound('/sounds/teleport-in.m4a'))
            if (leaving >= 0) once(`leave-${i}`, () => playSound('/sounds/teleport-out.m4a'))
            if (leaving < departures[i]!.animation.ticks) anyone = true

            const spelled = t - castAt(i) - SPELL_DELAY
            showEffect(spells[i]!, spelled, target.x, target.y, shown)
            if (spelled >= 0) once(`spell-${i}`, () => playSound(`/sounds/${SPELLS[w.god]}.m4a`))

            if (!onTile) return
            ground.place(figure, w.x, w.feetY)
            figure.root.rotation.y = w.heading
            shown.push(figure)
            const text = lineAt(t, i, w.god)
            if (text) lines.push({ who: i, x: w.x, y: w.feetY - ground.rise(figure.height) - 6, text })
        })
        speech.value = lines

        if (t >= revealAt && !revealed) {
            revealed = true
            maybeShowBurst()
        }
        if (!anyone && !wizardsGone) {
            wizardsGone = true
            maybeDone()
        }

        render(canvas, shown, view)
        render(glowCanvas, glowing, view)
        if (wizardsGone) {
            staged.value = false
            return
        }
        frame = requestAnimationFrame(tick)
    }

    /** Plays `effect` `into` ticks in at ground point (x, y), `lift` game units up, if it's playing. */
    function showEffect(effect: Effect, into: number, x: number, y: number, shown: Figure[], lift = 0) {
        if (into < 0 || into >= effect.animation.ticks) return
        effect.figure.show(effect.animation.frames[frameAt(effect.animation, into, false)] ?? null, effect.skeleton)
        ground.place(effect.figure, x, y, lift)
        shown.push(effect.figure)
    }

    frame = requestAnimationFrame(tick)
}

function castAt(i: number): number {
    return FIRST_CAST + i * CAST_STAGGER
}

/**
 * Wizard `i` at `t`: teleporting in, waiting with their staff, casting, waiting again, teleporting
 * out. Posed and returned while they're on the tile; false before they arrive and once they've gone.
 */
function wizardAt(
    t: number,
    i: number,
    leaveAt: number,
    clips: Record<'idle' | 'cast' | 'arrive' | 'leave', Clip>,
    figure: Figure,
): boolean {
    const pose = (clip: Clip, ticks: number, loop: boolean) =>
        figure.show(clip.animation.frames[frameAt(clip.animation, ticks, loop)] ?? null, clip.skeleton)
    const arriving = t - i * TELEPORT_STAGGER
    const casting = t - castAt(i)
    const leaving = t - leaveAt - i * TELEPORT_STAGGER
    if (arriving < 0) return false
    if (leaving >= clips.leave.animation.ticks) return false
    if (leaving >= 0) pose(clips.leave, leaving, false)
    else if (arriving < clips.arrive.animation.ticks) pose(clips.arrive, arriving, false)
    else if (casting >= 0 && casting < clips.cast.animation.ticks) pose(clips.cast, casting, false)
    else pose(clips.idle, t, true)
    return true
}

/** What wizard `i` says `t` ticks in, if anything: their god's call as they cast, then their part in the bickering. */
function lineAt(t: number, i: number, god: God): string | null {
    const casting = t - castAt(i)
    if (casting >= 0 && casting < CAST_SPEECH) return castLine(god, props.seed)
    if (banterAt === null || !props.result) return null
    const lines = exchange(props.result, props.seed)
    for (let k = 0; k < lines.length; k++) {
        const [speaker, text] = lines[k]!
        const from = banterAt + k * BANTER_STEP
        if (speaker === god && t >= from && t < from + BANTER_SPEECH) return text
    }
    return null
}

// Reveal once Zamorak's flames are on the cell AND the real result is known, whichever is later.
// AttackImpact owns the hit/miss/sunk reveal; the wizards stay to argue regardless.
watch(() => props.result, maybeShowBurst)

function maybeShowBurst() {
    if (!revealed || !props.result || burst.value) return
    burst.value = props.result
    emit('burst')
}

function onImpactDone() {
    impactDone = true
    maybeDone()
}

// The reveal finishes before the wizards have had their say and gone; wait for both.
function maybeDone() {
    if (impactDone && wizardsGone) emit('done')
}

onUnmounted(() => {
    disposed = true
    cancelAnimationFrame(frame)
    for (const figure of figures) figure.dispose()
})

</script>
