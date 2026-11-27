<template>
    <!-- Keyed so a new src starts on a fresh element, without the last one's fallback flag. -->
    <img v-if="!missing" :key="src" class="item-icon" :src="localItemImagePath(src) ?? src" :alt="alt" @error="onError" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { localItemImagePath } from '@/utils/itemImage'

// An OSRS image from the wiki, served from our local mirror when we have it.
const props = defineProps<{ src: string; alt: string }>()
const emit = defineEmits<{ missing: [] }>()

// Neither the local mirror nor the wiki has it: drop the image rather than
// show a broken one, and tell the parent so it can drop its slot too.
const missing = ref(false)
watch(
    () => props.src,
    () => (missing.value = false),
)

// If the local mirror doesn't have this image (yet), fall back to the wiki URL
// itself. Guarded so a failing remote URL can't loop back into itself.
function onError(event: Event) {
    const img = event.target as HTMLImageElement
    if (img.dataset.fallback === '1') {
        missing.value = true
        emit('missing')
        return
    }
    img.dataset.fallback = '1'
    img.src = props.src
}
</script>
