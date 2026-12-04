<template>
    <div v-if="overview && team && pub" class="admin-pane">
        <AdminTeamPicker v-model="teamId" :detail="(id) => `${goldOf(id)} gold`" />

        <div class="admin-shop" :style="{ '--team': teamColorOf(team.id) }">
            <section class="admin-card">
                <h2 class="admin-section-title">{{ possessive(team.name) }} purse</h2>
                <p class="admin-purse">
                    <span class="admin-gold"><b>{{ pub.gold }}</b> gold</span>
                    <span><b>{{ pub.bullets }}</b> {{ pub.bullets === 1 ? 'bullet' : 'bullets' }}</span>
                </p>
                <p class="admin-hint">Bought so far: {{ boughtSummary }}</p>

                <form class="admin-inline" @submit.prevent="adjustGold">
                    <input v-model.number="goldInput" type="number" step="1" class="admin-input admin-narrow" placeholder="± gold"
                        aria-label="Gold to give, or negative to take" />
                    <button type="submit" class="admin-btn" :disabled="!goldAmount">
                        {{ goldAmount < 0 ? `Take ${-goldAmount} gold` : goldAmount ? `Give ${goldAmount} gold` : 'Adjust gold' }}
                    </button>
                </form>

                <h3 class="admin-subtitle">Active effects</h3>
                <p v-if="!effects.length" class="admin-hint">Nothing from Port Sarim is acting on {{ team.name }} right now.</p>
                <ul v-else class="admin-effects">
                    <li v-for="e in effects" :key="e.value">
                        <span>{{ e.label }}</span>
                        <button type="button" class="admin-link danger" @click="clear(e.value, e.label)">Clear</button>
                    </li>
                </ul>
            </section>

            <section class="admin-card">
                <h2 class="admin-section-title">Give an item free</h2>
                <p class="admin-hint">It works as if {{ team.name }} bought it, without gold or stock. It shows in the public Port Sarim log.</p>
                <div class="admin-items" role="group" aria-label="Item to give">
                    <button v-for="i in items" :key="i.key" type="button" class="admin-item" :aria-pressed="item?.key === i.key"
                        @click="pick(i)">
                        <ItemIcon :src="ITEM_INFO[i.key].icon" alt="" />
                        <span>{{ ITEM_INFO[i.key].name }}</span>
                    </button>
                </div>

                <template v-if="item">
                    <p class="admin-hint">{{ ITEM_INFO[item.key].blurb(item) }}</p>

                    <p v-if="item.bullet && pub.bullets < 1" class="admin-note">
                        A {{ ITEM_INFO[item.key].name }} still costs a bullet, and {{ team.name }} has none.
                    </p>

                    <form v-else-if="item.key === 'whiteout'" class="admin-inline" @submit.prevent="give(null, category)">
                        <select v-model="category" class="admin-input" aria-label="Enemy category">
                            <option value="" disabled>Bury which {{ enemy?.name }} category…</option>
                            <option v-for="c in whiteoutOptions" :key="c.name" :value="c.name">{{ c.name }} ({{ c.open }} open)</option>
                        </select>
                        <button type="submit" class="admin-btn primary" :disabled="!category">Give Whiteout</button>
                    </form>

                    <div v-else-if="item.target === 'none'">
                        <button type="button" class="admin-btn primary" @click="give(null, null)">
                            Give {{ ITEM_INFO[item.key].name }}
                        </button>
                    </div>

                    <div v-else-if="aimOwner !== null && rules" class="admin-aim">
                        <p class="admin-board-title">
                            {{ ITEM_INFO[item.key].aimHint }} in
                            <span :style="{ color: teamColorOf(aimOwner) }">{{ possessive(teamName(aimOwner)) }} waters</span>
                        </p>
                        <div class="admin-board-frame" :style="{ '--cols': rules.board.width, '--rows': rules.board.height }">
                            <BattleshipBoard :owner-id="aimOwner" :teams="teams" :shape="rules.board" :shots="shots"
                                :fleet="fleets.find((f) => f.teamId === aimOwner)?.ships ?? []" :own-ships="secretShips(aimOwner)"
                                :decoys="secretDecoys(aimOwner)" :shields="shieldsOf(aimOwner)" :sonars="sonarsInto(aimOwner)"
                                :aim="boardAim" @aim="(coord) => give(coord, null)" @aim-hover="aimHover = $event" />
                        </div>
                        <p class="admin-aim-foot" :class="{ bad: aimNote?.problem }" aria-live="polite">
                            <template v-if="aimNote">
                                {{ aimNote.coord }}<template v-if="aimNote.span"> · {{ aimNote.span }}</template> ·
                                {{ aimNote.problem ?? 'click to give it here' }}
                            </template>
                            <template v-else>Point at the board to aim</template>
                        </p>
                    </div>
                </template>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ShopItem, ShopReset } from '@/api/types'
