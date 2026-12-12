<template>
    <canvas ref="canvasEl" class="invite-sled" aria-hidden="true" />
</template>

<script setup lang="ts">
// Earl Grey in his Santa hat on the game's sled (as in SledDrop), flying a loop round the tour's
// invite for as long as it's open. Silent: the invite is up before the page may play sound.
//
// The canvas fills whatever box the parent gives it (position it with CSS); the path is in that
// box's CSS pixels. `skim` runs back and forth along a line, easing into each turn, where he swings
// round through facing you; `orbit` circles an ellipse, and the parent puts the canvas behind the
// card so he passes behind it.
import { onMounted, onUnmounted, ref } from 'vue'
import { loadAnimationClips, need, pose } from '@/characters/clips'
import { loadIndex, loadModel } from '@/characters/files'
import { loadGuide } from '@/tour/guide'

const props = withDefaults(
    defineProps<{
        path: 'skim' | 'orbit'
        /** skim: the feet line, as a fraction of the box's height from the top. */
        line?: number
        /** skim: how far in from each side he turns, in px. */
        inset?: number
        /** orbit: the ellipse's radii as fractions of the box's half-width and half-height. */
        rx?: number
        ry?: number
        /** His height on the sled, in px. */
        size?: number
        /** One lap (there and back, or once round), in ms. */
        lapMs?: number
    }>(),
    { line: 0.8, inset: 50, rx: 0.86, ry: 0.8, size: 64, lapMs: 9000 },
)

const canvasEl = ref<HTMLCanvasElement | null>(null)
let raf = 0
let disposed = false

/** Turned a little towards the viewer from side-on, as in SledDrop. */
const SIDE_ON = Math.PI / 2 - 0.35
const BOB_PX = 3
const TICK_MS = 20

onMounted(async () => {
    const [{ Figure, ScreenGround, render }, index, guide] = await Promise.all([
        import('@/characters/stage'),
        loadIndex(),
        loadGuide(),
    ])
    const [sledModel, clips] = await Promise.all([
        loadModel(need(index.items?.sled, 'the sled').model),
        loadAnimationClips(index, { flying: 'sled-flying' }),
    ])
    const canvas = canvasEl.value
    if (disposed || !canvas) return
    const earl = new Figure(guide.model)
    const sled = new Figure(sledModel)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const started = performance.now()

    const step = (now: number) => {
        if (disposed) return
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        const ratio = Math.min(2, window.devicePixelRatio || 1)
        if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
            canvas.width = Math.round(w * ratio)
            canvas.height = Math.round(h * ratio)
        }
        const ground = new ScreenGround(w, h, props.size / earl.height)
        const ms = reduced ? props.lapMs / 4 : now - started
        const phase = ((ms % props.lapMs) / props.lapMs) * Math.PI * 2
        const t = Math.floor(ms / TICK_MS)

        let x: number
        let y: number
        let turn: number // -1 flying left … 1 flying right, through 0 facing you
        if (props.path === 'skim') {
            const from = props.inset
            const to = w - props.inset
            x = from + (to - from) * (0.5 - 0.5 * Math.cos(phase))
            y = h * props.line
            turn = Math.max(-1, Math.min(1, Math.sin(phase) * 2.2))
        } else {
            x = w / 2 + (w / 2) * props.rx * Math.cos(phase)
            y = h / 2 + (h / 2) * props.ry * Math.sin(phase)
            turn = Math.max(-1, Math.min(1, -Math.sin(phase) * 2.2))
        }
        y += Math.sin((t / 40) * Math.PI * 2) * BOB_PX

        for (const figure of [earl, sled]) {
            pose(figure, clips.flying, t, true)
            figure.root.rotation.y = turn * SIDE_ON
            ground.place(figure, x, y)
        }
        render(canvas, [earl, sled], ground.view())
        if (!reduced) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
})

onUnmounted(() => {
    disposed = true
    cancelAnimationFrame(raf)
})
</script>

<style scoped>
.invite-sled {
    position: absolute;
    pointer-events: none;
    image-rendering: auto;
}
</style>
