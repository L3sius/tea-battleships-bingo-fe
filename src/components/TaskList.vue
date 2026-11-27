<template>
    <div class="task-list" @scroll="hide">
        <div v-if="teams.length" class="feed-filters task-list-teams">
            <button v-for="t in teams" :key="t.id" type="button" class="feed-chip"
                :class="{ active: viewedTeam === t.id }" :style="{ '--chip-color': teamColor(teams, t.id) }"
                @click="pickedTeam = t.id">
                {{ t.name }}{{ t.id === me?.team ? ' (you)' : '' }}
            </button>
        </div>

        <p v-if="state?.phase === 'setup'" class="task-list-note">
            Progress starts counting when the game starts. Until then, this is the list to plan around.
        </p>

        <template v-if="tasks.length">
            <h4 class="task-list-heading">To do <span class="task-list-count">{{ todo.length }}</span></h4>
            <p v-if="!todo.length" class="task-list-note">Every task is done. Nice.</p>
            <div v-for="t in todo" :key="t.id" class="task-row" :class="{ 'has-icon': t.icon, active: card?.id === t.id }"
                v-bind="hoverHandlers(t)">
                <TaskIcon :icon="t.icon" :name="t.name" />
                <div class="task-row-head">
                    <span class="task-row-name">{{ t.name }}</span>
                    <span v-if="t.target > 1" class="task-row-count">{{ t.done }}/{{ t.target }}</span>
                </div>
                <span v-if="t.target > 1" class="task-row-track">
                    <span class="task-row-fill" :style="{ width: percent(t) + '%' }" />
                </span>
            </div>

            <h4 class="task-list-heading">Completed <span class="task-list-count">{{ done.length }}</span></h4>
            <p v-if="!done.length" class="task-list-note">Nothing yet. Each completed task is one bullet.</p>
            <div v-for="t in done" :key="t.id" class="task-row completed"
                :class="{ 'has-icon': t.icon, active: card?.id === t.id }" v-bind="hoverHandlers(t)">
                <TaskIcon :icon="t.icon" :name="t.name" />
                <div class="task-row-head">
                    <span class="task-row-name">✓ {{ t.name }}</span>
                    <span class="task-row-count">{{ t.completedBy ?? 'admin' }}</span>
                </div>
            </div>
        </template>

        <!-- The full picture of one task, on hover (or tap). Teleported so the
             feed column's scrolling can't clip it. -->
        <Teleport to="body">
            <div v-if="card && cardTask" ref="cardEl" class="task-card" :style="card.style">
                <div class="task-card-head">
                    <TaskIcon :key="cardTask.id" :icon="cardTask.icon" :name="cardTask.name" />
                    <span class="task-card-name">{{ cardTask.name }}</span>
                </div>

                <p class="task-card-desc">{{ cardTask.description }}</p>

                <div v-if="!cardTask.completed && cardTask.target > 1" class="task-card-progress">
                    <span class="task-row-track"><span class="task-row-fill" :style="{ width: percent(cardTask) + '%' }" /></span>
                    <span class="task-card-progress-text">{{ cardTask.done }} / {{ cardTask.target }}</span>
                </div>

                <template v-if="cardTask.parts.length">
                    <p class="task-card-sources">
                        <template v-if="anyMix(cardTask)">Any of these count, repeats included.</template>
                        <template v-if="sharedSources(cardTask)"> From {{ sharedSources(cardTask)!.join(', ') }}.</template>
                    </p>
                    <ul class="task-card-parts">
                        <li v-for="p in cardTask.parts" :key="p.name" class="task-card-part"
                            :class="{ got: partDone(p), dim: p.need !== null && !partDone(p) }">
                            <span class="task-card-slot">
                                <TaskIcon v-if="hasImage(p)" :key="p.name" :icon="wikiImageUrl(p.name)" :name="p.name" />
                                <span v-else class="task-card-glyph">{{ glyph(p) }}</span>
                            </span>
                            <span class="task-card-part-text">
                                <span class="task-card-part-name">{{ p.name }}</span>
                                <span v-if="!sharedSources(cardTask) && p.sources" class="task-card-part-from">
                                    from {{ p.sources.join(', ') }}
                                </span>
                            </span>
                            <span v-if="partTally(p)" class="task-card-part-count">{{ partTally(p) }}</span>
                        </li>
                    </ul>
                </template>

                <p v-if="cardTask.completed" class="task-card-done">
                    Completed by {{ cardTask.completedBy ?? 'an admin' }}
                    <template v-if="cardTask.completedAt"> at {{ formatTime(cardTask.completedAt) }}</template>
                </p>
            </div>
        </Teleport>
    </div>
</template>

<script setup lang="ts">
import '@/assets/taskList.css'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import type { TaskPart, TaskView } from '@/api/types'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { useTeamTasks } from '@/composables/useTeamTasks'
import { teamColor } from '@/utils/teamColors'
import { wikiImageUrl } from '@/utils/itemImage'
import TaskIcon from '@/components/TaskIcon.vue'

