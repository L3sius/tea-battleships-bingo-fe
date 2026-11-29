<template>
    <!-- The site's own tooltip: any element's `title`, shown in the game's style
         instead of the browser's plain box. Mounted once, in App.vue. -->
    <Teleport to="body">
        <div v-if="tip" ref="tipEl" class="hover-tip" :class="{ below: tip.below, placed: tip.placed }" role="tooltip"
            :style="{ left: `${tip.left}px`, top: `${tip.top}px` }">{{ tip.text }}</div>
    </Teleport>
</template>

<script setup lang="ts">
import '@/assets/hoverTip.css'
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { tipPosition } from '@/utils/hoverTip'

const SHOW_DELAY_MS = 350

const tip = ref<{ text: string; left: number; top: number; below: boolean; placed: boolean } | null>(null)
const tipEl = ref<HTMLElement | null>(null)
let target: HTMLElement | null = null
let timer: ReturnType<typeof setTimeout> | undefined

/**
 * Takes the element's `title` so the browser's own tooltip never shows, keeping
 * the text in data-tip. Vue puts a changed title back, so a fresh one wins.
 * An element with nothing else to name it keeps the text as its aria-label.
 */
function claim(el: HTMLElement): string {
    const title = el.getAttribute('title')
    if (title) {
        el.dataset.tip = title
        el.removeAttribute('title')
        if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', title)
    }
    return el.dataset.tip ?? ''
}

function onOver(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    const el = (e.target as Element | null)?.closest<HTMLElement>('[title], [data-tip]')
    if (!el || el === target) return
    hide()
    const text = claim(el)
    if (!text) return
    target = el
    timer = setTimeout(() => void show(el, text), SHOW_DELAY_MS)
}

async function show(el: HTMLElement, text: string) {
    // Rendered once off-screen to measure, then placed.
    tip.value = { text, left: -9999, top: -9999, below: false, placed: false }
    await nextTick()
    if (target !== el || !tipEl.value) return
    const a = el.getBoundingClientRect()
    const t = tipEl.value.getBoundingClientRect()
    const at = tipPosition({ left: a.left, top: a.top, width: a.width, height: a.height }, t, {
        width: window.innerWidth,
        height: window.innerHeight,
    })
    tip.value = { text, ...at, placed: true }
}

function onOut(e: PointerEvent) {
    if (!target) return
    const to = e.relatedTarget as Node | null
    if (to && target.contains(to)) return
    hide()
}

function hide() {
    clearTimeout(timer)
    target = null
    tip.value = null
}

onMounted(() => {
    document.addEventListener('pointerover', onOver)
    document.addEventListener('pointerout', onOut)
    document.addEventListener('pointerdown', hide, true)
    window.addEventListener('scroll', hide, true)
})

onUnmounted(() => {
    document.removeEventListener('pointerover', onOver)
    document.removeEventListener('pointerout', onOut)
    document.removeEventListener('pointerdown', hide, true)
    window.removeEventListener('scroll', hide, true)
})
</script>
