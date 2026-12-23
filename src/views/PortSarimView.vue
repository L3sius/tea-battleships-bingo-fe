<template>
    <div class="port-sarim">
        <header class="ps-header">
            <div class="ps-title">
                <h1>Port Sarim</h1>
                <p class="ps-tagline">Frozen docks, open till late. Spend your gold on anything that floats, explodes or lies.</p>
            </div>
            <div v-if="state?.phase !== 'setup' && purses.length" class="ps-purses">
                <div v-for="p in purses" :key="p.id" class="ps-purse" :class="{ mine: p.id === me?.team }">
                    <!-- Your own team flies its pennant, like "Waters of" on the board. -->
                    <span v-if="p.id === me?.team" class="ps-purse-pennant" :style="{ background: p.color }">
                        <small>Your</small>{{ p.name }}
                    </span>
                    <span v-else class="ps-purse-name" :style="{ color: p.color }">{{ p.name }}</span>
                    <span class="ps-purse-gold">{{ p.gold }} gold</span>
                    <span class="ps-purse-bullets">{{ bulletCount(p.bullets, state?.bulletCap) }}</span>
                    <span v-if="p.frozenShots" class="ps-effect"
                        :title="`Each of ${possessive(p.name)} next ${p.frozenShots} shots may misfire`"><ItemIcon :src="ITEM_INFO.frozen_powder.icon" alt="" />{{ p.frozenShots }}</span>
                    <span v-if="p.snowBlind" class="ps-effect"
                        :title="`${possessive(p.name)} next ${p.snowBlind === 1 ? 'shot lands' : p.snowBlind + ' shots land'} on a random cell`"><ItemIcon :src="ITEM_INFO.snow_blind.icon" alt="" />{{ p.snowBlind }}</span>
                    <span v-if="p.plundered" class="ps-effect"
                        :title="`Pirates are waiting to take ${possessive(p.name)} next ${p.plundered === 1 ? 'bullet' : p.plundered + ' bullets'}`"><ItemIcon :src="ITEM_INFO.plunder.icon" alt="" />{{ p.plundered }}</span>
                    <span v-if="p.doubleDown" class="ps-effect"
                        :title="`${possessive(p.name)} next ${p.doubleDown === 1 ? 'task pays' : p.doubleDown + ' tasks pay'} two bullets`"><ItemIcon :src="ITEM_INFO.double_down.icon" alt="" />{{ p.doubleDown }}</span>
                    <span v-if="p.lifeboats" class="ps-effect"
                        :title="`A lifeboat waits to escape ${possessive(p.name)} next sunk ship`"><ItemIcon :src="ITEM_INFO.lifeboat.icon" alt="" />{{ p.lifeboats }}</span>
                    <span v-if="p.shields" class="ps-effect" :title="`${p.name} has ${p.shields} shield${p.shields === 1 ? '' : 's'} up`"><ItemIcon :src="ITEM_INFO.shield.icon" alt="" />{{ p.shields }}</span>
                    <span v-for="w in p.whiteouts" :key="w.category" class="ps-effect"
                        :title="`${possessive(p.name)} ${w.category} tasks count for nothing until ${timeOf(w.until)}`"><ItemIcon :src="ITEM_INFO.whiteout.icon" alt="" />{{ w.category }}</span>
                    <span v-if="p.sabotaged" class="ps-effect"
                        :title="`${p.sabotaged} of ${possessive(p.name)} tasks were sabotaged and need twice as much`"><ItemIcon :src="ITEM_INFO.sabotage.icon" alt="" />{{ p.sabotaged }}</span>
                </div>
            </div>
        </header>

        <p v-if="!items.length && rules" class="ps-closed">Port Sarim is closed for this event.</p>

        <template v-else>
            <!-- The stock is public from the first day, but nothing sells until the fleets are out. -->
            <p v-if="state?.phase === 'setup'" class="ps-note">Look around: trading opens when the battle starts.</p>
            <p v-else-if="state?.phase === 'finished'" class="ps-note">The game is over. The docks are quiet.</p>
            <p v-else-if="!me" class="ps-note">Log in with your team code to trade.</p>

            <div class="ps-layout">
                <!-- Independent columns (masonry): an open card slides only its own column down. -->
                <section ref="shopEl" class="ps-shop" :style="{ '--shop-cols': shopCols }">
                    <div v-for="(col, ci) in shopColumns" :key="ci" class="ps-shop-col">
                    <article v-for="item in col" :key="item.key" class="ps-item" :data-item="item.key"
                        :class="{ aiming: aiming?.item.key === item.key, confirming: confirming?.item.key === item.key }">
                        <div class="ps-item-head">
                            <span class="ps-item-icon" aria-hidden="true"><ItemIcon :src="info(item).icon" alt="" /></span>
                            <h2 class="ps-item-name">{{ info(item).name }}</h2>
                            <button v-if="rulesOf(item).length && confirming?.item.key !== item.key" type="button"
                                class="ps-info-btn" :class="{ open: infoOpen.has(item.key) }"
                                :aria-expanded="infoOpen.has(item.key)" :aria-controls="`ps-info-${item.key}`"
                                :aria-label="`How ${info(item).name} plays with the other items`"
                                :title="`How ${info(item).name} plays with the other items`" @click="toggleInfo(item.key)">i</button>
                            <span class="ps-item-price">{{ item.price }} gold<template v-if="item.bullet"> + 1 bullet</template></span>
                        </div>

                        <!-- Option A: the card itself turns into the till, so the rest of the shop stays in view. -->
                        <template v-if="confirming?.item.key === item.key">
                            <div class="ps-confirm" role="group" :aria-label="`Buy ${info(item).name}`">
                                <p class="ps-confirm-line">{{ confirmLine }}</p>
                                <div v-if="item.key === 'whiteout'" class="ps-categories" role="radiogroup"
                                    aria-label="Category to white out">
                                    <button v-for="c in whiteoutOptions" :key="c.name" type="button" class="ps-category"
                                        role="radio" :aria-checked="confirming.category === c.name"
                                        :class="{ picked: confirming.category === c.name }" :disabled="buying"
                                        @click="confirming.category = c.name">
                                        {{ c.name }} <span class="ps-category-count">{{ c.open }} open</span>
                                    </button>
                                </div>
                                <p class="ps-confirm-purse">
                                    <span class="ps-confirm-gold">{{ purse?.gold ?? 0 }}</span>
                                    <span class="ps-confirm-arrow" aria-label="becomes">→</span>
                                    <span class="ps-confirm-gold">{{ (purse?.gold ?? 0) - item.price }} gold</span>
                                    <span class="ps-confirm-after">after</span>
                                    <template v-if="item.bullet">
                                        <span class="ps-confirm-sep">·</span>
                                        <span>{{ purse?.bullets ?? 0 }} → {{ (purse?.bullets ?? 0) - 1 }} {{ (purse?.bullets ?? 0) - 1 === 1 ? 'bullet' : 'bullets' }}</span>
                                    </template>
                                </p>
                            </div>
                            <div class="ps-item-foot ps-confirm-foot">
                                <button type="button" class="ps-btn ghost" :disabled="buying" @click="cancelConfirm">Back</button>
                                <button type="button" class="ps-btn gold"
                                    :disabled="buying || (item.key === 'whiteout' && !confirming.category)" @click="confirmBuy">
                                    {{ buying ? 'Trading…' : `Pay ${item.price}` }}
                                </button>
                            </div>
                        </template>

                        <template v-else>
                        <p class="ps-item-blurb">{{ info(item).blurb(item) }}</p>
                        <!-- The Rules page's power-up rules that name this item, so nobody has to leave the shop. -->
                        <Transition name="ps-info-slide" @enter="slideOpen" @leave="slideShut">
                            <div v-if="infoOpen.has(item.key)" class="ps-info-wrap">
                                <ul :id="`ps-info-${item.key}`" class="ps-info" :class="{ single: rulesOf(item).length === 1 }">
                                    <li v-for="r in rulesOf(item)" :key="r.text"><RichText :text="r.text" /></li>
                                </ul>
                            </div>
                        </Transition>
                        <div class="ps-item-foot">
                            <span class="ps-item-stock">{{ stockLine(item) }}</span>
                            <template v-if="canShop">
                                <button v-if="aiming?.item.key === item.key" type="button" class="ps-btn ghost" @click="aiming = null">
                                    Cancel
                                </button>
                                <button v-else-if="!problemFor(item)" type="button" class="ps-btn" @click="choose(item)">
                                    {{ item.target === 'none' ? 'Buy' : 'Buy and aim' }}
                                </button>
                                <span v-else class="ps-item-why">{{ problemFor(item) }}</span>
                            </template>
                        </div>
                        </template>
                    </article>
                    </div>
                </section>

                <aside class="ps-side">
                    <div v-if="boardOwner !== null && rules" class="ps-board"
                        :style="{ '--cols': rules.board.width, '--rows': rules.board.height }">
                        <!-- What you're doing, with the item it's for; the footer under the board follows the pointer. -->
                        <div class="ps-board-banner">
                            <span v-if="aiming" class="ps-board-icon"><ItemIcon :src="info(aiming.item).icon" alt="" /></span>
                            <span class="ps-board-head">
                                <span class="ps-board-title">
                                    <template v-if="aiming">{{ info(aiming.item).name }} <span class="ps-board-on">on</span>{{ " " }}</template>
                                    <span :style="{ color: teamColorOf(boardOwner) }">{{ possessive(teamNameOf(boardOwner)) }} waters</span>
                                </span>
                                <span v-if="aiming" class="ps-board-hint">{{ info(aiming.item).aimHint }}</span>
                            </span>
                            <button type="button" class="ps-board-close" aria-label="Close" @click="closeBoard">✕</button>
                        </div>
                        <BattleshipBoard :owner-id="boardOwner" :teams="teams" :shape="rules.board" :shots="shots"
                            :fleet="fleets.find((f) => f.teamId === boardOwner)?.ships ?? []"
                            :own-ships="boardOwner === me?.team ? me.ships : null" :shields="shieldsOf(boardOwner)"
                            :sonars="sonarsInto(boardOwner)" :decoys="boardOwner === me?.team ? me.decoys : null"
                            :hidden-shot-keys="inFlightKeys" :aim="boardAim" @aim="pickTarget" @aim-hover="aimHover = $event" />
                        <div v-if="aiming" class="ps-board-foot" :class="{ bad: aimNote?.problem }" aria-live="polite">
                            <template v-if="aimNote">
                                <span>Aiming at <b>{{ aimNote.coord }}</b><template v-if="aimNote.span"> · {{ aimNote.span }}</template></span>
                                <span class="ps-board-foot-act">{{ aimNote.problem ?? 'Click to confirm' }}</span>
                            </template>
                            <span v-else>Point at the board to aim</span>
                        </div>
                    </div>

                    <div v-else class="ps-earn">
                        <h3 class="ps-earn-title"><ItemIcon :src="GOLD_ICON" alt="" />Where gold comes from</h3>
                        <!-- The three ways in, as big numbers; then what each lost ship pays, as bars. -->
                        <div class="ps-earn-tiles">
                            <div v-if="shop!.startingGold" class="ps-earn-tile start">
                                <span class="ps-earn-key">Start</span>
                                <span class="ps-earn-big">{{ shop!.startingGold }}</span>
                                <span class="ps-earn-sub">every team</span>
                            </div>
                            <div v-if="shop!.salvage.miss.chance" class="ps-earn-tile miss">
                                <span class="ps-earn-key">Miss</span>
                                <span class="ps-earn-big">{{ range(shop!.salvage.miss) }}</span>
                                <span class="ps-earn-sub">{{ pct(shop!.salvage.miss.chance) }} chance</span>
                            </div>
                            <div v-if="shop!.salvage.hit.chance" class="ps-earn-tile hit">
                                <span class="ps-earn-key">Hit</span>
                                <span class="ps-earn-big">{{ range(shop!.salvage.hit) }}</span>
                                <span class="ps-earn-sub">{{ pct(shop!.salvage.hit.chance) }} chance</span>
                            </div>
                        </div>
                        <template v-if="payouts.length">
                            <h4 class="ps-earn-subhead">Losing a ship pays</h4>
                            <ul class="ps-earn-bars">
                                <li v-for="p in payouts" :key="p.name" class="ps-earn-bar">
                                    <span class="ps-earn-ship">{{ p.name }}</span>
                                    <span class="ps-earn-track"><span :style="{ width: (p.gold / payouts[0]!.gold) * 100 + '%' }" /></span>
                                    <span class="ps-earn-gold">{{ p.gold }}</span>
                                </li>
                            </ul>
                        </template>
                        <p class="ps-earn-note">Nothing restocks: what a team buys is gone for the rest of the game.</p>
                    </div>

                    <div class="ps-ledger">
                        <h3>Harbour gossip</h3>
                        <HarbourGossip />
                    </div>
                </aside>
            </div>
        </template>

        <Transition name="toast-fade">
            <div v-if="toast" class="toast" :class="toast.kind">{{ toast.message }}</div>
        </Transition>
    </div>
