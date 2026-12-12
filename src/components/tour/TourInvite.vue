<template>
    <Teleport to="body">
        <Transition name="tour-fade">
            <div v-if="tour.invited.value" class="tour-invite" role="dialog" aria-labelledby="tour-invite-title">
                <div class="tour-invite-card">
                    <!-- A night sky, with Earl Grey in his Santa hat sledging back and forth across it. -->
                    <div class="tour-invite-sky" aria-hidden="true">
                        <span class="tour-invite-moon" />
                        <span v-for="s in STARS" :key="s.k" class="tour-invite-star"
                            :style="{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${s.d}s` }" />
                        <InviteSled path="skim" :line="0.8" :inset="60" :size="72" :lap-ms="8000" class="tour-invite-sled" />
                    </div>
                    <div class="tour-invite-body">
                        <span class="tour-invite-name">Earl Grey</span>
                        <h2 id="tour-invite-title" class="tour-invite-title">New to the battle?</h2>
                        <p class="tour-invite-text">Let me show you how it works, one step at a time.</p>
                        <ol class="tour-invite-steps">
                            <li><b>1</b>Hide your fleet</li>
                            <li><b>2</b>Earn bullets</li>
                            <li><b>3</b>Sink their ships</li>
                        </ol>
                        <p class="tour-invite-sound">
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M4 9h4l5-4v14l-5-4H4z" />
                                <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" fill="none" />
                            </svg>
                            Sound on: I'll talk you through it.
                        </p>
                        <div class="tour-invite-actions">
                            <button ref="startButton" type="button" class="ps-btn gold" @click="tour.start()">Start the tour</button>
                            <button type="button" class="tour-invite-later" title="How to play in the menu opens it any time"
                                @click="tour.decline()">Not now</button>
                        </div>
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<script setup lang="ts">
// A first visit's offer of Earl Grey's tour. It asks rather than opening the tour straight away:
// browsers play sound only after a click on the page, so without this his first lines were silent
// and the music waited for a stray click.
import '@/assets/tour.css'
// Its Start button is the shop's gold ice floe (.ps-btn.gold).
import '@/assets/portSarim.css'
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { useTour } from '@/composables/useTour'
import InviteSled from './InviteSled.vue'

const tour = useTour()

/** The sky's stars, spread out the same way every time, each twinkling on its own beat. */
const STARS = Array.from({ length: 18 }, (_, k) => ({ k, x: (k * 37) % 100, y: 8 + ((k * 53) % 60), d: (k % 5) * 0.6 }))
const startButton = ref<HTMLButtonElement | null>(null)

function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') tour.decline()
}

watch(
    tour.invited,
    (invited) => {
        if (!invited) return void window.removeEventListener('keydown', onKey)
        window.addEventListener('keydown', onKey)
        void nextTick(() => startButton.value?.focus())
    },
    { immediate: true },
)
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>
