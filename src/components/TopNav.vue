<template>
    <header class="top-nav">
        <div class="top-nav-brand">
            <div class="top-nav-title">
                <span>Battleships</span><span>Iced Tea</span>
            </div>
            <div class="top-nav-divider" />
            <div class="top-nav-stats">
                <div v-if="tasksCompleted" class="top-nav-stat">
                    <span class="top-nav-stat-value">{{ tasksCompleted.count }}</span>
                    <span class="top-nav-stat-label">{{ tasksCompleted.label }}</span>
                </div>
                <div class="top-nav-stat">
                    <span class="top-nav-stat-value">{{ attacksMade }}</span>
                    <span class="top-nav-stat-label">Attacks</span>
                </div>
            </div>
        </div>

        <nav class="top-nav-links">
            <RouterLink v-for="section in sections" :key="section.path" :to="section.path" class="nav-link"
                active-class="active">
                {{ section.label }}
            </RouterLink>
        </nav>

        <div class="top-nav-aside">
            <button type="button" class="top-nav-tour" title="A tour of the game with Earl Grey" @click="tour.start()">
                <span aria-hidden="true">?</span><span class="top-nav-tour-label">How to play</span>
            </button>
            <span class="top-nav-aside-sep" aria-hidden="true" />
            <DinkSetupModal />
            <span class="top-nav-aside-sep" aria-hidden="true" />
            <TeamMenu />
        </div>
    </header>
</template>

<script setup lang="ts">
import '@/assets/topNav.css'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import DinkSetupModal from '@/components/DinkSetupModal.vue'
import TeamMenu from '@/components/TeamMenu.vue'
import { useGameData } from '@/composables/useGameData'
import { useTour } from '@/composables/useTour'

/** `tasksCompleted` is null when there's no count the viewer may see. */
defineProps<{ tasksCompleted: { count: number; label: string } | null; attacksMade: number }>()

const { rules } = useGameData()
const tour = useTour()

// Port Sarim's items stay secret until the game starts, so its link waits for them.
const sections = computed(() => [
    { path: '/', label: 'Board' },
    ...(rules.value?.shop.items.length ? [{ path: '/port-sarim', label: 'Port Sarim' }] : []),
    { path: '/rules', label: 'Rules' },
    { path: '/stats', label: 'Statistics' },
])
</script>
