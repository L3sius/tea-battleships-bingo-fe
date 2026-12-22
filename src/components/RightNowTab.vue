<template>
    <!-- The board's right edge: a frost spine that slides out each team's Right now list, the Live
         Feed's partner on the other side. On phones and tablets (rightNow.css) it's a round button
         above the chat one instead, opening the list as a sheet from the bottom. Open or shut is
         remembered across visits. -->
    <aside class="right-now" :class="{ open: shown }" @keydown.esc="close">
        <!-- Phones only: dims the board behind the sheet, and a tap on it closes the sheet. -->
        <div class="right-now-backdrop" aria-hidden="true" @click="close" />
        <button type="button" class="right-now-spine" :class="{ pulse }" :aria-expanded="shown"
            aria-controls="right-now-panel"
            :aria-label="shown ? 'Close Right now' : `Right now: ${activeCount} ${activeCount === 1 ? 'player' : 'players'} at it`"
            :title="shown ? 'Close' : `${activeCount} ${activeCount === 1 ? 'player' : 'players'} at it right now`"
            @click="toggle">
            <svg class="right-now-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2" />
                <path d="M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2" />
            </svg>
            <span class="right-now-spine-label">Right now</span>
            <span class="right-now-spine-count" :class="{ zero: !activeCount }">{{ activeCount }}</span>
        </button>

        <div id="right-now-panel" class="right-now-panel" role="region" aria-label="Right now" :inert="!shown">
            <header class="right-now-head">
                <h3>Right now</h3>
                <RouterLink to="/stats?tab=crew" class="right-now-link">Crew →</RouterLink>
                <button type="button" class="right-now-close" aria-label="Close Right now" @click="close">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
            </header>
            <p class="right-now-key">
                Where each team's active players are, from Dink. The number is how many open tasks it helps.
            </p>

            <p v-if="!crew" class="right-now-empty">{{ failed ? "Couldn't load the crew. Retrying…" : 'Loading…' }}</p>
            <div v-else class="right-now-body">
                <section v-for="t in crew.teams" :key="t.id" class="right-now-team"
                    :style="{ '--team-color': teamColor(teams, t.id) }">
                    <div class="right-now-team-head">
                        <span class="right-now-team-name">{{ t.name }}</span>
                        <!-- Only the active players listed below, not idle ones logged in, so the
                             count never says someone's playing above "Nobody's at anything". -->
                        <span class="right-now-team-count">{{ focusPlayers(focus[t.id] ?? []) }} playing</span>
                    </div>
                    <CrewFocusList v-if="focus[t.id]?.length" :team-id="t.id" :spots="focus[t.id]!" />
                    <p v-else class="right-now-empty">Nobody's at anything right now.</p>
                </section>
            </div>
        </div>
    </aside>
</template>

<script setup lang="ts">
import '@/assets/rightNow.css'
import { computed, onUnmounted, ref, watch } from 'vue'
import CrewFocusList from '@/components/CrewFocusList.vue'
import { useCrew } from '@/composables/useCrew'
import { useGameData } from '@/composables/useGameData'
import { focusPlayers, teamFocus, type CrewFocus } from '@/utils/crew'
import { teamColor } from '@/utils/teamColors'

const props = defineProps<{
    /** A shot is counting down or playing on the board. */
    attacking: boolean
}>()

const OPEN_KEY = 'bb:right-now-open'

const { teams } = useGameData()
const { crew, failed } = useCrew()

function readOpen() {
    try {
        return localStorage.getItem(OPEN_KEY) === '1'
    } catch {
        return false
    }
}

/** The player's own choice, remembered. */
const open = ref(readOpen())
watch(open, (on) => {
    try {
        localStorage.setItem(OPEN_KEY, on ? '1' : '0')
    } catch {
        // best-effort — a blocked localStorage just means it starts shut each visit
    }
})

// A shot being called closes the panel, so it covers no cell while the attack plays. It stays
// closed afterwards; the spine opens it again.
watch(
    () => props.attacking,
    (attacking) => {
        if (attacking) open.value = false
    },
)
const shown = open

function toggle() {
    open.value = !open.value
}

function close() {
    open.value = false
}

const focus = computed(() => {
    const out: Record<number, CrewFocus[]> = {}
    for (const t of crew.value?.teams ?? []) out[t.id] = teamFocus(t)
    return out
})

/** Players at a spot right now, across both teams: the number on the spine. */
const activeCount = computed(() => Object.values(focus.value).reduce((n, spots) => n + focusPlayers(spots), 0))

// The spine shimmers once when more players get to it, so a shut tab still says something changed.
const pulse = ref(false)
let pulseTimer: ReturnType<typeof setTimeout> | undefined
watch(activeCount, (count, before) => {
    if (before === undefined || count <= before) return
    pulse.value = false
    clearTimeout(pulseTimer)
    requestAnimationFrame(() => (pulse.value = true))
    pulseTimer = setTimeout(() => (pulse.value = false), 1600)
})
onUnmounted(() => {
    clearTimeout(pulseTimer)
})
</script>