import AdminTeamPicker from '@/components/admin/AdminTeamPicker.vue'
import BattleshipBoard from '@/components/BattleshipBoard.vue'
import ItemIcon from '@/components/ItemIcon.vue'
import { useAdmin } from '@/composables/useAdmin'
import { useGameData } from '@/composables/useGameData'
import { useTeamTasks } from '@/composables/useTeamTasks'
import { fleetsOf, opponentOf, shotsOf, teamsOf } from '@/utils/gameModel'
import {
    aimProblem,
    aimSpan,
    barrageCells,
    footprint,
    ITEM_INFO,
    sonarsBy,
    whiteoutChoices,
    type AimContext,
    type BoardAim,
} from '@/utils/portSarim'
import { possessive } from '@/utils/possessive'

const { overview, revealSecrets, run, ask, teamName, teamColorOf } = useAdmin()
const { rules } = useGameData()

const teamId = ref<number | null>(overview.value?.teams[0]?.id ?? null)
const team = computed(() => overview.value?.teams.find((t) => t.id === teamId.value) ?? null)
const pub = computed(() => overview.value?.state.teams.find((t) => t.id === teamId.value) ?? null)
const enemyId = computed(() => (teamId.value === null ? null : opponentOf(overview.value?.state ?? null, teamId.value)))
const enemy = computed(() => overview.value?.state.teams.find((t) => t.id === enemyId.value) ?? null)

const goldOf = (id: number) => overview.value?.state.teams.find((t) => t.id === id)?.gold ?? 0

// The board straight from the overview: no animations or in-flight masking here.
const teams = computed(() => teamsOf(overview.value?.state ?? null))
const shots = computed(() => shotsOf(overview.value?.state ?? null))
const fleets = computed(() => fleetsOf(overview.value?.state ?? null))

const items = computed(() => rules.value?.shop.items ?? [])

const boughtSummary = computed(() => {
    const bought = (pub.value?.stock ?? []).filter((s) => s.left < (items.value.find((i) => i.key === s.item)?.stock ?? 0))
    return bought.map((s) => ITEM_INFO[s.item].name).join(', ') || 'nothing'
})

// ── Gold ──

const goldInput = ref<number | ''>('')
const goldAmount = computed(() => (Number.isInteger(goldInput.value) ? Number(goldInput.value) : 0))

async function adjustGold() {
    const t = team.value
    const amount = goldAmount.value
    if (!t || !amount) return
    const done = amount > 0 ? `Gave ${t.name} ${amount} gold` : `Took ${-amount} gold from ${t.name}`
    if (await run({ type: 'adjust_gold', team: t.id, amount }, done)) goldInput.value = ''
}

// ── Active effects: only what there is to clear right now ──

const effects = computed(() => {
    const p = pub.value
    const t = team.value
    if (!p || !t) return []
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
    const out: { value: ShopReset; label: string }[] = []
    if (p.shields.length) out.push({ value: 'shields', label: `${plural(p.shields.length, 'shield')} up` })
    const decoys = t.decoys.filter((d) => !d.hit)
    if (decoys.length) {
        // A decoy's cell is secret: only with positions shown.
        const where = revealSecrets.value ? ` at ${decoys.map((d) => d.coord).join(', ')}` : ''
        out.push({ value: 'decoys', label: `${plural(decoys.length, 'unhit decoy')}${where}` })
    }
    if (p.frozenShots) out.push({ value: 'frozen_powder', label: `Frozen powder: ${plural(p.frozenShots, 'shot')} may misfire` })
    if (p.snowBlind) out.push({ value: 'snow_blind', label: `Snow blind for ${plural(p.snowBlind, 'shot')}` })
    if (p.plundered) out.push({ value: 'plunder', label: `Next ${plural(p.plundered, 'bullet')} plundered` })
    if (p.doubleDown) out.push({ value: 'double_down', label: `Double down for ${plural(p.doubleDown, 'task')}` })
    if (p.lifeboats) out.push({ value: 'lifeboat', label: `${plural(p.lifeboats, 'lifeboat')} waiting for a wreck` })
    if (p.whiteouts.length) out.push({ value: 'whiteout', label: `Whiteout on ${p.whiteouts.map((w) => w.category).join(', ')}` })
    if (p.sabotaged.length) out.push({ value: 'sabotage', label: `${plural(p.sabotaged.length, 'task')} sabotaged` })
    return out
})