</template>

<script setup lang="ts">
import '@/assets/battleshipBoard.css'
import '@/assets/homeView.css'
import '@/assets/portSarim.css'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { Find, ShopItem } from '@/api/types'
import BattleshipBoard from '@/components/BattleshipBoard.vue'
import HarbourGossip from '@/components/HarbourGossip.vue'
import ItemIcon from '@/components/ItemIcon.vue'
import RichText from '@/components/RichText'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { mineFirst } from '@/utils/mineFirst'
import { useTeamTasks } from '@/composables/useTeamTasks'
import { opponentOf, shotsOf } from '@/utils/gameModel'
import {
    GOLD_ICON,
    aimSpan,
    ITEM_INFO,
    aimProblem,
    barrageCells,
    buyProblem,
    footprint,
    ledgerText,
    sonarsBy,
    whiteoutChoices,
    type AimContext,
    type BoardAim,
    type Purse,
} from '@/utils/portSarim'
import { teamColor } from '@/utils/teamColors'
import { bulletCount, wouldLose } from '@/utils/bulletCap'
import { shipDisplayName } from '@/utils/wrecks'
import { possessive } from '@/utils/possessive'
import { powerUpRules, rulesFor } from '@/utils/powerUpRules'

const { rules, state, teams, visibleShots: shots, visibleFleets: fleets, inFlightKeys, buyItem } = useGameData()
const { me } = useSession()
const router = useRouter()

