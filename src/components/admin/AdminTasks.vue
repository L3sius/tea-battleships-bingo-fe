<template>
    <div v-if="overview" class="admin-pane">
        <AdminTeamPicker v-model="teamId" :detail="(id) => `${doneOf(id)}/${overview!.tasks.length} tasks done`" />

        <div class="admin-tasks" :style="{ '--team': teamId === null ? undefined : teamColorOf(teamId) }">
            <div class="admin-card admin-tasks-list">
                <input v-model="query" type="search" class="admin-input" placeholder="Search tasks…" aria-label="Search tasks" />
                <div v-if="categories.length" class="admin-chips" role="group" aria-label="Filter tasks by group">
                    <button type="button" class="admin-chip-btn" :aria-pressed="category === null" @click="category = null">All</button>
                    <button v-for="c in categories" :key="c.name" type="button" class="admin-chip-btn"
                        :aria-pressed="category === c.name" @click="category = category === c.name ? null : c.name">
                        {{ c.name }} <span class="admin-chip-count">{{ c.count }}</span>
                    </button>
                </div>

                <p v-if="!tasks.length" class="admin-hint">Loading tasks…</p>
                <p v-else-if="!open.length" class="admin-hint">No open task matches.</p>
                <!-- Progress creeps across the row, as on the public task list. -->
                <button v-for="t in open" :key="t.id" type="button" class="admin-task-row" :aria-pressed="selectedId === t.id"
                    :style="{ '--fill': taskPercent(t) + '%' }" @click="select(t)">
                    <TaskIcon :icon="t.icon" :name="t.name" />
                    <span class="admin-task-name">
                        {{ t.name }}<span v-if="t.sabotaged" class="admin-tag" title="Sabotaged: needs twice as much">×2</span><span
                            v-if="whiteoutEnd(t)" class="admin-tag" title="Whited out">❄</span>
                    </span>
                    <span class="admin-task-count">{{ t.done }}/{{ t.target }}</span>
                </button>

                <details v-if="done.length" class="admin-done">
                    <summary>Completed <span class="admin-chip-count">{{ done.length }}</span></summary>
                    <button v-for="t in done" :key="t.id" type="button" class="admin-task-row done" :aria-pressed="selectedId === t.id"
                        @click="select(t)">
                        <TaskIcon :icon="t.icon" :name="t.name" />
                        <span class="admin-task-name">✓ {{ t.name }}</span>
                        <span class="admin-task-count">{{ t.completedBy ?? 'admin' }}</span>
                    </button>
                </details>
            </div>

            <aside v-if="selected" class="admin-card admin-task-detail">
                <div class="admin-task-head">
                    <TaskIcon :icon="selected.icon" :name="selected.name" />
                    <div>
                        <h3 class="admin-task-title">{{ selected.name }}</h3>
                        <p class="admin-task-desc">{{ selected.description }}</p>
                        <p class="admin-task-progress">
                            <b>{{ selected.done.toLocaleString() }}</b> / {{ selected.target.toLocaleString() }} counted by Dink
                        </p>
                    </div>
                </div>

                <p v-if="!selected.completed && selected.sabotaged" class="admin-note">Sabotaged: it needs twice what the description says.</p>
                <p v-if="!selected.completed && whiteoutEnd(selected)" class="admin-note">
                    ❄ Whited out until {{ formatTime(whiteoutEnd(selected)!) }}: Dink drops count for nothing until then.
                </p>

                <!-- What Dink has counted, item by item, and who got it: the evidence for a hand completion. -->
                <section v-for="(s, i) in sections" :key="(s.title ?? '') + i" class="admin-task-section" :class="{ done: s.done }">
                    <p v-if="s.or" class="admin-hint">or</p>
                    <h4 v-if="s.title" class="admin-task-section-title">
                        {{ s.title }}<span v-if="s.tally" class="admin-chip-count">{{ s.tally }}</span>
                    </h4>
                    <ul class="admin-task-items">
                        <li v-for="r in s.rows" :key="r.name" :class="{ got: r.got }">
                            <span class="admin-task-item-name">{{ r.label }}</span>
                            <span v-for="c in r.who" :key="c.name" class="admin-chip">{{ c.name }}<b v-if="c.count"> {{ c.count }}</b></span>
                            <span v-if="r.tally" class="admin-task-item-tally">{{ r.tally }}</span>
                        </li>
                    </ul>
                </section>

                <p v-if="crew.length" class="admin-task-crew">
                    <span class="admin-label">Crew</span>
                    <span v-for="c in crew" :key="c.name" class="admin-chip">{{ c.name }}<b v-if="c.total !== null"> {{ c.total.toLocaleString() }}</b></span>
                </p>
                <p v-else-if="!selected.completed" class="admin-hint">Dink hasn’t counted anything for this task yet.</p>

                <p v-if="selected.completed" class="admin-task-done">
                    ✓ Completed by <strong>{{ selected.completedBy ?? 'an admin' }}</strong>
                    <template v-if="selected.completedAt"> on {{ formatTime(selected.completedAt) }}</template>
                </p>
                <div v-else class="admin-fix">
                    <p class="admin-fix-row">
                        <label class="admin-label" for="admin-credit">Credit</label>
                        <select id="admin-credit" v-model="credit" class="admin-input">
                            <option value="">No one</option>
                            <option v-for="m in members" :key="m" :value="m">{{ m }}<template v-if="m === crew[0]?.name"> (most counted)</template></option>
                        </select>
                    </p>
                    <!-- A missed drop on a task that needs several: add just that, not the whole task. -->
                    <form v-if="canAdd" class="admin-fix-row" @submit.prevent="addProgress">
                        <label class="admin-label" for="admin-amount">Add</label>
                        <input id="admin-amount" v-model.number="amount" type="number" min="1" :max="room" step="1"
                            class="admin-input admin-amount" />
                        <select v-if="keys.length" v-model="key" class="admin-input" aria-label="Counts towards">
                            <option v-for="k in keys" :key="k.name" :value="k.name">{{ k.name }}</option>
                        </select>
                        <span class="admin-hint">→ {{ preview.text }}<template v-if="preview.completes"> · completes it</template></span>
                        <button type="submit" class="admin-btn">Add</button>
                    </form>
                    <form class="admin-fix-row" @submit.prevent="complete">
                        <span v-if="canAdd" class="admin-hint">Or, if everything is in:</span>
                        <button type="submit" class="admin-btn primary">Complete for {{ teamName(teamId!) }}</button>
                    </form>
                </div>
            </aside>
            <aside v-else class="admin-card admin-task-detail empty">
                <p class="admin-hint">
                    Pick a task to see what Dink has counted for it and who got it, then complete it by hand if a drop
                    went missing.
                </p>
            </aside>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TaskView } from '@/api/types'
