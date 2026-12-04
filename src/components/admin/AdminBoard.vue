<template>
    <div v-if="overview && rules" class="admin-pane">
        <!-- Spoiler-free by default: the public board until the admin chooses to look. -->
        <div class="admin-card admin-spoiler" :class="{ shown: revealSecrets }">
            <p v-if="!revealSecrets">
                Ship and decoy positions are hidden, so admins who also play stay spoiler-free. The boards show only what
                everyone can see.
            </p>
            <p v-else>Showing every ship and decoy. Hide them again before you share your screen.</p>
            <button type="button" class="admin-btn" :class="revealSecrets ? 'primary' : ''" @click="revealSecrets = !revealSecrets">
                {{ revealSecrets ? 'Hide positions' : 'Show positions' }}
            </button>
        </div>

        <div class="admin-boards">
            <section v-for="t in overview.teams" :key="t.id" class="admin-card admin-board" :style="{ '--team': teamColorOf(t.id) }">
                <h2 class="admin-board-title">
                    <span :style="{ color: teamColorOf(t.id) }">{{ possessive(t.name) }} waters</span>
                    <span class="admin-hint">{{ afloat(t.id) }}</span>
                </h2>
                <div class="admin-board-frame" :style="{ '--cols': rules.board.width, '--rows': rules.board.height }">
                    <BattleshipBoard :owner-id="t.id" :teams="teams" :shape="rules.board" :shots="shots"
                        :fleet="fleets.find((f) => f.teamId === t.id)?.ships ?? []" :own-ships="revealSecrets ? t.ships : null"
                        :decoys="revealSecrets ? t.decoys : null" :shields="shieldsOf(t.id)" :sonars="sonarsInto(t.id)" />
                </div>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import BattleshipBoard from '@/components/BattleshipBoard.vue'
import { useAdmin } from '@/composables/useAdmin'
import { useGameData } from '@/composables/useGameData'
import { fleetsOf, opponentOf, shotsOf, teamsOf } from '@/utils/gameModel'
import { sonarsBy } from '@/utils/portSarim'
import { possessive } from '@/utils/possessive'

const { overview, revealSecrets, teamColorOf } = useAdmin()
const { rules } = useGameData()

const teams = computed(() => teamsOf(overview.value?.state ?? null))
const shots = computed(() => shotsOf(overview.value?.state ?? null))
const fleets = computed(() => fleetsOf(overview.value?.state ?? null))

const shieldsOf = (owner: number) => overview.value?.state.teams.find((t) => t.id === owner)?.shields ?? []

function sonarsInto(owner: number) {
    const s = overview.value?.state
    const attacker = s ? opponentOf(s, owner) : null
    return s && attacker !== null ? sonarsBy(s.ledger, attacker) : []
}

function afloat(owner: number) {
    const fleet = fleets.value.find((f) => f.teamId === owner)?.ships ?? []
    return `${fleet.filter((s) => !s.sunk).length} of ${fleet.length} ships afloat`
}
</script>