const shop = computed(() => rules.value?.shop ?? null)
const items = computed(() => shop.value?.items ?? [])

// The power-up rules (as on the Rules page) behind each card's info button.
const ruleList = computed(() => powerUpRules(items.value.map((i) => i.key), state.value?.bulletCap))
const rulesOf = (item: ShopItem) => rulesFor(item.key, ruleList.value)
const infoOpen = ref(new Set<ShopItem['key']>())
function toggleInfo(key: ShopItem['key']) {
    const open = new Set(infoOpen.value)
    if (!open.delete(key)) open.add(key)
    infoOpen.value = open
}

// ── The stalls as independent columns ──
// A grid row stretches every card to its tallest, so an open card would leave a tall empty card
// beside it. Instead each column stacks on its own (item i in column i mod n, so reading order
// across a row is kept) and an open card slides only its own column down.
const SHOP_MIN_COL = 300
const SHOP_GAP = 15
const shopEl = ref<HTMLElement | null>(null)
const shopCols = ref(2)
const shopColumns = computed(() => {
    const cols: ShopItem[][] = Array.from({ length: shopCols.value }, () => [])
    items.value.forEach((item, i) => cols[i % shopCols.value]!.push(item))
    return cols
})

// With the rules shut, cards still line up in rows as the grid had them: each card is at least as
// tall as the tallest shut card in its row. Open rules are left out of that, so they only push down.
function alignRows() {
    const shop = shopEl.value
    if (!shop) return
    const n = shopCols.value
    const cards = items.value.map((i) => shop.querySelector<HTMLElement>(`.ps-item[data-item="${i.key}"]`))
    cards.forEach((c) => c && (c.style.minHeight = ''))
    const shut = cards.map((c) => {
        // A card mid-purchase never sets its row's height: like open rules, it only pushes its column.
        if (!c || c.classList.contains('confirming')) return 0
        const wrap = c.querySelector<HTMLElement>('.ps-info-wrap')
        return c.offsetHeight - (wrap?.offsetHeight ?? 0)
    })
    for (let row = 0; row * n < cards.length; row++) {
        const tallest = Math.max(...shut.slice(row * n, row * n + n))
        cards.slice(row * n, row * n + n).forEach((c) => c && (c.style.minHeight = `${tallest}px`))
    }
}