import AdminTeamPicker from '@/components/admin/AdminTeamPicker.vue'
import TaskIcon from '@/components/TaskIcon.vue'
import { useAdmin } from '@/composables/useAdmin'
import { useTeamTasks } from '@/composables/useTeamTasks'
import { canAddProgress, formatTime, matchesTask, progressKeys, progressPreview } from '@/utils/admin'
import { whitedOutUntil } from '@/utils/portSarim'
import { cardSections, crewLine } from '@/utils/taskCard'
import { inCategory, taskCategories } from '@/utils/taskCategories'
import { taskPercent } from '@/utils/taskProgress'

const { overview, run, ask, teamName, teamColorOf } = useAdmin()

const teamId = ref<number | null>(overview.value?.teams[0]?.id ?? null)
const { tasks } = useTeamTasks(teamId)

const doneOf = (id: number) => overview.value?.teams.find((t) => t.id === id)?.completedTasks.length ?? 0
const pubTeam = computed(() => overview.value?.state.teams.find((t) => t.id === teamId.value))
const members = computed(() => overview.value?.teams.find((t) => t.id === teamId.value)?.members.map((m) => m.name) ?? [])

const query = ref('')
const category = ref<string | null>(null)
const categories = computed(() => taskCategories(tasks.value))
const shown = computed(() => inCategory(tasks.value, category.value).filter((t) => matchesTask(t, query.value)))
// Closest to done first: those are the ones a missed drop most likely held up.
const open = computed(() => shown.value.filter((t) => !t.completed).sort((a, b) => taskPercent(b) - taskPercent(a)))
const done = computed(() => shown.value.filter((t) => t.completed))