async function clear(what: ShopReset, label: string) {
    const t = team.value
    if (!t) return
    const ok = await ask({
        title: `Clear this from ${t.name}?`,
        body: `${label}. It shows in the public Port Sarim log.`,
        confirmLabel: 'Clear',
        danger: true,
    })
    if (ok) run({ type: 'reset_shop', team: t.id, what }, `Cleared it from ${t.name}`)
}

// ── Giving an item ──

const item = ref<ShopItem | null>(null)
const category = ref('')
const aimHover = ref<string | null>(null)

/** Picks an item, or puts it down when it's picked again (or with null). */
function pick(i: ShopItem | null) {
    item.value = i && item.value?.key !== i.key ? i : null
    category.value = ''
    aimHover.value = null
}

watch(teamId, () => pick(null))

const { tasks: enemyTasks } = useTeamTasks(enemyId)
const whiteoutOptions = computed(() => whiteoutChoices(enemyTasks.value, enemy.value?.whiteouts ?? []))

/** The waters the item aims at. */
const aimOwner = computed(() => {
    if (!item.value || item.value.target === 'none') return null
    return item.value.target === 'own' ? teamId.value : enemyId.value
})

const secretShips = (owner: number) => (revealSecrets.value ? (overview.value?.teams.find((t) => t.id === owner)?.ships ?? null) : null)
const secretDecoys = (owner: number) => (revealSecrets.value ? (overview.value?.teams.find((t) => t.id === owner)?.decoys ?? null) : null)
const shieldsOf = (owner: number) => overview.value?.state.teams.find((t) => t.id === owner)?.shields ?? []

function sonarsInto(owner: number) {
    const s = overview.value?.state
    const attacker = s ? opponentOf(s, owner) : null
    return s && attacker !== null ? sonarsBy(s.ledger, attacker) : []
}

// With positions hidden the ship and decoy cells stay out of the checks too, or
// a refusal would give them away; the server still refuses a bad decoy cell.
const boardAim = computed<BoardAim | null>(() => {
    const i = item.value
    const owner = aimOwner.value
    const shape = rules.value?.board
    if (!i || owner === null || !shape) return null
    const ctx: AimContext = {
        shape,
        firedAt: new Set(shots.value.filter((s) => s.targetTeamId === owner).map((s) => s.coord)),
        shielded: new Set(shieldsOf(owner).flatMap((s) => s.cells)),
        ownShipCells: new Set((secretShips(owner) ?? []).flatMap((s) => s.cells ?? [])),
        decoys: new Set((secretDecoys(owner) ?? []).map((d) => d.coord)),
    }
    return {
        footprint: (coord) => (i.key === 'barrage' ? barrageCells(i, coord, ctx) : footprint(i, coord, shape)),
        problem: (coord) => aimProblem(i, coord, ctx),
        label: `Click to give the ${ITEM_INFO[i.key].name} here`,
    }
})

const aimNote = computed(() => {
    const coord = aimHover.value
    const aim = boardAim.value
    if (!coord || !aim) return null
    return { coord, span: aimSpan(aim.footprint(coord)), problem: aim.problem(coord) }
})

async function give(target: string | null, cat: string | null) {
    const i = item.value
    const t = team.value
    if (!i || !t) return
    const name = ITEM_INFO[i.key].name
    const where = target ? ` at ${target}` : cat ? ` on ${possessive(enemy.value?.name ?? 'the enemy')} ${cat} tasks` : ''
    const ok = await ask({
        title: `Give ${t.name} a free ${name}${where}?`,
        body: i.bullet ? 'It still spends one of their bullets.' : 'It takes effect at once.',
        confirmLabel: `Give ${name}`,
    })
    if (!ok) return
    const action = { type: 'give_item' as const, team: t.id, item: i.key, target: target ?? undefined, category: cat ?? undefined }
    if (await run(action, `Gave ${t.name} a free ${name}${where}`)) pick(null)
}
</script>
