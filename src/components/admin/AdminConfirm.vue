<template>
    <!-- The site's snowed-in popup, in place of the browser's confirm box. -->
    <Teleport to="body">
        <div v-if="confirming" class="admin-confirm-backdrop" @click.self="confirming.resolve(false)">
            <div class="admin-confirm" role="alertdialog" aria-modal="true" :aria-label="confirming.title">
                <h2 class="admin-confirm-title">{{ confirming.title }}</h2>
                <p v-if="confirming.body" class="admin-confirm-body">{{ confirming.body }}</p>
                <div class="admin-confirm-actions">
                    <button type="button" class="admin-btn ghost" @click="confirming.resolve(false)">Cancel</button>
                    <button ref="okBtn" type="button" class="admin-btn" :class="confirming.danger ? 'danger' : 'primary'"
                        @click="confirming.resolve(true)">
                        {{ confirming.confirmLabel }}
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { useAdmin } from '@/composables/useAdmin'

const { confirming } = useAdmin()
const okBtn = ref<HTMLButtonElement>()

function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') confirming.value?.resolve(false)
}

// Enter confirms, Escape cancels, as the browser's own box did.
watch(confirming, async (req) => {
    if (req) {
        window.addEventListener('keydown', onKey)
        await nextTick()
        okBtn.value?.focus()
    } else {
        window.removeEventListener('keydown', onKey)
    }
})

onUnmounted(() => {
    window.removeEventListener('keydown', onKey)
    confirming.value?.resolve(false)
})
</script>
