<template>
    <div class="task-list" @scroll="hide">
        <!-- One card per team: full name (it can run to three words), and how far along it is. -->
        <div v-if="teams.length" class="task-team-cards" role="group" aria-label="Whose tasks to show">
            <button v-for="t in mineFirst(teams, me?.team, (x) => x.id)" :key="t.id" type="button" class="task-team-card"
                :aria-pressed="viewedTeam === t.id" :style="{ '--chip-color': teamColor(teams, t.id) }"
                @click="pickedTeam = t.id">
                <span class="task-team-name">
                    {{ t.name }}<span v-if="t.id === me?.team" class="task-team-you">you</span>
                </span>
                <span class="task-team-progress">
                    {{ doneCount(t.id) }}<template v-if="taskTotal"> / {{ taskTotal }}</template> done
                </span>
                <span v-if="taskTotal" class="task-team-track">
                    <span class="task-team-fill" :style="{ width: (doneCount(t.id) / taskTotal) * 100 + '%' }" />
                </span>
            </button>
        </div>

        <input v-if="tasks.length" v-model="query" type="search" class="task-search" placeholder="Search tasks, bosses, items, players"
            aria-label="Search tasks" autocomplete="off" spellcheck="false" />

        <!-- Counts are tasks still to do; Completed, last, holds the rest. -->
        <div v-if="categories.length" class="task-list-categories" role="group" aria-label="Filter tasks by group">
            <button type="button" class="task-category" :aria-pressed="category === null" @click="category = null">
                All <span class="task-category-count">{{ openCount(null) }}</span>
            </button>
            <button v-for="c in categories" :key="c.name" type="button" class="task-category"
                :class="{ 'whited-out': whiteoutEnd(c.name) }"
                :title="whiteoutEnd(c.name) ? `Whited out until ${formatClock(whiteoutEnd(c.name)!)}` : undefined"
                :aria-pressed="category === c.name" @click="category = category === c.name ? null : c.name">
                <span v-if="whiteoutEnd(c.name)" aria-hidden="true">❄ </span>{{ c.name }} <span class="task-category-count">{{ openCount(c.name) }}</span>
            </button>
            <button type="button" class="task-category completed" :aria-pressed="category === COMPLETED"
                @click="category = category === COMPLETED ? null : COMPLETED">
                <span class="task-category-tick" aria-hidden="true">✓</span>Completed <span class="task-category-count">{{ completedCount }}</span>
            </button>
        </div>

        <p v-if="preview" class="task-list-note">
            A first look at the tasks. More are revealed when the game starts, and progress starts counting then.
        </p>

        <template v-if="tasks.length">
            <p v-if="searching && !todo.length && !done.length" class="task-list-note">No task matches “{{ query.trim() }}”.</p>
            <template v-for="section in openSections" :key="section.title">
                <h4 class="task-list-heading">{{ section.title }} <span class="task-list-count">{{ section.tasks.length }}</span></h4>
                <p v-if="!todo.length" class="task-list-note">
                    {{ category ? `Every ${category} task is done.` : 'Every task is done. Nice.' }}
                </p>
                <!-- Progress is frost creeping across the row (--fill), not a bar. -->
                <div v-for="t in section.tasks" :key="t.id" class="task-row"
                    :class="{ 'has-icon': t.icon, active: card?.id === t.id, pinned: isPinned(t), 'whited-out': whiteoutEnd(t.category),
                        filled: hasFill(t) }"
                    :style="hasFill(t) ? { '--fill': taskPercent(t) + '%' } : undefined" v-bind="hoverHandlers(t)">
                    <TaskIcon :icon="t.icon" :name="t.name" />
                    <div class="task-row-head">
                        <span class="task-row-name">
                            {{ t.name }}<span v-if="t.riddles.length" class="task-row-tag">Clue</span><span
                                v-if="whiteoutEnd(t.category)" class="task-row-tag whiteout">❄ Whiteout</span><span
                                v-if="t.sabotaged && !t.completed" class="task-row-tag sabotaged"
                                title="Sabotaged: needs twice as much">×2</span>
                        </span>
                        <span v-if="t.target > 1" class="task-row-count">{{ t.done }}/{{ t.target }}</span>
                        <!-- Stops the tap from also opening the card on touch screens. -->
                        <button v-if="canPin" type="button" class="task-pin" :aria-pressed="isPinned(t)"
                            :title="isPinned(t) ? 'Unpin' : 'Pin to the top'" @pointerup.stop @click.stop="togglePinned(t)">
                            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 1.5 14.5 5.5 12 6.5 9.5 9l.5 3.5-1.5 1.5-3-3L2 14.5 1.5 14 5 10.5l-3-3L3.5 6 7 6.5 9.5 4z" /></svg>
                        </button>
                    </div>
                </div>
            </template>

            <template v-if="showDone">
                <h4 class="task-list-heading">Completed <span class="task-list-count">{{ done.length }}</span></h4>
                <p v-if="!done.length" class="task-list-note">Nothing yet. Each completed task is one bullet.</p>
            </template>
            <div v-for="t in done" :key="t.id" class="task-row completed"
                :class="{ 'has-icon': t.icon, active: card?.id === t.id }" v-bind="hoverHandlers(t)">
                <TaskIcon :icon="t.icon" :name="t.name" />
                <div class="task-row-head">
                    <span class="task-row-name">
                        ✓ {{ t.name }}<span v-if="t.riddles.length" class="task-row-tag">Clue</span>
                    </span>
                    <span class="task-row-count">{{ t.completedBy ?? 'admin' }}</span>
                </div>
            </div>
        </template>

        <!-- The full picture of one task, on hover (or tap). Teleported so the
             feed column's scrolling can't clip it. -->
        <Teleport to="body">
            <div v-if="card && cardTask" ref="cardEl" class="task-card" :class="{ 'has-close': card.tapped }" :style="card.style"
                v-bind="cardHandlers">
                <!-- On a phone a long card can fill the screen, leaving nothing outside it to tap. -->
                <div v-if="card.tapped" class="task-card-close-bar">
                    <button type="button" class="task-card-close" aria-label="Close" @click="hide">
                        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9l-9 9" /></svg>
                    </button>
                </div>
                <TaskCardBody :task="cardTask" :whiteout-until="cardTask.completed ? null : whiteoutEnd(cardTask.category)" />
            </div>
        </Teleport>
    </div>
