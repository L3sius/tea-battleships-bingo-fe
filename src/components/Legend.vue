<template>
    <span ref="root" class="legend" @pointerenter="onEnter" @pointerleave="onLeave">
        <!-- Ice-blue, and pulsing until the viewer opens it once, so new players find it. -->
        <button type="button" class="legend-button" :class="{ fresh: !seen }" :aria-expanded="open"
            aria-label="What the board's marks mean" @pointerup="onTap">
            ?
        </button>

        <!-- Each mark drawn as it looks on the board, grouped into shots and Port Sarim. -->
        <div v-if="open" class="legend-pop" role="tooltip">
            <span class="legend-group">Shots</span>
            <div class="legend-item">
                <span class="legend-tile legend-hit" />
                <span><b>Hit</b> · never says which ship</span>
            </div>
            <div class="legend-item">
                <span class="legend-tile legend-miss" />
                <span><b>Miss</b></span>
            </div>
            <div class="legend-item">
                <span class="legend-tile legend-sunk"><img :src="shipImageSrc('dingy-1.png')" alt="" /></span>
                <span><b>Sunk</b> · the ship, shown where it lay</span>
            </div>
            <div class="legend-item">
                <span class="legend-tile legend-own" />
                <span><b>Your ship</b> · only your team sees it</span>
            </div>
            <div class="legend-item">
                <span class="legend-tile legend-fire" />
                <span><b>Can fire</b> · any enemy cell not fired at yet</span>
            </div>

            <span class="legend-group">Port Sarim</span>
            <div class="legend-item">
                <span class="legend-tile legend-shield" />
                <span><b>Shield</b> · can't be fired at for now</span>
            </div>
            <div class="legend-item">
                <span class="legend-tile legend-sonar"><b>2</b></span>
                <span><b>Sonar</b> · ship cells found in the patch</span>
            </div>
            <div class="legend-item">
                <span class="legend-tile legend-decoy"><img :src="ITEM_INFO.decoy.icon" alt="" /></span>
                <span><b>Decoy</b> · yours; only your team sees it</span>
            </div>
        </div>
    </span>
</template>

<script setup lang="ts">
import '@/assets/legend.css'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { ITEM_INFO } from '@/utils/portSarim'
import { shipImageSrc } from '@/utils/wrecks'

// Information, so it opens on hover; a tap toggles it on touch screens.
const open = ref(false)
const root = ref<HTMLElement | null>(null)

// Whether this viewer has opened the key before. Only a nicety: without
// storage it simply keeps pulsing until opened in this visit.
const SEEN_KEY = 'battleships.legendSeen'
const seen = ref(readSeen())

function readSeen(): boolean {
    try {
        return localStorage.getItem(SEEN_KEY) === '1'
    } catch {
        return false
    }
}

watch(open, (isOpen) => {
    if (!isOpen || seen.value) return
    seen.value = true
    try {
        localStorage.setItem(SEEN_KEY, '1')
    } catch {
        // Private mode or blocked storage: fine, it's only the pulse.
    }
})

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
