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
import { RouterLink } from 'vue-router'
import ItemIcon from '@/components/ItemIcon.vue'
import { GOLD_ICON } from '@/utils/portSarim'

const sections = [
    { path: '/', label: 'Board', icon: '⚓' },
    { path: '/port-sarim', label: 'Port', image: GOLD_ICON },
    { path: '/rules', label: 'Rules', icon: '📜' },
    { path: '/stats', label: 'Stats', icon: '📊' },
]
</script>
