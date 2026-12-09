<template>
    <nav class="mobile-nav">
        <RouterLink v-for="s in sections" :key="s.path" :to="s.path" class="mobile-nav-link" active-class="active">
            <span class="mobile-nav-icon">
                <ItemIcon v-if="s.image" :src="s.image" alt="" />
                <template v-else>{{ s.icon }}</template>
            </span>
            <span class="mobile-nav-label">{{ s.label }}</span>
        </RouterLink>
    </nav>
</template>

<script setup lang="ts">
import '@/assets/mobileNav.css'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import ItemIcon from '@/components/ItemIcon.vue'
import { useGameData } from '@/composables/useGameData'
import { GOLD_ICON } from '@/utils/portSarim'

const { rules } = useGameData()

// Port Sarim's items stay secret until the game starts, so its tab waits for them.
const sections = computed(() => [
    { path: '/', label: 'Board', icon: '⚓' },
    ...(rules.value?.shop.items.length ? [{ path: '/port-sarim', label: 'Port', image: GOLD_ICON }] : []),
    { path: '/rules', label: 'Rules', icon: '📜' },
    { path: '/stats', label: 'Stats', icon: '📊' },
])
</script>
