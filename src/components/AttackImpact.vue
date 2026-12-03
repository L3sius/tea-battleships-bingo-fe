<template>
    <div class="atk-impact" :class="result" :style="rootStyle" aria-hidden="true">
        <template v-if="isHit">
            <span class="atk-flash" :style="at(0, 0)"></span>
            <svg class="atk-crack" :style="crackStyle" viewBox="0 0 56 56">
                <path d="M28 28 L14 10 L8 4"></path>
                <path d="M28 28 L44 16 L52 14"></path>
                <path d="M28 28 L36 44 L34 54"></path>
                <path d="M28 28 L10 34 L2 40"></path>
            </svg>
            <span v-for="(dx, i) in EMBERS" :key="'em-' + i" class="atk-ember"
                :style="{ ...at(dx / 3, 0), '--dx': `${dx * scale}px`, animationDelay: `calc(var(--k) * ${i * 0.05}s)` }"></span>
            <span v-if="!isSunk" class="atk-stamp" :style="at(0, 0)">Hit</span>
        </template>
        <template v-else>
            <span v-for="i in 2" :key="'ring-' + i" class="atk-ring"
                :style="{ ...at(0, 0), animationDelay: `calc(var(--k) * ${(i - 1) * 0.15}s)` }"></span>
            <span class="atk-word" :style="at(0, 0)">Miss</span>
            <span v-for="(dx, i) in BUBBLES" :key="'bub-' + i" class="atk-bubble"
                :style="{ ...at(dx, 30), animationDelay: `calc(var(--k) * ${i * 0.1}s)` }"></span>
        </template>
    </div>
</template>

<script setup lang="ts">
// The shared "moment of truth" for every attack style: once an attack's own
// lead-up (cannon fuse, bomb drop, laser beam, tentacle burst, storm bolt...)
// reaches its impact point AND the real network result is known, the parent
// mounts this to reveal hit/miss/sunk the same way whatever got the ball there.
//
// Everything happens on the cell itself, not in the middle of the screen:
// - miss: rings spread, a big MISS sinks under the waterline and leaves bubbles
// - hit: a white-hot flash, the ice cracks red, embers rise, a HIT stamp lands
// - sunk: the hit's flash and cracks; the board then sinks the real ship over
//   its own cells and stamps its name on the wreck (BattleshipBoard owns that,
//   since only it knows where the ship lay)
// The floes' own dip, bob and the board's jolt are the board's too, keyed off
// the same burst.
import '@/assets/attackImpact.css'
import { computed, onMounted, onUnmounted } from 'vue'
import type { ShotResult } from '@/api/types'

const props = defineProps<{
    x: number
    y: number
    result: ShotResult
    attackerColor: string
    /** Only known once the fire response has come back; null until then. */
    defenderName: string | null
    /** Timer speed multiplier (e.g. 0.6 on mobile) — defaults to normal speed. */
    speed?: number
}>()

const emit = defineEmits<{ done: [] }>()

/** How long each reveal plays, at normal speed. A sunk ship's sinking and stamp are the board's, timed by it. */
const DURATION: Record<ShotResult, number> = { miss: 2500, hit: 2800, sunk: 2800 }

const EMBERS = [-30, -14, 4, 18, 32]
const BUBBLES = [-40, -10, 22, 48]

const isHit = computed(() => props.result === 'hit' || props.result === 'sunk')
const isSunk = computed(() => props.result === 'sunk')

/** The cell under the impact, so the cracks fit it; the designs were drawn on 56px cells. */
function cellSize() {
    const cell = document
        .elementsFromPoint(props.x, props.y)
        .find((el) => el.classList.contains('battle-board-cell'))
    return cell?.getBoundingClientRect().width ?? 48
}
const size = cellSize()
const scale = Math.min(1.2, Math.max(0.6, size / 56))

const rootStyle = computed(() => ({ '--k': String(props.speed ?? 1), '--s': String(scale) }))
const crackStyle = computed(() => ({ ...at(0, 0), width: `${size}px`, height: `${size}px` }))

/** A spot offset from the impact, in design pixels. */
function at(dx: number, dy: number) {
    return { left: `${props.x + dx * scale}px`, top: `${props.y + dy * scale}px` }
}

// No impact SFX for now — the old procedural Web Audio hit-thud / splash-tone
// were cut (felt cheap). Real hit/miss/sunk sound assets will be added here
// later, shared by every attack style the way this reveal already is.

let timer: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
    timer = setTimeout(() => emit('done'), DURATION[props.result] * (props.speed ?? 1))
})
onUnmounted(() => clearTimeout(timer))
</script>
