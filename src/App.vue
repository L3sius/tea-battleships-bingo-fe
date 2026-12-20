<script setup lang="ts">
import { RouterView, useRoute, useRouter } from 'vue-router'
import { computed, onMounted, watch } from 'vue'
import { autoSwitch } from '@/utils/autoSwitch'
import TopNav from '@/components/TopNav.vue'
import MobileNav from '@/components/MobileNav.vue'
import Snowfall from '@/components/Snowfall.vue'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { useAppVersion } from '@/composables/useAppVersion'
import UpdateBottle from '@/components/UpdateBottle.vue'
import HoverTip from '@/components/HoverTip.vue'
import TourOverlay from '@/components/tour/TourOverlay.vue'
import TourInvite from '@/components/tour/TourInvite.vue'
import { useTour } from '@/composables/useTour'

const { state, visibleShots: shots, pendingAttacks } = useGameData()
const { me } = useSession()

const { outdated, reload } = useAppVersion()

const route = useRoute()
// Chrome-less routes (the pop-out feed window).
const bare = computed(() => route.meta.bare === true)

// A first visit offers Earl Grey's tour on whichever page it lands; after that, How to play replays it.
const tour = useTour()
const router = useRouter()
onMounted(() => router.isReady().then(() => !bare.value && tour.startIfNew()))

// Auto-switch reaches past the board: when a shot is called, players on another page are brought
// to the board to watch it land (the board then follows it to the target's waters). Not the
// pop-out feed or the admin page, and not while Earl's tour is on screen.
const STAY_ROUTES = new Set(['Home', 'Admin'])
watch(
    () => pendingAttacks.value.length,
    (count, before) => {
        if (count <= before || !autoSwitch.value || bare.value || tour.busy.value) return
        if (STAY_ROUTES.has(String(route.name))) return
        router.push({ name: 'Home' })
    },
)

// Real aggregates only — no fabricated countdown/score.
const tasksCompleted = computed(() =>
    state.value ? { count: state.value.teams.reduce((n, t) => n + t.completedTasks.length, 0), label: 'Tasks Done' } : null,
)
const attacksMade = computed(() => shots.value.length)
</script>

<template>
  <UpdateBottle v-if="outdated" @reload="reload" />
  <!-- Every `title` on the site shows in the game's own tooltip style. -->
  <HoverTip />
  <Snowfall v-if="!bare" />
  <TopNav v-if="!bare" :tasks-completed="tasksCompleted" :attacks-made="attacksMade" />
  <main class="router-view-container" :class="{ 'router-view-bare': bare }">
    <RouterView />
  </main>
  <MobileNav v-if="!bare" />
  <!-- How to play: Earl Grey's tour, over whichever page is open. -->
  <TourOverlay v-if="!bare" />
  <TourInvite v-if="!bare" />
</template>
