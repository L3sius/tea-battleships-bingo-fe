<template>
    <span v-if="icon && !missing" class="task-icon">
        <ItemIcon :src="icon" :alt="name" @missing="missing = true" />
    </span>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import ItemIcon from '@/components/ItemIcon.vue'

const props = defineProps<{ icon: string | null; name: string }>()

// Neither the local mirror nor the wiki has it: drop the slot rather than an
// empty frame.
const missing = ref(false)
watch(
    () => props.icon,
    () => (missing.value = false),
)
</script>
