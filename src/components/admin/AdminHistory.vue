<template>
    <div v-if="overview" class="admin-pane">
        <section class="admin-card">
            <h2 class="admin-section-title">History</h2>
            <p class="admin-hint">
                The last {{ overview.journal.length }} entries, newest first. Undo removes one entry and replays the
                rest; anything that depended on it (a shot fired with the bullet it gave) is undone too.
            </p>

            <div class="admin-filters">
                <div class="admin-chips" role="group" aria-label="Filter by kind">
                    <button v-for="f in FILTERS" :key="f.key" type="button" class="admin-chip-btn" :aria-pressed="kind === f.key"
                        @click="kind = f.key">
                        {{ f.label }} <span class="admin-chip-count">{{ countOf(f.key) }}</span>
                    </button>
                </div>
                <div class="admin-chips" role="group" aria-label="Filter by team">
                    <button type="button" class="admin-chip-btn" :aria-pressed="team === null" @click="team = null">Both teams</button>
                    <button v-for="t in overview.teams" :key="t.id" type="button" class="admin-chip-btn" :aria-pressed="team === t.id"
                        :style="{ '--team': teamColorOf(t.id) }" @click="team = team === t.id ? null : t.id">
                        {{ t.name }}
                    </button>
                </div>
            </div>

            <p v-if="!lines.length" class="admin-hint">Nothing here matches.</p>
            <table v-else class="admin-table admin-history">
                <tbody>
                    <tr v-for="l in lines" :key="l.seq">
                        <td class="admin-history-seq">#{{ l.seq }}</td>
                        <td class="admin-history-time">{{ formatTime(l.at) }}</td>
                        <td><span class="admin-kind" :class="l.kind">{{ KIND_LABELS[l.kind] }}</span></td>
                        <td class="admin-history-text">
                            <span v-if="l.team !== null" class="admin-team-dot" :style="{ background: teamColorOf(l.team) }"
                                :title="teamName(l.team)" />{{ l.text }}
                        </td>
                        <td class="admin-row-end">
                            <button type="button" class="admin-link danger" @click="undo(l)">Undo</button>
                        </td>
                    </tr>
                </tbody>
            </table>
        </section>
    </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAdmin } from '@/composables/useAdmin'
import { formatTime, type JournalKind, type JournalLine } from '@/utils/admin'

const { overview, history, ask, revert, teamName, teamColorOf } = useAdmin()

const KIND_LABELS: Record<JournalKind, string> = {
    roster: 'Roster',
    fleet: 'Fleet',
    game: 'Game',
    fix: 'Admin',
    dink: 'Dink',
    shot: 'Shot',
    shop: 'Shop',
    other: 'Other',
}

type FilterKey = 'all' | 'fix' | 'dink' | 'play' | 'setup'

const FILTERS: { key: FilterKey; label: string; kinds: JournalKind[] | null }[] = [
    { key: 'all', label: 'All', kinds: null },
    { key: 'fix', label: 'Admin fixes', kinds: ['fix'] },
    { key: 'dink', label: 'Dink', kinds: ['dink'] },
    { key: 'play', label: 'Shots & shop', kinds: ['shot', 'shop'] },
    { key: 'setup', label: 'Roster, fleet & game', kinds: ['roster', 'fleet', 'game', 'other'] },
]

const kind = ref<FilterKey>('all')
const team = ref<number | null>(null)

const byTeam = computed(() => history.value.filter((l) => team.value === null || l.team === team.value))

function inFilter(l: JournalLine, key: FilterKey) {
    const kinds = FILTERS.find((f) => f.key === key)?.kinds
    return !kinds || kinds.includes(l.kind)
}

const countOf = (key: FilterKey) => byTeam.value.filter((l) => inFilter(l, key)).length
const lines = computed(() => byTeam.value.filter((l) => inFilter(l, kind.value)))

async function undo(l: JournalLine) {
    const ok = await ask({
        title: `Undo #${l.seq}?`,
        body: `${l.text}. Anything that depended on it is undone too.`,
        confirmLabel: 'Undo',
        danger: true,
    })
    if (ok) revert(l.seq)
}
</script>
