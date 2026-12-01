<template>
    <!-- The board page's chat corner: a round button bottom right that opens Harbour gossip.
         A badge counts the lines that came in since you last looked. -->
    <div ref="root" class="gossip-chat" @keydown.esc="open = false">
        <div v-if="open" id="gossip-chat-window" class="gossip-chat-window" role="dialog" aria-label="Harbour gossip">
            <div class="gossip-chat-head">
                <h3>Harbour gossip</h3>
                <RouterLink to="/port-sarim" class="gossip-chat-link">Port Sarim →</RouterLink>
            </div>
            <HarbourGossip />
        </div>

        <button type="button" class="gossip-chat-fab" :class="{ open }" :aria-expanded="open"
            aria-controls="gossip-chat-window" :aria-label="open ? 'Close Harbour gossip' : `Harbour gossip${unread ? `, ${unread} new` : ''}`"
            @click="open = !open">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-if="!open" d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z" />
                <path v-else d="m6 6 12 12M18 6 6 18" />
            </svg>
            <span v-if="unread && !open" class="gossip-chat-badge">{{ unread > 99 ? '99+' : unread }}</span>
        </button>
    </div>
</template>

<script setup lang="ts">
import '@/assets/gossipChat.css'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import HarbourGossip from '@/components/HarbourGossip.vue'
import { useGameData } from '@/composables/useGameData'

const KEY = 'battleships.gossipSeen'
const { state } = useGameData()

const open = ref(false)
const root = ref<HTMLElement>()

// How many ledger lines you'd seen. A first visit starts caught up, so the badge
// only counts what happens from then on.
function readSeen(): number | null {
    try {
        const v = localStorage.getItem(KEY)
        return v === null ? null : Number(v)
    } catch {
        return null
    }
}

const seen = ref<number | null>(readSeen())
const total = computed(() => state.value?.ledger.length ?? 0)

function markSeen() {
    seen.value = total.value
    try {
        localStorage.setItem(KEY, String(total.value))
    } catch {
        // Private mode: the badge just resets with the page.
    }
}

watch(total, () => {
    if (open.value || seen.value === null) markSeen()
}, { immediate: true })
watch(open, (isOpen) => isOpen && markSeen())

// A new game's ledger starts short again: never show a negative count.
const unread = computed(() => Math.max(0, total.value - (seen.value ?? total.value)))

function onOutside(e: PointerEvent) {
    if (open.value && !root.value?.contains(e.target as Node)) open.value = false
}
document.addEventListener('pointerdown', onOutside)
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>
