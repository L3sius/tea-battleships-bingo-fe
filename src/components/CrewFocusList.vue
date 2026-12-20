<template>
    <!-- Every spot, none folded away: the activity over who's there, its task count on the right. -->
    <ul class="crew-focus-list">
        <li v-for="f in spots" :key="f.title" :class="{ idle: !f.tasks }">
            <!-- Pictured by the most specific task it helps, as on the Tasks tab; caskets by their tier. -->
            <span class="crew-focus-slot">
                <TaskIcon :icon="focusIcon(f)" :name="f.title" />
            </span>
            <span class="crew-focus-text">
                <span class="crew-focus-title">{{ f.title }}</span>
                <span class="crew-focus-who">{{ f.players.join(', ') }}</span>
            </span>
            <!-- Which tasks, on hover; focusable so a tap opens it on touch screens. -->
            <span v-if="f.tasks" class="crew-focus-tasks" tabindex="0">
                {{ f.tasks }}
                <span class="crew-more-list crew-focus-helps" role="tooltip">
                    <span class="crew-focus-helps-head">Helps {{ f.tasks }} open {{ f.tasks === 1 ? 'task' : 'tasks' }}</span>
                    <span v-for="h in f.helps" :key="h.id" class="crew-more-item">
                        <span>{{ h.name }}</span>
                        <span v-if="h.target > 1" class="crew-help-count">{{ h.done }}/{{ h.target }}</span>
                    </span>
                </span>
            </span>
            <span v-else class="crew-focus-tasks" title="Helps no open task">0</span>
        </li>
    </ul>
</template>

<script setup lang="ts">
// One team's Right now list: where its active players are, busiest spot first. Shared by the
// Stats page's Crew tab and the board's Right now tab.
import '@/assets/crew.css'
import { computed } from 'vue'
import TaskIcon from '@/components/TaskIcon.vue'
import { useTeamTaskLists } from '@/composables/useTeamTasks'
import { wikiImageUrl } from '@/utils/itemImage'
import type { CrewFocus } from '@/utils/crew'

const props = defineProps<{ teamId: number; spots: CrewFocus[] }>()

// The team's tasks, for the icons.
const { lists: taskLists } = useTeamTaskLists(computed(() => [props.teamId]))

// A cryptic task wears a clue scroll to keep its secret, and clue-drop tasks
// ("DT2 clue tiers") show one too: neither pictures a boss. Skip both for the
// first plain task; fall back to any icon at all.
const CLUE_ICON = /clue_scroll/i

function focusIcon(f: CrewFocus): string | null {
    if (f.tier) return wikiImageUrl(`Reward casket (${f.tier})`)
    const byId = new Map((taskLists.value[props.teamId] ?? []).map((task) => [task.id, task]))
    const tasks = f.helps.map((h) => byId.get(h.id)).filter((task) => task?.icon)
    const plain = tasks.find((task) => !task!.riddles.length && !CLUE_ICON.test(task!.icon!))
    return (plain ?? tasks[0])?.icon ?? null
}
</script>
