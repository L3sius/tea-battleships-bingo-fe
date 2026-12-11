<template>
    <div class="earl">
        <Transition name="earl-overhead">
            <span v-if="overhead" :key="overhead.nonce" class="earl-overhead">{{ overhead.text }}</span>
        </Transition>
        <canvas ref="canvasEl" class="earl-canvas" aria-hidden="true" />
    </div>
</template>

<script setup lang="ts">
// Earl Grey in his Santa hat, drawn with the site's OSRS character renderer. The tour moves him
// about the stage (TourOverlay.vue): while `walking` he strides side-on in that direction, and
// when he stops he turns to `facing`, idling, with a gesture now and then. Overhead lines float
// above him like overhead chat in the game.
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { frameAt, TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'
import { loadGuide, type GuideClip } from '@/tour/guide'
import { loadParty, type PartyClip } from '@/tour/party'
import type { Gesture } from '@/tour/script'

const props = defineProps<{
    gesture: { name: Gesture; nonce: number } | null
    overhead: { text: string; nonce: number } | null
    walking: boolean
    /** Which way he walks: 1 to the right, -1 to the left. */
    heading: 1 | -1
    /** How far he turns from facing you when he stands (radians, + towards the right). */
    facing: number
    /** The crab dance, with the organisers (TourOrganisers.vue). */
    dancing: boolean
}>()

type Clip = GuideClip | Extract<PartyClip, 'crab-dance-in' | 'crab-dance'>

const canvasEl = ref<HTMLCanvasElement | null>(null)

const SIDE_ON = Math.PI / 2
/** Drawn larger than shown, so he stays crisp when the stage shows him big. */
const OVERSAMPLE = 2

let clip: { key: Clip; from: number; loop: boolean } = { key: 'idle', from: performance.now(), loop: true }
/** A gesture asked for while he walked, played once he stops. */
let pending: Gesture | null = null
let raf = 0
let disposed = false
let figure: Figure | null = null
let held: Figure[] = []

function playClip(key: Clip, loop: boolean) {
    clip = { key, from: performance.now(), loop }
}

/** What he goes back to after a gesture: the dance while it lasts, else standing. */
const rest = (): Clip => (props.dancing ? 'crab-dance' : 'idle')

watch(
    () => props.dancing,
    (dancing) => {
        if (props.walking) return
        if (dancing) playClip('crab-dance-in', false)
        else playClip('idle', true)
    },
)

watch(
    () => props.gesture?.nonce,
    () => {
        if (!props.gesture) return
        if (props.walking) pending = props.gesture.name
        else playClip(props.gesture.name, false)
    },
)

watch(
    () => props.walking,
    (walking) => {
        if (walking) return playClip('walk', true)
        if (pending) playClip(pending, false)
        else playClip(rest(), true)
        pending = null
    },
    { immediate: true },
)

onMounted(async () => {
    // Without his files he stays out of shot; the chatbox carries the tour on its own.
    const loaded = await Promise.all([import('@/characters/stage'), loadGuide()]).catch(() => null)
    if (disposed || !loaded || !canvasEl.value) return
    const [{ Figure, render }, guide] = loaded
    // The dance comes from the character export; without it he just stands through it.
    const party = await loadParty().catch(() => null)
    if (disposed) return
    const clips = {
        ...guide.clips,
        'crab-dance-in': party?.clips['crab-dance-in'] ?? guide.clips.idle,
        'crab-dance': party?.clips['crab-dance'] ?? guide.clips.idle,
    }
    const earl = new Figure(guide.model)
    figure = earl
    // Him holding what a gesture puts in his hand (his cup of tea), shown while it plays.
    const holding = Object.fromEntries(
        Object.entries(guide.variants).map(([key, model]) => [key, new Figure(model)]),
    ) as Partial<Record<Clip, Figure>>
    held = Object.values(holding)
    const canvas = canvasEl.value
    const ratio = Math.min(2, window.devicePixelRatio || 1) * OVERSAMPLE
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(canvas.clientHeight * ratio)
    const height = earl.height
    // His whole height and his hat, with a little air above for the bobble.
    const view = { center: { x: 0, y: height * 0.52, z: 0 }, span: height * 1.12 }
    const tick = (now: number) => {
        if (disposed) return
        const current = clips[clip.key]
        const ticks = (now - clip.from) / TICK_MS
        if (!clip.loop && ticks >= current.animation.ticks) playClip(rest(), true)
        const shown = clips[clip.key]
        const him = holding[clip.key] ?? earl
        him.show(shown.animation.frames[frameAt(shown.animation, (now - clip.from) / TICK_MS, clip.loop)] ?? null, shown.skeleton)
        him.root.rotation.y = props.walking ? SIDE_ON * props.heading : props.facing
        render(canvas, [him], view)
        raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
})

onUnmounted(() => {
    disposed = true
    cancelAnimationFrame(raf)
    figure?.dispose()
    for (const f of held) f.dispose()
})

</script>
