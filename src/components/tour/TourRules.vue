<template>
    <!-- The rules page itself, in a window on the stage: its top, then a short glide down it. -->
    <div class="tour-rules" data-tour-spot="rules">
        <div class="tour-rules-bar" aria-hidden="true">
            <span class="tour-rules-dots"><i /><i /><i /></span>
            <span class="tour-rules-url">tea-osrs.com/rules</span>
        </div>
        <div ref="pane" class="tour-rules-pane" inert>
            <div class="tour-rules-page">
                <RulesView />
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import RulesView from '@/views/RulesView.vue'

/** After a moment on its top, the page glides this far down (no further: the details are the page's own). */
const GLIDE_PX = 170
const GLIDE_MS = 2600
const WAIT_MS = 1800

const pane = ref<HTMLElement | null>(null)
let raf = 0
let started = 0

function drift(now: number) {
    const el = pane.value
    if (!el) return
    started ||= now
    const t = Math.min(1, Math.max(0, now - started - WAIT_MS) / GLIDE_MS)
    el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, GLIDE_PX * (1 - (1 - t) ** 3))
    if (t < 1) raf = requestAnimationFrame(drift)
}

onMounted(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) raf = requestAnimationFrame(drift)
})
onUnmounted(() => cancelAnimationFrame(raf))
</script>
