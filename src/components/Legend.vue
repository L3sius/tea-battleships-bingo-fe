<template>
    <span ref="root" class="legend" @pointerenter="onEnter" @pointerleave="onLeave">
        <button type="button" class="legend-button" :aria-expanded="open" aria-label="What the board's marks mean"
            @pointerup="onTap">
            ?
        </button>

        <div v-if="open" class="legend-pop" role="tooltip">
            <div class="legend-item">
                <span class="legend-icon legend-own" />
                <span>Your ship, on your own waters. Nobody else sees it until it’s sunk.</span>
            </div>
            <div class="legend-item">
                <span class="legend-icon legend-hit">✕</span>
                <span>A hit. It never says which ship.</span>
            </div>
            <div class="legend-item">
                <span class="legend-icon"><span class="legend-miss-dot" /></span>
                <span>A miss.</span>
            </div>
            <div class="legend-item">
                <span class="legend-icon legend-wreck">☠</span>
                <span>A sunk ship, shown where it lay.</span>
            </div>
            <div class="legend-item">
                <span class="legend-icon legend-fire">⌖</span>
                <span>Got a bullet? Any enemy cell not fired at yet is a target. You confirm before it’s spent.</span>
            </div>
        </div>
    </span>
</template>

<script setup lang="ts">
import '@/assets/legend.css'
import { onMounted, onUnmounted, ref } from 'vue'

// Information, so it opens on hover; a tap toggles it on touch screens.
const open = ref(false)
const root = ref<HTMLElement | null>(null)

function onEnter(e: PointerEvent) {
    if (e.pointerType === 'mouse') open.value = true
}

function onLeave(e: PointerEvent) {
    if (e.pointerType === 'mouse') open.value = false
}

function onTap(e: PointerEvent) {
    if (e.pointerType !== 'mouse') open.value = !open.value
}

function onDocPointerDown(e: PointerEvent) {
    if (open.value && !root.value?.contains(e.target as Node)) open.value = false
}

onMounted(() => document.addEventListener('pointerdown', onDocPointerDown))
onUnmounted(() => document.removeEventListener('pointerdown', onDocPointerDown))
</script>