// Only a width change reflows the columns: the shop grows taller every time a card opens.
let shopWidth = -1
function fitColumns() {
    const width = shopEl.value?.clientWidth ?? 0
    if (width === shopWidth) return
    shopWidth = width
    const n = Math.max(1, Math.floor((width + SHOP_GAP) / (SHOP_MIN_COL + SHOP_GAP)))
    if (n !== shopCols.value) shopCols.value = n
    else alignRows()
}

let shopObserver: ResizeObserver | null = null
watch(shopEl, (el) => {
    shopObserver?.disconnect()
    if (!el) return
    shopObserver = new ResizeObserver(() => fitColumns())
    shopObserver.observe(el)
})
watch([shopCols, items], () => nextTick(alignRows))
onMounted(() => document.fonts?.ready.then(() => alignRows()))
onUnmounted(() => shopObserver?.disconnect())

// The rules slide open by height, so the cards below glide down rather than jump.
function slideOpen(el: Element, done: () => void) {
    const box = el as HTMLElement
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done()
    const h = box.scrollHeight
    box.style.height = '0px'
    box.style.opacity = '0'
    void box.offsetHeight // start from 0 before the browser sees the target
    requestAnimationFrame(() => {
        box.style.height = `${h}px`
        box.style.opacity = '1'
    })
    box.addEventListener('transitionend', function end(e) {
        if (e.target !== box || e.propertyName !== 'height') return
        box.removeEventListener('transitionend', end)
        box.style.height = ''
        done()
    })
}

