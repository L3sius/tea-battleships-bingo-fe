<template>
    <!-- Progress as a ring round the task's icon, with the count on a badge. -->
    <div class="task-card-head">
        <!-- Collapses only when there's neither an icon nor progress to ring. -->
        <span class="task-card-ring" :class="{ 'no-icon': !task.icon && !cardRing, done: task.completed }">
            <svg v-if="cardRing" viewBox="0 0 64 64" aria-hidden="true">
                <circle class="task-card-ring-track" cx="32" cy="32" r="28" />
                <circle class="task-card-ring-fill" cx="32" cy="32"
                    r="28" :stroke-dasharray="`${(RING * taskPercent(task)) / 100} ${RING}`" />
            </svg>
            <TaskIcon :key="task.id" :icon="task.icon" :name="task.name" />
            <b v-if="cardRing" class="task-card-ring-count">{{ shortCount(task) }}</b>
        </span>
        <span class="task-card-title">
            <span class="task-card-name">{{ task.name }}</span>
            <span class="task-card-desc">{{ task.description }}</span>
            <span v-if="cardRing && task.target >= 1000" class="task-card-progress-text">
                {{ task.done.toLocaleString() }} / {{ task.target.toLocaleString() }}
            </span>
        </span>
    </div>

    <!-- The puzzle apart from the steps, so it's clear which is which. -->
    <div v-if="task.riddles.length" class="task-card-clue">
        <span class="task-card-clue-label">{{ task.riddles.length > 1 ? 'Cryptic clues' : 'Cryptic clue' }}</span>
        <component :is="task.riddles.length > 1 ? 'ol' : 'div'" class="task-card-riddles">
            <component :is="task.riddles.length > 1 ? 'li' : 'p'" v-for="r in task.riddles" :key="r"
                class="task-card-riddle" :class="{ cipher: isCipher(r) }">“{{ r }}”</component>
        </component>
    </div>

    <p v-if="whiteoutUntil" class="task-card-whiteout">
        ❄ Whited out until {{ formatClock(whiteoutUntil) }}: drops count for nothing until then.
    </p>

    <p v-if="!task.completed && task.sabotaged" class="task-card-sabotaged">
        Sabotaged: it needs twice what the description says.
    </p>

    <template v-if="cardSecs.length">
        <p v-if="isAlternatives(task)" class="task-card-sources">Any one of these finishes it.</p>
        <p v-else-if="anyMix(task)" class="task-card-sources">Any of these count, repeats included.</p>
        <!-- Every item in sight: picture, name, how many dropped and who got
             them. Long lists come in sections (per owner, kind or part). -->
        <template v-for="(s, i) in cardSecs" :key="(s.title ?? '') + i">
            <div v-if="s.or" class="task-card-or" aria-hidden="true"><span>or</span></div>
            <section class="task-card-section" :class="{ done: s.done }">
                <h5 v-if="s.title" class="task-card-section-head">
                    <span class="task-card-section-title">{{ s.title }}</span>
                    <span v-if="s.tally" class="task-card-section-tally">{{ s.tally }}</span>
                </h5>
                <ul v-if="s.rows.length" class="task-card-items">
                    <!-- Two or more holders take the whole line, so their pills sit side by side
                         instead of stacking down a half-width tile and cutting off its name. -->
                    <li v-for="r in s.rows" :key="r.name" class="task-card-item"
                        :class="{ got: r.got, wide: r.part?.kind === 'part' || r.part?.kind === 'option' || r.who.length > 1 }" :title="r.name">
                        <span class="task-card-slot">
                            <TaskIcon v-if="rowIcon(r)" :key="r.name" :icon="rowIcon(r)" :name="r.name" />
                            <span v-else class="task-card-glyph">{{ r.part ? glyph(r.part) : '◆' }}</span>
                        </span>
                        <span class="task-card-item-text">
                            <span class="task-card-item-name">{{ r.label }}</span>
                            <!-- Who got it: a small pill each, wrapping onto more lines for a big crew. -->
                            <span v-if="r.who.length" class="task-card-item-who">
                                <span v-for="c in r.who" :key="c.name" class="task-card-credit">{{ c.name }}<b v-if="c.count">{{ c.count }}</b></span>
                            </span>
                        </span>
                        <!-- How many, big on the right, centred down the row. -->
                        <span v-if="r.tally" class="task-card-item-count">{{ r.tally }}</span>
                    </li>
                </ul>
            </section>
        </template>
    </template>

    <!-- Everyone who helped, most first. -->
    <div v-if="cardCrew.length" class="task-card-crew">
        <span class="task-card-crew-label">Crew</span>
        <span v-for="c in cardCrew" :key="c.name" class="task-card-crew-chip">
            {{ c.name }}<b v-if="c.total !== null">{{ c.total.toLocaleString() }}</b>
        </span>
    </div>

    <p v-if="task.completed" class="task-card-done">
        ✓ Completed by <strong>{{ task.completedBy ?? 'an admin' }}</strong>
        <template v-if="task.completedAt"> at {{ formatTime(task.completedAt) }}</template>
    </p>
</template>

<script setup lang="ts">
// The body of a task's card: its progress ring, clue, every item with who got it, and the crew.
// TaskList shows it beside a hovered row; the tour shows its example tasks with it.
import '@/assets/taskList.css'
import { computed } from 'vue'
import type { TaskPart, TaskView } from '@/api/types'
import { partIcon, wikiImageUrl } from '@/utils/itemImage'
import { type CardRow, cardSections, crewLine } from '@/utils/taskCard'
import { isAlternatives, isCipher, taskPercent } from '@/utils/taskProgress'
import TaskIcon from '@/components/TaskIcon.vue'

const props = defineProps<{
    task: TaskView
    /** When an enemy whiteout on the task's category ends, while it's on and the task is open. */
    whiteoutUntil?: string | null
}>()

// The progress ring: only for tasks that count up and aren't done.
const RING = 2 * Math.PI * 28
const cardRing = computed(() => !props.task.completed && props.task.target > 1 && !isAlternatives(props.task))

/** The ring's badge: "1/3", or a percentage when the numbers are too long to fit. */
function shortCount(t: TaskView) {
    return t.target < 1000 ? `${t.done}/${t.target}` : `${taskPercent(t)}%`
}

// "Any 5 uniques": no part has a target of its own, so none is ever ticked off.
// Only worth saying when the task wants several: for one, the description
// already says any of them will do.
function anyMix(t: TaskView) {
    return t.target > 1 && t.parts.length > 1 && t.parts.every((p) => p.need === null)
}

const cardSecs = computed(() => cardSections(props.task))
const cardCrew = computed(() => crewLine(props.task))

/** An item's picture by the name shown (a folded variant shows the plain item); other parts bring their own. */
function rowIcon(r: CardRow) {
    if (!r.part || r.part.kind === 'item' || r.part.kind === 'pet') return r.part?.icon ?? wikiImageUrl(r.name)
    return partIcon(r.part, props.task)
}

function glyph(p: TaskPart) {
    return p.kind === 'combat_achievement' ? '★' : p.kind === 'part' || p.kind === 'option' ? '◆' : '⚔'
}

const TIME_FORMAT = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' })
const CLOCK_FORMAT = new Intl.DateTimeFormat([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function formatTime(ts: string) {
    const d = new Date(ts)
    return Number.isNaN(d.getTime()) ? ts : TIME_FORMAT.format(d)
}

function formatClock(ts: string) {
    return CLOCK_FORMAT.format(new Date(ts))
}
</script>
