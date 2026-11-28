<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import { computed } from 'vue'
import TopNav from '@/components/TopNav.vue'
import MobileNav from '@/components/MobileNav.vue'
import Snowfall from '@/components/Snowfall.vue'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { useAppVersion } from '@/composables/useAppVersion'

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
  <div v-if="outdated" class="update-bar" role="status">
    A new version of the site is out.
    <button type="button" class="update-bar-btn" @click="reload">Reload</button>
  </div>
  <Snowfall v-if="!bare" />
  <TopNav v-if="!bare" :tasks-completed="tasksCompleted" :attacks-made="attacksMade" />
  <main class="router-view-container" :class="{ 'router-view-bare': bare }">
    <RouterView />
  </main>
  <MobileNav v-if="!bare" />
</template>
