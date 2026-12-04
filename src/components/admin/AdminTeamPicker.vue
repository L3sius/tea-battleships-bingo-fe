<template>
    <!-- A card per team in its colour, as the task list's picker. -->
    <div class="admin-team-picker" role="group" aria-label="Which team">
        <button v-for="t in overview?.teams ?? []" :key="t.id" type="button" class="admin-team-pick"
            :style="{ '--team': teamColorOf(t.id) }" :aria-pressed="modelValue === t.id" @click="emit('update:modelValue', t.id)">
            <span class="admin-team-pick-name">{{ t.name }}</span>
            <span v-if="detail" class="admin-team-pick-detail">{{ detail(t.id) }}</span>
        </button>
    </div>
</template>

<script setup lang="ts">
import { useAdmin } from '@/composables/useAdmin'

defineProps<{
    modelValue: number | null
    /** A short line under the name. */
    detail?: (team: number) => string
}>()

const emit = defineEmits<{ 'update:modelValue': [team: number] }>()

const { overview, teamColorOf } = useAdmin()
</script>
