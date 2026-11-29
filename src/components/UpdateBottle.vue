<template>
    <!-- A newer build is out: a message in a bottle bobs in the corner, and the cork reloads.
         Never reloads by itself, so nobody loses a shot or purchase halfway. -->
    <div class="update-bottle" role="status">
        <div class="update-bottle-body">
            <div class="update-bottle-note">
                <b>A message washed ashore</b>
                <span>There's a new version of the site.</span>
            </div>
        </div>
        <span class="update-bottle-neck" aria-hidden="true" />
        <button type="button" class="update-bottle-cork" title="Reload to get the new version" @click="emit('reload')">
            <span aria-hidden="true">↻</span>
            <span class="update-bottle-cork-label">Reload</span>
        </button>
    </div>
</template>

<script setup lang="ts">
import '@/assets/updateBottle.css'

const emit = defineEmits<{ reload: [] }>()
</script>