function slideShut(el: Element, done: () => void) {
    const box = el as HTMLElement
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done()
    box.style.height = `${box.scrollHeight}px`
    requestAnimationFrame(() => {
        box.style.height = '0px'
        box.style.opacity = '0'
    })
    box.addEventListener('transitionend', function end(e) {
        if (e.target !== box || e.propertyName !== 'height') return
        box.removeEventListener('transitionend', end)
        done()
    })
}

const info = (item: ShopItem) => ITEM_INFO[item.key]
const pct = (chance: number) => `${Math.round(chance * 100)}%`
const range = (f: Find) => (f.min === f.max ? `${f.min}` : `${f.min}–${f.max}`)


function teamNameOf(id: number) {
    return teams.value.find((t) => t.id === id)?.name ?? 'A team'
}

function teamColorOf(id: number) {
    return teamColor(teams.value, id)
}

const purses = computed(() =>
    mineFirst(state.value?.teams ?? [], me.value?.team, (t) => t.id).map((t) => ({
        id: t.id,
        name: t.name,
        color: teamColorOf(t.id),
        gold: t.gold,
        bullets: t.bullets,
        frozenShots: t.frozenShots,
        snowBlind: t.snowBlind,
        plundered: t.plundered,
        doubleDown: t.doubleDown,
        lifeboats: t.lifeboats ?? 0,
        shields: t.shields.length,
        whiteouts: t.whiteouts ?? [],
        sabotaged: t.sabotaged?.length ?? 0,
    })),
)

const myTeam = computed(() => state.value?.teams.find((t) => t.id === me.value?.team) ?? null)
const enemyTeam = computed(() => state.value?.teams.find((t) => t.id !== me.value?.team) ?? null)

const canShop = computed(() => !!me.value && state.value?.phase === 'running' && !!myTeam.value)

// The enemy's tasks, for the categories a whiteout could bury. Only fetched once you can shop.
const { tasks: enemyTasks } = useTeamTasks(computed(() => (canShop.value ? (enemyTeam.value?.id ?? null) : null)))
const whiteoutOptions = computed(() => whiteoutChoices(enemyTasks.value, enemyTeam.value?.whiteouts ?? []))

/** Why the team can't buy this now, or null. A whiteout or sabotage also needs an enemy task left to hit. */
function problemFor(item: ShopItem): string | null {
    const problem = buyProblem(item, purse.value!)
    if (problem) return problem
    if (item.key === 'whiteout' && !whiteoutOptions.value.length) return 'Nothing left to bury'
    if (item.key === 'sabotage' && !sabotageTargets.value) return 'Nothing left to sabotage'
    return null
}

// The server only sabotages open tasks it hasn't doubled already.
const sabotageTargets = computed(() => enemyTasks.value.filter((t) => !t.completed && !t.sabotaged).length)

