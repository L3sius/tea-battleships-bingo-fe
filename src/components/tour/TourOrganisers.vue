<template>
    <!-- The organisers, L3sius and ReaperS0raka, in Santa hats: on from the left when Earl says to
         send them a screenshot, up beside him, a wave, then the crab dance with him (TourOverlay.vue
         runs the scene). Off again after the line. -->
    <div class="tour-organisers" :style="{ bottom: `${box.bottom}px`, width: `${box.room}px`, height: `${box.height}px` }"
        aria-hidden="true">
        <div v-for="(actor, i) in actors" :key="actor.name" class="tour-organiser" :style="{
            left: `${actor.x}px`,
            width: `${width}px`,
            transitionDuration: `${actor.ms}ms`,
            visibility: actor.shown ? 'visible' : 'hidden',
        }">
            <Transition name="earl-overhead">
                <span v-if="actor.named" class="earl-overhead tour-organiser-name">{{ actor.name }}</span>
            </Transition>
            <canvas :ref="(el) => (canvases[i] = el as HTMLCanvasElement | null)" class="tour-organiser-canvas" />
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, watch } from 'vue'
import { frameAt, TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import { loadParty, STAGGER_MS, WALK_MS, type PartyClip } from '@/tour/party'

const props = defineProps<{
    /** On the stage (true) or gone off it. */
    here: boolean
    /** Dancing the crab dance with Earl. */
    dancing: boolean
    /** Their room along the bottom: its bottom edge, its width (up to Earl's left side) and their height. */
    box: { bottom: number; room: number; height: number }
}>()

const SIDE_ON = Math.PI / 2
/** Beside him they turn towards Earl; dancing, towards you. */
const TO_EARL = 0.75
const TO_YOU = 0.15

const width = computed(() => Math.min(props.box.height * 0.74, props.box.room * 0.46))

type Actor = {
    name: string
    walk: PartyClip
    x: number
    ms: number
    shown: boolean
    named: boolean
    clip: PartyClip
    /** The clip that follows a one-off one. */
    then: PartyClip | null
    from: number
    heading: number
}

const actors = reactive<Actor[]>([])
const canvases: (HTMLCanvasElement | null)[] = []
let timers: ReturnType<typeof setTimeout>[] = []
let raf = 0
let disposed = false
const figures: Figure[] = []

/** Side by side, the first one just beside Earl. */
const markOf = (i: number) => Math.max(0, props.box.room - width.value * (i === 0 ? 1 : 1.85))
const offstage = () => -width.value * 1.3

function play(actor: Actor, clip: PartyClip, then: PartyClip | null = null) {
    Object.assign(actor, { clip, then, from: performance.now() })
}

function later(fn: () => void, ms: number) {
    timers.push(setTimeout(fn, ms))
}

function comeOn() {
    timers.forEach(clearTimeout)
    timers = []
    actors.forEach((actor, i) => {
        Object.assign(actor, { x: offstage(), ms: 0, shown: true, named: false, heading: SIDE_ON })
        play(actor, actor.walk)
        // The one going furthest sets off first.
        const start = 30 + i * STAGGER_MS
        later(() => Object.assign(actor, { x: markOf(i), ms: WALK_MS }), start)
        later(() => {
            Object.assign(actor, { heading: TO_EARL, named: true })
            play(actor, 'wave', 'idle')
        }, start + WALK_MS)
    })
}

function goOff() {
    timers.forEach(clearTimeout)
    timers = []
    actors.forEach((actor) => {
        if (!actor.shown) return
        Object.assign(actor, { x: offstage(), ms: WALK_MS * 0.8, heading: -SIDE_ON, named: false })
        play(actor, actor.walk)
        later(() => (actor.shown = false), WALK_MS * 0.8)
    })
}

watch(
    () => props.here,
    (here) => {
        if (!actors.length) return
        if (here) comeOn()
        else goOff()
    },
)

watch(
    () => props.dancing,
    (dancing) => {
        for (const actor of actors) {
            if (!actor.shown || !props.here) continue
            actor.heading = dancing ? TO_YOU : TO_EARL
            if (dancing) play(actor, 'crab-dance-in', 'crab-dance')
            else play(actor, 'idle')
        }
    },
)

onMounted(async () => {
    const loaded = await Promise.all([import('@/characters/stage'), loadParty()]).catch(() => null)
    if (disposed || !loaded) return
    const [{ Figure, render }, party] = loaded
    for (const o of party.organisers) {
        actors.push({ name: o.name, walk: o.walk, x: 0, ms: 0, shown: false, named: false, clip: 'idle', then: null, from: 0, heading: 0 })
        figures.push(new Figure(o.model))
    }
    if (props.here) comeOn()
    const tick = (now: number) => {
        if (disposed) return
        actors.forEach((actor, i) => {
            const canvas = canvases[i]
            const figure = figures[i]
            if (!canvas || !figure || !actor.shown) return
            const ratio = Math.min(2, window.devicePixelRatio || 1)
            const w = Math.round(canvas.clientWidth * ratio)
            const h = Math.round(canvas.clientHeight * ratio)
            if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
            let clip = party.clips[actor.clip]
            if (actor.then && (now - actor.from) / TICK_MS >= clip.animation.ticks) {
                play(actor, actor.then)
                clip = party.clips[actor.clip]
            }
            const ticks = (now - actor.from) / TICK_MS
            figure.show(clip.animation.frames[frameAt(clip.animation, ticks, !actor.then)] ?? null, clip.skeleton)
            figure.root.rotation.y = actor.heading
            render(canvas, [figure], { center: { x: 0, y: figure.height * 0.52, z: 0 }, span: figure.height * 1.12 })
        })
        raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
})

onUnmounted(() => {
    disposed = true
    cancelAnimationFrame(raf)
    timers.forEach(clearTimeout)
    figures.forEach((f) => f.dispose())
})
</script>
