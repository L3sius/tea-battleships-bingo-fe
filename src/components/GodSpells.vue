<template>
    <canvas v-if="staged" ref="glowEl" class="attack-canvas god-spells-glow" aria-hidden="true" />
    <canvas v-if="staged" ref="canvasEl" class="attack-canvas" aria-hidden="true" />
    <div v-for="s in speech" :key="s.who" class="overhead-text" :style="{ left: `${s.x}px`, top: `${s.y}px` }">
        {{ s.text }}
    </div>

    <AttackImpact v-if="burst && targetPos" :x="targetPos.x" :y="targetPos.y" :result="burst"
        :attacker-color="attackerColor" :defender-name="defenderName" @done="onImpactDone" />
</template>

<script setup lang="ts">
import '@/assets/attackCanvas.css'
import '@/assets/godSpells.css'
import '@/assets/overheadText.css'
import { ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { loadAnimationClips, loadEffect, need, pose, type Clip, type Posed } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import { groundCrossing } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import { useAttackStage } from '@/composables/useAttackStage'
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

/** The teleports' swirls, drawn apart and blurred into a glow under everything else. */
const glowEl = ref<HTMLCanvasElement | null>(null)
const speech = ref<{ who: number; x: number; y: number; text: string }[]>([])

/** When the bickering started: once the reveal is due and the result is known. */
let banterAt: number | null = null

const { canvasEl, staged, targetPos, burst, once, track, alive, openCanvases, animate, strike, finish, isFinished, onImpactDone } =
    useAttackStage({
        props,
        parts: ['wizards'],
        stage,
        onSkip: () => (speech.value = []),
        onBurst: () => emit('burst'),
        onDone: () => emit('done'),
    })

async function stage(rect: DOMRect) {
    const [{ Figure, ScreenGround, render, PITCH }, index] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
    ])
    const [clips, wizardModels, spellFx, arrivalFx, departureFx] = await Promise.all([
        loadAnimationClips(index, {
            idle: 'staff-idle',
            cast: 'god-cast',
            arrive: 'teleport-in',
            leave: 'teleport-out',
        }),
        Promise.all(GODS.map((god) => loadModel(need(index.characters[`${god}-wizard`]?.model, `the ${god} wizard`)))),
        Promise.all(GODS.map((god) => loadEffect(index, SPELLS[god]))),
        loadEffect(index, 'teleport-in'),
        Promise.all(GODS.map((god) => loadEffect(index, TELEPORTS[god]))),
    ])
    if (!alive()) return

    /** A spell strikes the cell (centred on where it meets the ground, nothing shown under it); a teleport glows. */
    const effect = (e: typeof arrivalFx, kind: 'spell' | 'glowing spell' | 'teleport'): Posed => {
        const spell = kind !== 'teleport'
        const figure = track(
            new Figure(e.model, { scale: e.scale, effect: true, glow: kind !== 'spell', aboveGround: spell }),
        )
        if (spell) figure.centreOn(groundCrossing(e.model, e.skeleton, e.animation.frames))
        return { ...e, figure }
    }
    // The bolt is light; the claws and the flames are solid enough as they are.
    const spells = GODS.map((god, i) => effect(spellFx[i]!, god === 'saradomin' ? 'glowing spell' : 'spell'))
    const arrivals = GODS.map(() => effect(arrivalFx, 'teleport'))
    const departures = departureFx.map((e) => effect(e, 'teleport'))
    const wizards = wizardModels.map((model) => track(new Figure(model)))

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

    const [canvas, glowCanvas] = (await openCanvases(width, height, glowEl)) ?? []
    if (!canvas || !glowCanvas) return

    const revealAt = castAt(GODS.length - 1) + SPELL_DELAY + REVEAL_INTO_FLAMES
    const view = ground.view()

    animate((t) => {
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

        if (t >= revealAt) once('strike', strike)
        if (!anyone) finish('wizards')

        render(canvas, shown, view)
        render(glowCanvas, glowing, view)
        return isFinished('wizards')
    })

    /** Plays `effect` `into` ticks in at ground point (x, y), `lift` game units up, if it's playing. */
    function showEffect(effect: Posed, into: number, x: number, y: number, shown: Figure[], lift = 0) {
        if (into < 0 || into >= effect.animation.ticks) return
        pose(effect.figure, effect, into, false)
        ground.place(effect.figure, x, y, lift)
        shown.push(effect.figure)
    }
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
    const arriving = t - i * TELEPORT_STAGGER
    const casting = t - castAt(i)
    const leaving = t - leaveAt - i * TELEPORT_STAGGER
    if (arriving < 0) return false
    if (leaving >= clips.leave.animation.ticks) return false
    if (leaving >= 0) pose(figure, clips.leave, leaving, false)
    else if (arriving < clips.arrive.animation.ticks) pose(figure, clips.arrive, arriving, false)
    else if (casting >= 0 && casting < clips.cast.animation.ticks) pose(figure, clips.cast, casting, false)
    else pose(figure, clips.idle, t, true)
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
</script>