/** What to add to a Double Down whose two bullets the team has no room for right now. */
function doubleWarning(): string {
    const cap = state.value?.bulletCap
    const held = purse.value?.bullets ?? 0
    return wouldLose(held, cap, 2) ? ` You hold ${held} of ${cap} bullets, so fire first: what doesn’t fit is lost.` : ''
}

const purse = computed<Purse | null>(() =>
    myTeam.value
        ? {
              gold: myTeam.value.gold,
              bullets: myTeam.value.bullets,
              stock: myTeam.value.stock,
          }
        : null,
)

function stockLine(item: ShopItem) {
    const left = myTeam.value?.stock.find((s) => s.item === item.key)
    if (item.stock === 1) return 'One per game'
    return left ? `${left.left} of ${item.stock} left this game` : `${item.stock} per game`
}

const payouts = computed(() =>
    Object.entries(shop.value?.sinkPayout ?? {})
        .filter(([, gold]) => gold > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([name, gold]) => ({ name, gold })),
)

// ── Aiming ──

const aiming = ref<{ item: ShopItem } | null>(null)
// The waters on show: while aiming, and after a targeted purchase so its result can be read.
const shownOwner = ref<number | null>(null)

const boardOwner = computed(() => {
    if (!aiming.value || !me.value) return shownOwner.value
    return aiming.value.item.target === 'own' ? me.value.team : (enemyTeam.value?.id ?? null)
})

function closeBoard() {
    aiming.value = null
    shownOwner.value = null
}

function shieldsOf(owner: number) {
    return state.value?.teams.find((t) => t.id === owner)?.shields ?? []
}

function sonarsInto(owner: number) {
    const attacker = opponentOf(state.value, owner)
    return state.value && attacker !== null ? sonarsBy(state.value.ledger, attacker) : []
}

// From the server's state rather than the animation-masked shots: a cell already
// fired at is spent even while its shell is still in the air.
function aimContext(owner: number): AimContext | null {
    const s = state.value
    if (!s || !rules.value) return null
    const firedAt = new Set(shotsOf(s).filter((x) => x.targetTeamId === owner).map((x) => x.coord))
    const shielded = new Set(shieldsOf(owner).flatMap((x) => x.cells))
    const own = owner === me.value?.team
    return {
        shape: rules.value.board,
        firedAt,
        shielded,
        ownShipCells: new Set(own ? (me.value?.ships.flatMap((x) => x.cells ?? []) ?? []) : []),
        decoys: new Set(own ? (me.value?.decoys.map((d) => d.coord) ?? []) : []),
    }
}

const boardAim = computed<BoardAim | null>(() => {
    const a = aiming.value
    const owner = boardOwner.value
    if (!a || owner === null || !rules.value) return null
    const ctx = aimContext(owner)
    if (!ctx) return null
    const shape = rules.value.board
    return {
        footprint: (coord) => (a.item.key === 'barrage' ? barrageCells(a.item, coord, ctx) : footprint(a.item, coord, shape)),
        problem: (coord) => aimProblem(a.item, coord, ctx),
        label: `Click to use the ${info(a.item).name} here`,
    }
})

// The cell under the pointer while aiming, and what aiming there would cover.
const aimHover = ref<string | null>(null)
watch(aiming, () => (aimHover.value = null))
const aimNote = computed(() => {
    const coord = aimHover.value
    const aim = boardAim.value
    if (!coord || !aim) return null
    return { coord, span: aimSpan(aim.footprint(coord)), problem: aim.problem(coord) }
})

// ── Buying ──

const confirming = ref<{ item: ShopItem; target: string | null; category?: string | null } | null>(null)
const buying = ref(false)

function choose(item: ShopItem) {
    // One card at a time: picking another drops whatever was half bought.
    if (buying.value) return
    if (item.target === 'none') {
        aiming.value = null
        confirming.value = { item, target: null }
        return
    }
    confirming.value = null
    aiming.value = { item }
    shownOwner.value = null
}

function pickTarget(coord: string) {
    if (aiming.value) confirming.value = { item: aiming.value.item, target: coord }
}

// The till can be taller or shorter than the card it replaces: line the rows up again.
watch(() => confirming.value?.item.key, () => nextTick(alignRows))

// Back drops only the confirm: an aimed item goes back to aiming on the board.
function cancelConfirm() {
    if (!buying.value) confirming.value = null
}

