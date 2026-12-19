<template>
    <div class="crew">
        <p class="stats-hint">
            Who's playing and what they've been at in the last {{ crew?.windowMinutes ?? 30 }} minutes, read from
            Dink. Each activity lists the open tasks it helps, most specific first.
        </p>
        <p v-if="failed && !crew" class="stats-hint">Couldn't load the crew. Retrying…</p>

        <div v-if="crew" class="crew-teams">
            <section v-for="t in crew.teams" :key="t.id" class="crew-team" :style="{ '--team-color': teamColor(teams, t.id) }">
                <header class="crew-team-head">
                    <span class="crew-team-name">{{ t.name }}</span>
                    <span class="crew-team-count">{{ playingCount(t) }} playing</span>
                </header>

                <!-- Where the team's active players are right now, and how many open tasks that helps between them. -->
                <div v-if="teamFocus(t).length" class="crew-focus">
                    <div class="crew-focus-head">
                        <span class="crew-focus-label">Right now</span>
                        <span class="crew-focus-key">Open tasks helped</span>
                    </div>
                    <!-- Every spot, none folded away: the activity over who's there, its task count on the right. -->
                    <ul class="crew-focus-list">
                        <li v-for="f in teamFocus(t)" :key="f.title" :class="{ idle: !f.tasks }">
                            <!-- Pictured by the most specific task it helps, as on the Tasks tab; caskets by their tier. -->
                            <span class="crew-focus-slot">
                                <TaskIcon :icon="focusIcon(t.id, f)" :name="f.title" />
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
                </div>

                <article v-for="p in t.players" :key="p.name" class="crew-player" :class="p.status">
                    <div class="crew-player-head">
                        <span class="crew-dot" :title="STATUS[p.status]" />
                        <span class="crew-player-name">{{ p.name }}</span>
                        <span class="crew-player-meta">
                            <template v-if="p.status !== 'offline' && p.world">W{{ p.world }} · </template>
                            {{ p.status === 'offline' ? lastSeen(p) : STATUS[p.status] }}
                        </span>
                    </div>
                    <p v-if="p.accounts.length > 1" class="crew-alts">
                        Accounts: {{ p.accounts.join(', ') }}
                    </p>

                    <div v-for="(a, i) in p.activities" :key="a.kind + a.label" class="crew-activity" :class="{ minor: i > 0 }">
                        <p class="crew-activity-line">
                            <template v-if="i > 0">Also: </template>
                            <strong>{{ activityTitle(a) }}</strong>
                            <span class="crew-activity-count"> · {{ a.count }} in the last {{ crew.windowMinutes }} min</span>
                        </p>
                        <div v-if="i === 0 && a.helps.length" class="crew-helps">
                            <span v-for="h in splitHelps(a.helps).chips" :key="h.id" class="crew-help">
                                {{ h.name }}<span v-if="h.target > 1" class="crew-help-count">{{ h.done }}/{{ h.target }}</span>
                            </span>
                            <!-- The rest on hover; focusable so a tap opens it on touch screens. -->
                            <span v-if="splitHelps(a.helps).more.length" class="crew-more" tabindex="0">
                                + {{ splitHelps(a.helps).more.length }} more
                                <span class="crew-more-list" role="tooltip">
                                    <span v-for="h in splitHelps(a.helps).more" :key="h.id" class="crew-more-item">
                                        <span>{{ h.name }}</span>
                                        <span v-if="h.target > 1" class="crew-help-count">{{ h.done }}/{{ h.target }}</span>
                                    </span>
                                </span>
                            </span>
                        </div>
                        <p v-else-if="i === 0" class="crew-none">Doesn't move any open task.</p>
                    </div>

                    <p v-if="!p.activities.length" class="crew-none">
                        <template v-if="p.last">Last at <strong>{{ activityTitle(p.last) }}</strong>, {{ timeAgo(p.last.at, now) }}</template>
                        <template v-else-if="p.status !== 'offline'">Nothing from Dink yet this session.</template>
                        <template v-else>No Dink activity yet.</template>
                    </p>

                    <p v-for="c in p.credits.slice(0, 1)" :key="c.at" class="crew-credit">
                        Last counted: {{ c.name }} +{{ c.amount }}, {{ timeAgo(c.at, now) }}
                    </p>
                </article>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
import '@/assets/crew.css'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import * as api from '@/api/client'
import type { CrewPlayer, CrewView } from '@/api/types'
import TaskIcon from '@/components/TaskIcon.vue'
import { useGameData } from '@/composables/useGameData'
import { useTeamTaskLists } from '@/composables/useTeamTasks'
import { wikiImageUrl } from '@/utils/itemImage'
import { teamColor } from '@/utils/teamColors'
import { type CrewFocus, activityTitle, playingCount, splitHelps, teamFocus, timeAgo } from '@/utils/crew'

const STATUS = { active: 'Active', online: 'Online', offline: 'Offline' } as const

// Polled only while the tab is open: Dink activity isn't on the stream. A
// task completing does move the stream, so that refetches at once.
const POLL_MS = 30000

const { teams } = useGameData()
const crew = ref<CrewView | null>(null)
const failed = ref(false)
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
let request = 0

async function refresh() {
    const id = ++request
    try {
        const view = await api.getCrew()
        if (id !== request) return
        crew.value = view
        failed.value = false
    } catch {
        // Keeps the last view; the next poll tries again.
        failed.value = true
    }
    now.value = Date.now()
}

// Each team's tasks, for the icons in Right now.
const { lists: taskLists } = useTeamTaskLists(computed(() => crew.value?.teams.map((t) => t.id) ?? []))

// A cryptic task wears a clue scroll to keep its secret, and clue-drop tasks
// ("DT2 clue tiers") show one too: neither pictures a boss. Skip both for the
// first plain task; fall back to any icon at all.
const CLUE_ICON = /clue_scroll/i

function focusIcon(team: number, f: CrewFocus): string | null {
    if (f.tier) return wikiImageUrl(`Reward casket (${f.tier})`)
    const byId = new Map((taskLists.value[team] ?? []).map((task) => [task.id, task]))
    const tasks = f.helps.map((h) => byId.get(h.id)).filter((task) => task?.icon)
    const plain = tasks.find((task) => !task!.riddles.length && !CLUE_ICON.test(task!.icon!))
    return (plain ?? tasks[0])?.icon ?? null
}

function lastSeen(p: CrewPlayer) {
    const ago = timeAgo(p.lastSeen, now.value)
    return ago ? `Seen ${ago}` : 'Never seen'
}

onMounted(() => {
    refresh()
    timer = setInterval(() => {
        if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
})
onUnmounted(() => clearInterval(timer))
</script>
