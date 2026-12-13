<template>
    <!-- The board page's chat corner (GossipChat.vue's look): its round button comes in, is pressed,
         and Harbour gossip opens above it, with the tour's example lines. -->
    <div class="tour-gossip-corner">
        <Transition name="tour-swap">
            <div v-if="open" class="gossip-chat-window tour-gossip" data-tour-spot="gossip" role="img"
                aria-label="Harbour gossip, with example lines">
                <div class="gossip-chat-head">
                    <h3>Harbour gossip</h3>
                    <span class="tour-panel-note">examples</span>
                </div>
                <ol class="gossip-list">
                    <li v-for="(line, i) in GOSSIP" :key="i" class="ps-ledger-line" :class="{ right: line.team === YOU }"
                        :style="{ '--team': teamColor(TEAMS, line.team) }">
                        <span class="ps-ledger-icon"><ItemIcon :src="line.item === 'gold' ? GOLD_ICON : ITEM_INFO[line.item].icon" alt="" /></span>
                        <div class="ps-ledger-bubble">
                            <div class="ps-ledger-who">
                                <strong>{{ TEAMS.find((t) => t.id === line.team)?.name }}</strong>
                                <span class="ps-ledger-meta">
                                    <span v-if="line.gold" class="ps-ledger-gold" :class="line.gold > 0 ? 'in' : 'out'">
                                        {{ line.gold > 0 ? '+' : '' }}{{ line.gold }}
                                    </span>
                                    <time>{{ line.time }}</time>
                                </span>
                            </div>
                            <p class="ps-ledger-text">{{ line.text }}</p>
                        </div>
                    </li>
                </ol>
            </div>
        </Transition>

        <span class="gossip-chat-fab tour-gossip-fab" :class="{ open, pressed }" aria-hidden="true">
            <svg viewBox="0 0 24 24">
                <path v-if="!open" d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z" />
                <path v-else d="m6 6 12 12M18 6 6 18" />
            </svg>
            <span v-if="!open" class="gossip-chat-badge">{{ GOSSIP.length }}</span>
        </span>
    </div>
</template>

<script setup lang="ts">
import '@/assets/gossipChat.css'
import '@/assets/harbourGossip.css'
import { onMounted, onUnmounted, ref } from 'vue'
import ItemIcon from '@/components/ItemIcon.vue'
import { GOLD_ICON, ITEM_INFO } from '@/utils/portSarim'
import { teamColor } from '@/utils/teamColors'
import { GOSSIP, TEAMS, YOU } from '@/tour/world'

/** The button is pressed this long after it comes in, and the window opens a moment later. */
const PRESS_MS = 700
const OPEN_MS = 950

const pressed = ref(false)
const open = ref(false)
let timers: ReturnType<typeof setTimeout>[] = []

onMounted(() => {
    timers = [setTimeout(() => (pressed.value = true), PRESS_MS), setTimeout(() => (open.value = true), OPEN_MS)]
})
onUnmounted(() => timers.forEach(clearTimeout))
</script>