// The confirm lives on the item's card, which can be off screen after a click on the board.
watch(
    () => confirming.value?.item.key,
    async (key) => {
        if (!key) return
        await nextTick()
        document.querySelector('.ps-item.confirming')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    },
)

function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && confirming.value) cancelConfirm()
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))

const confirmLine = computed(() => {
    const c = confirming.value
    if (!c) return ''
    const enemy = enemyTeam.value?.name ?? 'the enemy'
    switch (c.item.key) {
        case 'sonar':
            return `Sound the waters around ${c.target}?`
        case 'shield':
            return `Freeze the patch from ${c.target} for ${c.item.hours}h?`
        case 'decoy':
            return `Set a decoy buoy at ${c.target}?`
        case 'barrage': {
            const ctx = boardOwner.value === null ? null : aimContext(boardOwner.value)
            const cells = ctx && c.target ? barrageCells(c.item, c.target, ctx) : []
            return `Open a barrage on ${cells.join(', ')}?`
        }
        case 'frozen_powder':
            return `Slip frozen powder into ${possessive(enemy)} magazine?`
        case 'snow_blind':
            return `Blow snow in ${possessive(enemy)} gunners’ eyes, so their next shot goes astray?`
        case 'plunder':
            return `Lie in wait for the next bullet ${enemy} earns?${wouldLose(purse.value?.bullets ?? 0, state.value?.bulletCap) ? ' You’re full, so it waits until you have fired one.' : ''}`
        case 'double_down':
            return `Double down on your next task?${doubleWarning()}`
        case 'lifeboat':
            return `Stock a lifeboat, so your next sunk ship’s crew escape within ${c.item.size} cells of the wreck?`
        case 'whiteout':
            return `Which of ${possessive(enemy)} task categories goes under the snow for ${c.item.hours}h?`
        case 'sabotage':
            return `Double ${Math.min(c.item.size ?? 0, sabotageTargets.value)} of ${possessive(enemy)} open tasks, picked at random?`
    }
    return ''
})

async function confirmBuy() {
    const c = confirming.value
    if (!c || buying.value) return
    buying.value = true
    try {
        await buyItem(c.item.key, c.target, c.category ?? null)
        confirming.value = null
        if (c.item.target !== 'none') {
            // Leave the waters up so the result (a reading, a shield, the buoy) can be seen.
            shownOwner.value = boardOwner.value
            aiming.value = null
        }
        if (c.item.key === 'barrage') {
            // The shells are already announced: go and watch them land.
            showToast('Barrage away!', 'success')
            router.push('/')
        }
    } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error')
        confirming.value = null
    } finally {
        buying.value = false
    }
}

// Selling out or a game ending mid-aim drops the aim.
watch([canShop, purse], () => {
    const a = aiming.value
    if (a && (!canShop.value || problemFor(a.item))) aiming.value = null
})

// ── The ledger ──

const ledgerNames = {
    team: teamNameOf,
    ship: (teamId: number, key: string) => shipDisplayName(fleets.value, teamId, key),
}

const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function timeOf(at: string) {
    return timeFormat.format(new Date(at))
}

// Your own purchases come back as a toast, so you see what they did.
let seen = -1
watch(
    () => state.value?.ledger.length ?? 0,
    (length) => {
        // Start counting from the first state seen, so old purchases never toast.
        if (!state.value) return
        const all = state.value.ledger
        if (seen >= 0) {
            for (const e of all.slice(seen)) {
                if (e.team === me.value?.team && e.kind === 'bought' && e.item !== 'barrage') {
                    showToast(`${ITEM_INFO[e.item!].name}: ${ledgerText(e, ledgerNames)}`, 'success')
                }
                // The plunder pays off later, so say so when it does.
                if (e.team === me.value?.team && e.kind === 'plundered') {
                    showToast(`Plunder: ${ledgerText(e, ledgerNames)}`, 'success')
                }
            }
        }
        seen = length
    },
    { immediate: true },
)

// ── Messages ──

const toast = ref<{ message: string; kind: 'success' | 'error' } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | undefined

function showToast(message: string, kind: 'success' | 'error') {
    toast.value = { message, kind }
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = null), 5000)
}

onUnmounted(() => clearTimeout(toastTimer))
</script>