function whiteoutEnd(t: TaskView) {
    return whitedOutUntil(pubTeam.value?.whiteouts ?? [], t.category, Date.now())
}

// By id, so the panel follows the task as progress reloads.
const selectedId = ref<string | null>(null)
const selected = computed(() => tasks.value.find((t) => t.id === selectedId.value) ?? null)
const sections = computed(() => (selected.value ? cardSections(selected.value) : []))
const crew = computed(() => (selected.value ? crewLine(selected.value) : []))
const credit = ref('')

// Adding a missed drop: how many, and which item, boss or part it counts towards.
const amount = ref(1)
const key = ref<string | null>(null)
const keys = computed(() => (selected.value ? progressKeys(selected.value) : []))
const canAdd = computed(() => !!selected.value && canAddProgress(selected.value))
const room = computed(() => {
    const t = selected.value
    if (!t) return 1
    return keys.value.find((k) => k.name === key.value)?.room ?? t.target - t.done
})
const preview = computed(() => (selected.value ? progressPreview(selected.value, key.value, amount.value || 0) : { text: '', completes: false }))

// A part that fills up after a reload leaves the list; move on to one that still takes more.
watch(keys, (ks) => {
    if (!ks.some((k) => k.name === key.value)) key.value = ks[0]?.name ?? null
    if (amount.value > room.value) amount.value = Math.max(1, room.value)
})

function select(t: TaskView) {
    selectedId.value = t.id
    amount.value = 1
    key.value = progressKeys(t)[0]?.name ?? null
    // Whoever Dink counted most for it is the likeliest one to credit.
    const top = t.crew[0]?.name
    credit.value = top && members.value.includes(top) ? top : ''
}

watch(teamId, () => {
    selectedId.value = null
    category.value = null
})

async function addProgress() {
    const t = selected.value
    const team = teamId.value
    if (!t || team === null) return
    const n = Math.min(Math.max(1, Math.floor(amount.value || 1)), room.value)
    const who = credit.value || undefined
    const what = key.value ? `${key.value}${n > 1 ? ` ×${n}` : ''}` : n.toLocaleString()
    // Finishing the task pays out a bullet, so that one gets a second look.
    if (preview.value.completes) {
        const ok = await ask({
            title: `Add ${what} to “${t.name}”?`,
            body: `That completes it for ${teamName(team)} and gives them a bullet${who ? `, credited to ${who}` : ''}.`,
            confirmLabel: 'Add and complete',
        })
        if (!ok) return
    }
    run(
        { type: 'add_progress', team, task: t.id, key: key.value ?? undefined, amount: n, member: who },
        `Added ${what} to ${t.name} for ${teamName(team)}`,
    )
    amount.value = 1
}

async function complete() {
    const t = selected.value
    const team = teamId.value
    if (!t || team === null) return
    const who = credit.value || undefined
    const ok = await ask({
        title: `Complete “${t.name}” for ${teamName(team)}?`,
        body: `It gives them a bullet${who ? ` and credits ${who}` : ', credited to no one'}.`,
        confirmLabel: 'Complete',
    })
    if (ok) run({ type: 'complete_task', team, task: t.id, member: who }, `Completed ${t.name} for ${teamName(team)}`)
}
</script>
