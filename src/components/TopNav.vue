<template>
    <header class="top-nav">
        <div class="top-nav-brand">
            <div class="top-nav-lockup" role="img" aria-label="Battleships: Iced Tea">
                <img class="top-nav-logo" src="/images/logo.png" alt="" />
                <span class="top-nav-edition" aria-hidden="true"><span>Iced</span><span>Tea</span></span>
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
            <TeamLogin />
            <DinkSetupModal />
            <AutoSwitchToggle />
            <SoundControl />
        </div>
    </header>
</template>

<script setup lang="ts">
import '@/assets/topNav.css'
import { RouterLink } from 'vue-router'
import SoundControl from '@/components/SoundControl.vue'
import DinkSetupModal from '@/components/DinkSetupModal.vue'
import TeamLogin from '@/components/TeamLogin.vue'
import AutoSwitchToggle from '@/components/AutoSwitchToggle.vue'

/** `tasksCompleted` is null when there's no count the viewer may see. */
defineProps<{ tasksCompleted: { count: number; label: string } | null; attacksMade: number }>()

const sections = [
    { path: '/', label: 'Board' },
    { path: '/port-sarim', label: 'Port Sarim' },
    { path: '/rules', label: 'Rules' },
    { path: '/stats', label: 'Statistics' },
]
</script>