</template>

<script setup lang="ts">
import '@/assets/taskList.css'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import type { TaskView } from '@/api/types'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { mineFirst } from '@/utils/mineFirst'
import { useTeamTasks } from '@/composables/useTeamTasks'
import { teamColor } from '@/utils/teamColors'
import { showsBar, taskPercent } from '@/utils/taskProgress'
import { pins, splitPinned, togglePin } from '@/utils/pinnedTasks'
import { inCategory, taskCategories } from '@/utils/taskCategories'
import { matchesSearch, normalize } from '@/utils/taskSearch'
import { whitedOutUntil } from '@/utils/portSarim'
import TaskCardBody from '@/components/TaskCardBody.vue'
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

// An enemy whiteout on the viewed team's categories. The clock ticks so the
// snow clears on screen when the whiteout ends.
const now = ref(Date.now())
let clockTimer: ReturnType<typeof setInterval> | undefined
const whiteouts = computed(() => state.value?.teams.find((t) => t.id === viewedTeam.value)?.whiteouts ?? [])

function whiteoutEnd(category: string | null) {
    return whitedOutUntil(whiteouts.value, category, now.value)
}

const CLOCK_FORMAT = new Intl.DateTimeFormat([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function formatClock(ts: string) {
    return CLOCK_FORMAT.format(new Date(ts))
}

// For the team cards. Completions are public on /state for every team; the task
// list is the same for both sides, so the viewed team's list gives the total.
// Until it loads there's no total, and the cards show the count alone. Neither is
// there during setup, when the list is only a preview and its length isn't the total.
function doneCount(teamId: number) {
    return state.value?.teams.find((t) => t.id === teamId)?.completedTasks.length ?? 0
}
const preview = computed(() => state.value?.phase === 'setup')
const taskTotal = computed(() => (preview.value ? 0 : tasks.value.length))

// Closest to done first, so the tasks worth pushing are at the top.
// One group at a time ("Raids", "Slayer"), or everything. Kept when you switch
// teams, so you can compare the two sides' raids. The groups list open tasks;
// the Completed chip, last, lists the finished ones, newest first.
const COMPLETED = 'Completed'
const categories = computed(() => taskCategories(tasks.value))
const picked = ref<string | null>(null)
const category = computed({
    get: () => (picked.value === COMPLETED || categories.value.some((c) => c.name === picked.value) ? picked.value : null),
    set: (v) => (picked.value = v),
})

function openCount(name: string | null) {
    return inCategory(tasks.value, name).filter((t) => !t.completed).length
}
const completedCount = computed(() => tasks.value.filter((t) => t.completed).length)

// The search works inside the picked chip, and also finds completed tasks: it's how
// you look up what's been done, and who did it.
const query = ref('')
const searching = computed(() => normalize(query.value) !== '')
const shown = computed(() => {
    const inChip = category.value === COMPLETED ? tasks.value : inCategory(tasks.value, category.value)
    return searching.value ? inChip.filter((t) => matchesSearch(t, query.value)) : inChip
})
const showOpen = computed(() => category.value !== COMPLETED)
const showDone = computed(() => category.value === COMPLETED || (searching.value && done.value.length > 0))

const todo = computed(() =>
    showOpen.value ? shown.value.filter((t) => !t.completed).sort((a, b) => taskPercent(b) - taskPercent(a)) : [],
)
// Pins are your own, so only on your own team's list. Pinned tasks sit above
// the rest until they're completed, then fall in with Completed as usual.
const canPin = computed(() => me.value !== null && viewedTeam.value === me.value.team)
const pinnedIds = computed(() => (canPin.value && me.value ? (pins.value[me.value.team] ?? []) : []))
const openSections = computed(() => {
    // Searching, a heading over nothing is noise: the no-match note covers it.
    if (!showOpen.value || (searching.value && !todo.value.length)) return []
    const { pinned, rest } = splitPinned(todo.value, pinnedIds.value)
    if (!pinned.length) return [{ title: 'To do', tasks: rest }]
    return rest.length
        ? [{ title: 'Pinned', tasks: pinned }, { title: 'To do', tasks: rest }]
        : [{ title: 'Pinned', tasks: pinned }]
})

/** Frost only on tasks that count up and have started. */
function hasFill(t: TaskView) {
    return showsBar(t) && taskPercent(t) > 0
}

function isPinned(t: TaskView) {
    return pinnedIds.value.includes(t.id)
}

function togglePinned(t: TaskView) {
    if (me.value) pins.value = togglePin(pins.value, me.value.team, t.id)
}

const done = computed(() =>
    shown.value
        .filter((t) => t.completed)
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
)

// ── The hover card ──
// Information goes on hover; a tap opens it on touch screens, and a second tap
// (or one anywhere else) closes it.

const CARD_WIDTH = 380
const GAP = 10

// By id, so the card follows live progress when /team/me refreshes.
// Tapped: opened by touch, so it needs its own close button.
const card = ref<{ id: string; row: HTMLElement; style: Record<string, string>; tapped: boolean } | null>(null)
const cardEl = ref<HTMLElement | null>(null)
const cardTask = computed(() => tasks.value.find((t) => t.id === card.value?.id) ?? null)

async function show(task: TaskView, row: HTMLElement, tapped = false) {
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
    card.value = { id: task.id, row, style: { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` }, tapped }
    // Once it's drawn, nudge it up if it runs off the bottom of the screen.
    await nextTick()
    const el = cardEl.value
    if (!el || card.value?.id !== task.id) return
    const maxTop = window.innerHeight - el.offsetHeight - 8
    if (top > maxTop) card.value.style = { ...card.value.style, top: `${Math.round(Math.max(8, maxTop))}px` }
}

function hide() {
    cancelHide()
    card.value = null
}

// A long card scrolls, so the mouse may cross the gap from the row onto it.
// Leaving either waits a moment, and entering the card (or a row) cancels it.
let hideTimer: ReturnType<typeof setTimeout> | undefined

function hideSoon() {
    cancelHide()
    hideTimer = setTimeout(hide, 150)
}

function cancelHide() {
    clearTimeout(hideTimer)
    hideTimer = undefined
}

const cardHandlers = {
    onPointerenter: (e: PointerEvent) => {
        if (e.pointerType === 'mouse') cancelHide()
    },
    onPointerleave: (e: PointerEvent) => {
        if (e.pointerType === 'mouse') hideSoon()
    },
}

function hoverHandlers(task: TaskView) {
    return {
        onPointerenter: (e: PointerEvent) => {
            if (e.pointerType === 'mouse') {
                cancelHide()
                void show(task, e.currentTarget as HTMLElement)
            }
        },
        onPointerleave: (e: PointerEvent) => {
            if (e.pointerType === 'mouse') hideSoon()
        },
        onPointerup: (e: PointerEvent) => {
            if (e.pointerType === 'mouse') return
            if (card.value?.id === task.id) hide()
            else void show(task, e.currentTarget as HTMLElement, true)
        },
    }
}

// A tap outside the open card and its row closes it; inside the card it scrolls.
function onDocPointerDown(e: PointerEvent) {
    const target = e.target as Node
    if (card.value && !card.value.row.contains(target) && !cardEl.value?.contains(target)) hide()
}

onMounted(() => {
    document.addEventListener('pointerdown', onDocPointerDown)
    clockTimer = setInterval(() => (now.value = Date.now()), 30000)
})
onUnmounted(() => {
    document.removeEventListener('pointerdown', onDocPointerDown)
    cancelHide()
    clearInterval(clockTimer)
})
</script>
