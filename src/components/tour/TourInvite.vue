<template>
    <Teleport to="body">
        <Transition name="tour-fade">
            <div v-if="tour.invited.value" class="tour-invite" role="dialog" aria-labelledby="tour-invite-title">
                <div class="tour-invite-card">
                    <span class="tour-chat-name">Earl Grey</span>
                    <h2 id="tour-invite-title" class="tour-invite-title">New to the battle?</h2>
                    <p class="tour-invite-text">
                        Let me show you how it works: hiding your fleet, earning bullets and sinking the enemy's ships.
                        Turn your sound on, I'll be talking you through it.
                    </p>
                    <div class="tour-invite-actions">
                        <button ref="startButton" type="button" class="tour-invite-start" @click="tour.start()">Start the tour</button>
                        <button type="button" class="tour-btn ghost" title="How to play in the menu opens it any time"
                            @click="tour.decline()">Not now</button>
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
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { useTour } from '@/composables/useTour'

const tour = useTour()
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
