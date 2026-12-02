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

        <div v-if="categories.length" class="task-list-categories" role="group" aria-label="Filter tasks by group">
            <button type="button" class="task-category" :aria-pressed="category === null" @click="category = null">
                All <span class="task-category-count">{{ tasks.length }}</span>
            </button>
            <button v-for="c in categories" :key="c.name" type="button" class="task-category"
                :class="{ 'whited-out': whiteoutEnd(c.name) }"
                :title="whiteoutEnd(c.name) ? `Whited out until ${formatClock(whiteoutEnd(c.name)!)}` : undefined"
                :aria-pressed="category === c.name" @click="category = category === c.name ? null : c.name">
                <span v-if="whiteoutEnd(c.name)" aria-hidden="true">❄ </span>{{ c.name }} <span class="task-category-count">{{ c.count }}</span>
            </button>
        </div>

        <p v-if="state?.phase === 'setup'" class="task-list-note">
            Progress starts counting when the game starts. Until then, this is the list to plan around.
        </p>

        <template v-if="tasks.length">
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

            <h4 class="task-list-heading">Completed <span class="task-list-count">{{ done.length }}</span></h4>
            <p v-if="!done.length" class="task-list-note">Nothing yet. Each completed task is one bullet.</p>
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
            <div v-if="card && cardTask" ref="cardEl" class="task-card" :style="card.style" v-bind="cardHandlers">
                <!-- Progress as a ring round the task's icon, with the count on a badge. -->
                <div class="task-card-head">
                    <!-- Collapses only when there's neither an icon nor progress to ring. -->
                    <span class="task-card-ring" :class="{ 'no-icon': !cardTask.icon && !cardRing, done: cardTask.completed }">
                        <svg v-if="cardRing" viewBox="0 0 64 64" aria-hidden="true">
                            <circle class="task-card-ring-track" cx="32" cy="32" r="28" />
                            <circle class="task-card-ring-fill" cx="32" cy="32"
                                r="28" :stroke-dasharray="`${(RING * taskPercent(cardTask)) / 100} ${RING}`" />
                        </svg>
                        <TaskIcon :key="cardTask.id" :icon="cardTask.icon" :name="cardTask.name" />
                        <b v-if="cardRing" class="task-card-ring-count">{{ shortCount(cardTask) }}</b>
                    </span>
                    <span class="task-card-title">
                        <span class="task-card-name">{{ cardTask.name }}</span>
                        <span class="task-card-desc">{{ cardTask.description }}</span>
                        <span v-if="cardRing && cardTask.target >= 1000" class="task-card-progress-text">
                            {{ cardTask.done.toLocaleString() }} / {{ cardTask.target.toLocaleString() }}
                        </span>
                    </span>
                </div>

                <!-- The puzzle apart from the steps, so it's clear which is which. -->
                <div v-if="cardTask.riddles.length" class="task-card-clue">
                    <span class="task-card-clue-label">{{ cardTask.riddles.length > 1 ? 'Cryptic clues' : 'Cryptic clue' }}</span>
                    <component :is="cardTask.riddles.length > 1 ? 'ol' : 'div'" class="task-card-riddles">
                        <component :is="cardTask.riddles.length > 1 ? 'li' : 'p'" v-for="r in cardTask.riddles" :key="r"
                            class="task-card-riddle" :class="{ cipher: isCipher(r) }">“{{ r }}”</component>
                    </component>
                </div>

                <p v-if="!cardTask.completed && whiteoutEnd(cardTask.category)" class="task-card-whiteout">
                    ❄ Whited out until {{ formatClock(whiteoutEnd(cardTask.category)!) }}: drops count for nothing until then.
                </p>

                <p v-if="!cardTask.completed && cardTask.sabotaged" class="task-card-sabotaged">
                    Sabotaged: it needs twice what the description says.
                </p>

                <template v-if="cardTask.parts.length">
                    <p v-if="isAlternatives(cardTask)" class="task-card-sources">Any one of these finishes it.</p>
                    <p v-else-if="anyMix(cardTask)" class="task-card-sources">Any of these count, repeats included.</p>
                    <!-- No sources: the description names any that aren't obvious. -->
                    <ul class="task-card-parts">
                        <!-- One item: a small chip. A part made of several items keeps a full
                             row, so its item icons and their names have room. -->
                        <template v-for="(p, i) in cardTask.parts" :key="p.name">
                        <!-- Alternatives: an "OR" between options, so they don't read as all needed. -->
                        <li v-if="i > 0 && isAlternatives(cardTask)" class="task-card-or" aria-hidden="true"><span>or</span></li>
                        <li class="task-card-part"
                            :class="{ got: partDone(p) || (p.need === null && p.count > 0), compound: partItems(p).length > 0 && !isAlternatives(cardTask),
                                pill: isAlternatives(cardTask) }">
                            <span class="task-card-slot">
                                <TaskIcon v-if="partIcon(p, cardTask)" :key="p.name" :icon="partIcon(p, cardTask)" :name="p.name" />
                                <span v-else class="task-card-glyph">{{ glyph(p) }}</span>
                            </span>
                            <span class="task-card-part-text">
                                <span class="task-card-part-name">{{ p.name }}</span>
                                <!-- What the part takes; hover (or tap) an icon for its name. -->
                                <span v-if="partItems(p).length" class="task-card-part-items">
                                    <span v-for="item in partItems(p)" :key="item" class="task-card-part-item" :aria-label="item"
                                        :class="{ picked: pickedItem === p.name + '|' + item }"
                                        @pointerenter="pickItem($event, p.name, item)" @pointerleave="dropItem"
                                        @pointerup="pickItem($event, p.name, item)">
                                        <TaskIcon :icon="wikiImageUrl(item)" :name="item" />
                                    </span>
                                    <!-- The picked item's name, beside the icons: no blank line kept for it. -->
                                    <span class="task-card-part-item-name">
                                        {{ pickedItem?.startsWith(p.name + '|') ? pickedItem.slice(p.name.length + 1) : '' }}
                                    </span>
                                </span>
                            </span>
                            <span v-if="isAlternatives(cardTask) ? optionTally(p) : partTally(p)" class="task-card-part-count">{{
                                isAlternatives(cardTask) ? optionTally(p) : partTally(p) }}</span>
                        </li>
                        </template>
                    </ul>
                </template>

                <p v-if="cardTask.completed" class="task-card-done">
                    Completed by <strong>{{ cardTask.completedBy ?? 'an admin' }}</strong>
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
import { mineFirst } from '@/utils/mineFirst'
import { useTeamTasks } from '@/composables/useTeamTasks'
import { teamColor } from '@/utils/teamColors'
import { partIcon, partItems, wikiImageUrl } from '@/utils/itemImage'
import { isAlternatives, isCipher, showsBar, taskPercent } from '@/utils/taskProgress'
import { pins, splitPinned, togglePin } from '@/utils/pinnedTasks'
import { inCategory, taskCategories } from '@/utils/taskCategories'
import { whitedOutUntil } from '@/utils/portSarim'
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
// Until it loads there's no total, and the cards show the count alone.
function doneCount(teamId: number) {
    return state.value?.teams.find((t) => t.id === teamId)?.completedTasks.length ?? 0
}
const taskTotal = computed(() => tasks.value.length)