const { state, teams } = useGameData()
const { me } = useSession()

// Any team's tasks, yours by default. Public: anyone may count the bullets.
const pickedTeam = ref<number | null>(null)
const viewedTeam = computed(() => {
    const ids = teams.value.map((t) => t.id)
    if (pickedTeam.value !== null && ids.includes(pickedTeam.value)) return pickedTeam.value
    return me.value?.team ?? ids[0] ?? null
})
const { tasks } = useTeamTasks(viewedTeam)

// Closest to done first, so the tasks worth pushing are at the top.
const todo = computed(() => tasks.value.filter((t) => !t.completed).sort((a, b) => percent(b) - percent(a)))
const done = computed(() =>
    tasks.value
        .filter((t) => t.completed)
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
)

function percent(t: TaskView) {
    return t.target > 0 ? Math.min(100, Math.round((t.done / t.target) * 100)) : 0
}

// "Any 5 uniques": no part has a target of its own, so none is ever ticked off.
function anyMix(t: TaskView) {
    return t.parts.length > 1 && t.parts.every((p) => p.need === null)
}

function partDone(p: TaskPart) {
    return p.need !== null && p.count >= p.need
}

// Each-of tasks tick a part off once it's in (or count towards its own
// target); any-mix tasks just say how many of that one have dropped.
function partTally(p: TaskPart): string | null {
    if (p.need === null) return p.count > 0 ? `×${p.count}` : null
    if (p.need > 1) return `${Math.min(p.count, p.need)}/${p.need}`
    return partDone(p) ? '✓' : null
}

// When every part comes from the same place (DT2's four bosses for each clue
// tier), say it once instead of on every line.
function sharedSources(t: TaskView): string[] | null {
    const first = t.parts[0]?.sources
    if (!first) return null
    const key = JSON.stringify(first)
    return t.parts.every((p) => JSON.stringify(p.sources) === key) ? first : null
}

// Items and pets have inventory art on the wiki; bosses and the rest don't.
function hasImage(p: TaskPart) {
    return p.kind === 'item' || p.kind === 'pet'
}

function glyph(p: TaskPart) {
    return p.kind === 'combat_achievement' ? '★' : p.kind === 'part' ? '◆' : '⚔'
}

const TIME_FORMAT = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' })

function formatTime(ts: string) {
    const d = new Date(ts)
    return Number.isNaN(d.getTime()) ? ts : TIME_FORMAT.format(d)
}

// ── The hover card ──
// Information goes on hover; a tap opens it on touch screens, and a second tap
// (or one anywhere else) closes it.

const CARD_WIDTH = 300
const GAP = 10

// By id, so the card follows live progress when /team/me refreshes.
const card = ref<{ id: string; row: HTMLElement; style: Record<string, string> } | null>(null)
const cardEl = ref<HTMLElement | null>(null)
const cardTask = computed(() => tasks.value.find((t) => t.id === card.value?.id) ?? null)

async function show(task: TaskView, row: HTMLElement) {
    const r = row.getBoundingClientRect()
    const vw = window.innerWidth
    // Beside the row: the feed column sits on the left, so usually to its right.
    // In a narrow window (the pop-out) there's no room beside it, so under it.
    let left: number
    let top = r.top
    if (r.right + GAP + CARD_WIDTH <= vw - 8) left = r.right + GAP
    else if (r.left - GAP - CARD_WIDTH >= 8) left = r.left - GAP - CARD_WIDTH
    else {
        left = Math.max(8, Math.min(r.left, vw - CARD_WIDTH - 8))
        top = r.bottom + 6
    }
    card.value = { id: task.id, row, style: { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` } }
    // Once it's drawn, nudge it up if it runs off the bottom of the screen.
    await nextTick()
    const el = cardEl.value
    if (!el || card.value?.id !== task.id) return
    const maxTop = window.innerHeight - el.offsetHeight - 8
    if (top > maxTop) card.value.style = { ...card.value.style, top: `${Math.round(Math.max(8, maxTop))}px` }
}

function hide() {
    card.value = null
}

function hoverHandlers(task: TaskView) {
    return {
        onPointerenter: (e: PointerEvent) => {
            if (e.pointerType === 'mouse') void show(task, e.currentTarget as HTMLElement)
        },
        onPointerleave: (e: PointerEvent) => {
            if (e.pointerType === 'mouse') hide()
        },
        onPointerup: (e: PointerEvent) => {
            if (e.pointerType === 'mouse') return
            if (card.value?.id === task.id) hide()
            else void show(task, e.currentTarget as HTMLElement)
        },
    }
}

// A tap outside the open card's row closes it.
function onDocPointerDown(e: PointerEvent) {
    if (card.value && !card.value.row.contains(e.target as Node)) hide()
}

onMounted(() => document.addEventListener('pointerdown', onDocPointerDown))
onUnmounted(() => document.removeEventListener('pointerdown', onDocPointerDown))
</script>
