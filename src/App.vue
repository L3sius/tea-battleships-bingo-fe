<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import { computed } from 'vue'
import TopNav from '@/components/TopNav.vue'
import MobileNav from '@/components/MobileNav.vue'
import Snowfall from '@/components/Snowfall.vue'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { useAppVersion } from '@/composables/useAppVersion'
import UpdateBottle from '@/components/UpdateBottle.vue'
import HoverTip from '@/components/HoverTip.vue'

const { state, visibleShots: shots } = useGameData()
const { me } = useSession()

const { outdated, reload } = useAppVersion()

const route = useRoute()
// Chrome-less routes (the pop-out feed window).
const bare = computed(() => route.meta.bare === true)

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
</template>