// Closest to done first, so the tasks worth pushing are at the top.
// One group at a time ("Raids", "Slayer"), or everything. Kept when you switch
// teams, so you can compare the two sides' raids.
const categories = computed(() => taskCategories(tasks.value))
const picked = ref<string | null>(null)
const category = computed({
    get: () => (categories.value.some((c) => c.name === picked.value) ? picked.value : null),
    set: (v) => (picked.value = v),
})
const shown = computed(() => inCategory(tasks.value, category.value))

const todo = computed(() => shown.value.filter((t) => !t.completed).sort((a, b) => taskPercent(b) - taskPercent(a)))
// Pins are your own, so only on your own team's list. Pinned tasks sit above
// the rest until they're completed, then fall in with Completed as usual.
const canPin = computed(() => me.value !== null && viewedTeam.value === me.value.team)
const pinnedIds = computed(() => (canPin.value && me.value ? (pins.value[me.value.team] ?? []) : []))
const openSections = computed(() => {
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

// The hover card's progress ring: only for tasks that count up and aren't done.
const RING = 2 * Math.PI * 28
const cardRing = computed(() => {
    const t = cardTask.value
    return !!t && !t.completed && t.target > 1 && !isAlternatives(t)
})

/** The ring's badge: "1/3", or a percentage when the numbers are too long to fit. */
function shortCount(t: TaskView) {
    return t.target < 1000 ? `${t.done}/${t.target}` : `${taskPercent(t)}%`
}

const done = computed(() =>
    shown.value
        .filter((t) => t.completed)
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
)

// "Any 5 uniques": no part has a target of its own, so none is ever ticked off.
// Only worth saying when the task wants several: for one, the description
// already says any of them will do.
function anyMix(t: TaskView) {
    return t.target > 1 && t.parts.length > 1 && t.parts.every((p) => p.need === null)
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

// An option of an either-or task always shows how far along it is, "0/1"
// included, so every option ends the same way.
function optionTally(p: TaskPart): string | null {
    if (p.need === null) return partTally(p)
    return partDone(p) ? '✓' : `${Math.min(p.count, p.need)}/${p.need}`
}

// The item under a compound part whose name is showing: hovered with a mouse,
// or the last one tapped. As "part|item", so the same item in two parts differs.
const pickedItem = ref<string | null>(null)

function pickItem(e: PointerEvent, part: string, item: string) {
    if ((e.type === 'pointerenter') === (e.pointerType === 'mouse')) pickedItem.value = `${part}|${item}`
}

// A tapped name stays until the next tap; a finger "leaves" as soon as it lifts.
function dropItem(e: PointerEvent) {
    if (e.pointerType === 'mouse') pickedItem.value = null
}

function glyph(p: TaskPart) {
    return p.kind === 'combat_achievement' ? '★' : p.kind === 'part' || p.kind === 'option' ? '◆' : '⚔'
}

const TIME_FORMAT = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' })

function formatTime(ts: string) {
    const d = new Date(ts)
    return Number.isNaN(d.getTime()) ? ts : TIME_FORMAT.format(d)
}

// ── The hover card ──
// Information goes on hover; a tap opens it on touch screens, and a second tap
// (or one anywhere else) closes it.

const CARD_WIDTH = 340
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
    if (card.value?.id !== task.id) pickedItem.value = null
    card.value = { id: task.id, row, style: { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` } }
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
            else void show(task, e.currentTarget as HTMLElement)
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
