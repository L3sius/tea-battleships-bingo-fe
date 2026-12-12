<template>
    <button type="button" class="dink-setup-trigger" @click="open = true">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5" /></svg>
        <span class="dink-setup-trigger-label">Dink setup</span>
    </button>

    <Teleport to="body">
        <div v-if="open || shownByTour" class="dink-setup-backdrop" :class="{ 'in-tour': shownByTour && !open }"
            @click.self="onBackdrop">
            <div class="dink-setup-modal" role="dialog" aria-label="Dink setup guide" :inert="shownByTour && !open">
                <div class="dink-setup-header">
                    <div>
                        <h2 class="dink-setup-title">Dink Setup</h2>
                        <p class="dink-setup-subtitle">How to connect the Dink plugin. Set it up for Tweetea? Then you're done.</p>
                    </div>
                    <button class="dink-setup-close" aria-label="Close" @click="close">✕</button>
                </div>

                <ol class="dink-setup-steps">
                    <li>Install <strong>Dink</strong> from the RuneLite Plugin Hub.</li>
                    <li>Open <strong>Dink Settings → Advanced</strong>.</li>
                    <li>
                        Paste the dynamic config URL:
                        <button type="button" class="dink-setup-code" @click="copyUrl">
                            <code>{{ configUrl }}</code>
                            <span class="dink-setup-copy-hint">{{ copied ? 'Copied!' : 'Click to copy' }}</span>
                        </button>
                    </li>
                    <li>Set <strong>Import policy</strong> to <strong>Overwrite Webhooks</strong>.</li>
                    <li>Turn the Dink plugin <strong>off</strong>, then back <strong>on</strong>.</li>
                    <li>Close the settings panel using the <strong>'&lt;'</strong> back arrow.</li>
                </ol>

                <p class="dink-setup-note">
                    ⚠ Manually changing Dink settings afterward may cause your actions to be tracked
                    incorrectly.
                </p>

                <div v-if="forced" class="dink-setup-footer">
                    <button type="button" class="dink-setup-done" :disabled="puffing" @click="finish">
                        I've done it!
                        <!-- A puff of snow off the button before the popup closes. -->
                        <span v-for="(f, i) in puffing ? PUFF : []" :key="i" class="dink-setup-puff" aria-hidden="true"
                            :style="{ '--dx': f.dx + 'px', '--dy': f.dy + 'px', '--r': f.r + 'deg' }">{{ f.c }}</span>
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup lang="ts">
import '@/assets/dinkSetupModal.css'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { DINK_CONFIG_URL } from '@/api/client'
import { useTour } from '@/composables/useTour'

const SEEN_KEY = 'bb:dink-guide-seen'

const configUrl = DINK_CONFIG_URL
/** Earl's tour opens it to show the steps, then shuts it again (tour/script.ts, "dink-setup"). */
const tourState = useTour()
const shownByTour = computed(() => tourState.open.value && tourState.scene.value.parts.includes('dink-setup'))
const open = ref(false)
/** true only when auto-shown on first visit: dismissable by button / ✕ only */
const forced = ref(false)
const copied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | undefined

function markSeen() {
    try {
        localStorage.setItem(SEEN_KEY, '1')
    } catch {
        /* private mode / storage disabled — just show it every load */
    }
}

function close() {
    open.value = false
    forced.value = false
    markSeen()
}

// Fixed offsets, so the puff looks the same every time and needs no randomness.
const PUFF = [
    { dx: -70, dy: -60, r: 120, c: '❄' }, { dx: -40, dy: -95, r: -90, c: '❅' }, { dx: -10, dy: -70, r: 200, c: '·' },
    { dx: 15, dy: -105, r: -160, c: '❄' }, { dx: 45, dy: -75, r: 90, c: '❆' }, { dx: 75, dy: -55, r: -120, c: '·' },
    { dx: -95, dy: -30, r: 60, c: '❆' }, { dx: 95, dy: -25, r: -60, c: '❄' }, { dx: -25, dy: -125, r: 140, c: '·' },
    { dx: 30, dy: -40, r: -200, c: '❅' }, { dx: -55, dy: -15, r: 100, c: '·' }, { dx: 60, dy: -110, r: 180, c: '❄' },
]
const puffing = ref(false)
let puffTimer: ReturnType<typeof setTimeout> | undefined

function finish() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return close()
    puffing.value = true
    puffTimer = setTimeout(() => {
        puffing.value = false
        close()
    }, 650)
}

function onBackdrop() {
    if (!forced.value) close()
}

function copyUrl() {
    navigator.clipboard.writeText(configUrl).then(() => {
        copied.value = true
        clearTimeout(copyTimer)
        copyTimer = setTimeout(() => (copied.value = false), 2000)
    })
}

function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && !forced.value) close()
}

watch(open, (isOpen) => {
    if (isOpen) window.addEventListener('keydown', onKey)
    else window.removeEventListener('keydown', onKey)
})

onMounted(() => {
    let seen = false
    try {
        seen = localStorage.getItem(SEEN_KEY) === '1'
    } catch {
        seen = false
    }
    if (seen) return
    const show = () => {
        open.value = true
        forced.value = true
    }
    // A first visit opens Earl Grey's tour too: the guide waits for it to finish, since he sends
    // people here anyway.
    const tour = useTour()
    if (!tour.busy.value && !tour.unseen()) return show()
    const stop = watch(tour.busy, (touring) => {
        if (touring) return
        stop()
        show()
    })
})

onUnmounted(() => {
    window.removeEventListener('keydown', onKey)
    clearTimeout(copyTimer)
    clearTimeout(puffTimer)
})
</script>
