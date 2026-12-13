<template>
    <Teleport to="body">
        <Transition name="tour-fade">
            <div v-if="tour.open.value" class="tour" :style="{ '--tour-top': `${top}px` }" role="dialog"
                aria-label="How to play: a tour with Earl Grey">
                <!-- The site's fine snow (snowfall.css), falling on the tour too. -->
                <div class="tour-snow" aria-hidden="true">
                    <div class="snow snow-far" />
                    <div class="snow snow-mid" />
                    <div class="snow snow-near" />
                </div>

                <!-- Pictures on the stage while it is still empty. -->
                <TourProps :prop="scene.prop" />

                <!-- The page as he builds it up: the same pieces as the board page, on the tour's own game. -->
                <div class="tour-stage" :class="{ 'has-left': leftPanel }">
                    <section class="tour-left" :class="{ shown: leftPanel }">
                        <Transition name="tour-swap" mode="out-in">
                            <div v-if="leftPanel === 'tasks'" key="tasks" class="tour-panel" data-tour-spot="tasks">
                                <h3 class="tour-panel-title">Tasks <span class="tour-panel-note">examples</span></h3>
                                <div class="tour-task-rows">
                                    <div v-for="(t, i) in TASKS" :key="t.id" class="task-row"
                                        :class="{ 'has-icon': t.icon, active: scene.task === i, filled: hasFill(t) }"
                                        :style="hasFill(t) ? { '--fill': taskPercent(t) + '%' } : undefined">
                                        <TaskIcon :icon="t.icon" :name="t.name" />
                                        <div class="task-row-head">
                                            <span class="task-row-name">
                                                {{ t.name }}<span v-if="t.riddles.length" class="task-row-tag">Clue</span>
                                            </span>
                                            <span v-if="t.target > 1" class="task-row-count">{{ t.done }}/{{ t.target }}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div v-else-if="leftPanel === 'feed'" key="feed" class="tour-panel tour-feed-panel" data-tour-spot="feed">
                                <TourFeed />
                            </div>

                            <div v-else-if="leftPanel === 'shop'" key="shop" class="tour-panel tour-shop" data-tour-spot="shop">
                                <h3 class="tour-panel-title">
                                    <ItemIcon :src="GOLD_ICON" alt="" /> Port Sarim
                                </h3>
                                <div class="tour-shop-items">
                                    <article v-for="item in shopItems" :key="item.key" class="ps-item tour-shop-item"
                                        :class="{ picked: scene.item === item.key }">
                                        <div class="ps-item-head">
                                            <span class="ps-item-icon" aria-hidden="true"><ItemIcon :src="ITEM_INFO[item.key].icon" alt="" /></span>
                                            <h2 class="ps-item-name">{{ ITEM_INFO[item.key].name }}</h2>
                                            <span class="ps-item-price">{{ item.price }} gold<template v-if="item.bullet"> + 1 bullet</template></span>
                                        </div>
                                        <p class="ps-item-blurb">{{ ITEM_INFO[item.key].blurb(item) }}</p>
                                    </article>
                                    <p v-if="moreWares" class="tour-shop-more">
                                        <span aria-hidden="true">❄</span> {{ moreWares }} more on the shelves at Port Sarim.
                                    </p>
                                </div>
                            </div>
                        </Transition>
                    </section>

                    <section class="tour-centre" :class="{ shown: has('board') }" data-tour-spot="board">
                        <div class="board-caption">
                            <span class="board-caption-label">Waters of</span>
                            <span class="board-caption-title" :style="{ '--team': teamColor(TEAMS, watersOf) }">
                                {{ TEAMS.find((t) => t.id === watersOf)!.name }}
                            </span>
                            <span class="board-caption-hint">{{ scene.waters === 'own' ? 'Your fleet, and every enemy shot' : 'Where your team fires' }}</span>
                        </div>
                        <BattleshipBoard :key="tour.resetNonce.value" :owner-id="watersOf" :teams="TEAMS" :shape="BOARD"
                            :shots="scene.shots" :fleet="fleetOf(watersOf)" :own-ships="scene.waters === 'own' ? OUR_SHIPS : null"
                            :can-fire="!!tour.fireRequest.value" :bullets="bullets" force-attack-type="cannon"
                            :last-shot-fired="signal" :on-fire="onFire" :warning-ms="countdown" @shot-landed="onLanded" />
                    </section>

                    <section class="tour-right" :class="{ shown: has('fleets') }" data-tour-spot="fleets">
                        <TeamShipStatus :teams="TEAMS" :fleets="fleets" :shots="scene.shots" :selected-team-id="watersOf"
                            :my-team-id="YOU" />
                    </section>

                    <!-- An example task's card, beside the list as hovering a row shows it. -->
                    <Transition name="tour-swap">
                        <div v-if="openTask && leftPanel === 'tasks'" :key="openTask.id" class="task-card tour-task-card"
                            data-tour-spot="task-card">
                            <TaskCardBody :task="openTask" />
                        </div>
                    </Transition>

                    <!-- Harbour gossip: its button in the corner, pressed and opened, as on the board page. -->
                    <Transition name="tour-swap">
                        <TourGossip v-if="has('gossip')" class="tour-gossip-pos" />
                    </Transition>

                    <!-- The rules page, in place of the game. -->
                    <Transition name="tour-swap">
                        <TourRules v-if="has('rules')" />
                    </Transition>
                </div>

                <!-- His chatbox, as in an OSRS cutscene, with the tour's controls on its top edge. The
                     empty spot beside it is where Earl stands when he's home (see the walker below). -->
                <div class="tour-guide">
                    <div ref="earlSpot" class="tour-earl-spot" aria-hidden="true" />
                    <div class="tour-chat-wrap">
                        <div class="tour-controls">
                            <label class="tour-toggle" title="Move on by itself when he finishes a line">
                                <input type="checkbox" :checked="autoplay" @change="autoplay = ($event.target as HTMLInputElement).checked" />
                                <span class="tour-toggle-box" aria-hidden="true" />
                                Auto<span class="tour-wide">play</span>
                            </label>
                            <div class="tour-volume" role="group" aria-label="Tour volume">
                                <button type="button" class="tour-btn tour-btn-icon" :disabled="volumeStep === 0" aria-label="Quieter"
                                    title="Quieter" @click="quieter">−</button>
                                <span class="tour-volume-bars" role="img" :aria-label="`Volume ${volumeStep} of ${VOLUME_STEPS}`">
                                    <i v-for="n in VOLUME_STEPS" :key="n" :class="{ on: n <= volumeStep }" />
                                </span>
                                <button type="button" class="tour-btn tour-btn-icon" :disabled="volumeStep === VOLUME_STEPS"
                                    aria-label="Louder" title="Louder" @click="louder">+</button>
                            </div>
                            <span class="tour-controls-gap" aria-hidden="true" />
                            <button type="button" class="tour-btn" :disabled="tour.index.value === 0" title="Back (←)"
                                @click="tour.back()">←<span class="tour-wide"> Back</span></button>
                            <div class="tour-contents-wrap">
                                <button type="button" class="tour-btn" :aria-expanded="contentsOpen"
                                    @click="contentsOpen = !contentsOpen">Chapters</button>
                                <ol v-if="contentsOpen" class="tour-contents">
                                    <li v-for="(c, i) in TOUR" :key="c.id">
                                        <button type="button" :class="{ current: i === tour.chapter.value }" @click="jump(i)">{{ c.title }}</button>
                                    </li>
                                </ol>
                            </div>
                            <button type="button" class="tour-btn ghost" title="Skip the tour (Esc)" @click="tour.close()">Skip<span class="tour-wide"> tour</span></button>
                        </div>
                        <div class="tour-chat" role="button" tabindex="0" aria-live="polite" @click="advance"
                            @keydown.enter.prevent.stop="advance">
                            <div class="tour-chat-head">
                                <span class="tour-chat-name">Earl Grey</span>
                                <span class="tour-chat-chapter">{{ TOUR[tour.chapter.value]!.title }}</span>
                            </div>
                            <p class="tour-chat-text">{{ shownText }}<span class="tour-chat-untyped">{{ untypedText }}</span></p>
                            <span class="tour-chat-continue" :class="{ hidden: typing }">
                                {{ tour.isLast.value ? 'Click here to set sail' : 'Click here to continue' }}
                            </span>
                        </div>
                    </div>
                </div>

                <!-- The organisers, on from the left when he tells you to send them a screenshot. -->
                <TourOrganisers :here="has('organisers')" :dancing="visit.dancing" :box="organiserBox" />

                <!-- Earl himself: home beside his chatbox, or out on the stage, walking between. -->
                <div class="tour-walker" :style="walkerStyle">
                    <EarlGrey :gesture="earlGesture" :overhead="tour.overhead.value" :walking="walker.walking"
                        :heading="walker.heading" :facing="visit.dancing ? 0 : visit.looking ? TO_GUESTS : FACING[scene.earl]"
                        :dancing="visit.dancing" />
                </div>

                <!-- The outlined part of the page, the rest dimmed around it. -->
                <div v-if="spot" class="tour-spotlight" :style="{
                    left: `${spot.left - 6}px`, top: `${spot.top - 6}px`, width: `${spot.width + 12}px`, height: `${spot.height + 12}px`,
                }" aria-hidden="true" />
            </div>
        </Transition>
    </Teleport>
</template>

<script setup lang="ts">
// "How to play": Earl Grey's tour (tour/script.ts) over the page. It runs on the tour's own game
// (tour/world.ts) through the site's real components, so it looks just like the board page while
// showing nothing of the real event.
import '@/assets/snowfall.css'
import '@/assets/tour.css'
import '@/assets/homeView.css'
import '@/assets/portSarim.css'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import type { TaskView } from '@/api/types'
import BattleshipBoard from '@/components/BattleshipBoard.vue'
import ItemIcon from '@/components/ItemIcon.vue'
import TaskCardBody from '@/components/TaskCardBody.vue'
import TaskIcon from '@/components/TaskIcon.vue'
import TeamShipStatus from '@/components/TeamShipStatus.vue'
import EarlGrey from '@/components/tour/EarlGrey.vue'
import TourFeed from '@/components/tour/TourFeed.vue'
import TourGossip from '@/components/tour/TourGossip.vue'
import TourOrganisers from '@/components/tour/TourOrganisers.vue'
import TourProps from '@/components/tour/TourProps.vue'
import TourRules from '@/components/tour/TourRules.vue'
import { useGameData, type ShotFiredSignal } from '@/composables/useGameData'
import { useTour } from '@/composables/useTour'
import type { Fleet } from '@/utils/gameModel'
import { GOLD_ICON, ITEM_INFO } from '@/utils/portSarim'
import { teamColor } from '@/utils/teamColors'
import { showsBar, taskPercent } from '@/utils/taskProgress'
import { LINES } from '@/tour/scene'
import { TOUR, type Mark, type Part, type Spot } from '@/tour/script'
import { startMusic, stopMusic } from '@/tour/music'
import { autoplay, louder, quieter, VOLUME_STEPS, volumeStep } from '@/tour/settings'
import { BOARD, ENEMY, OPENING_SHOTS, OUR_SHIPS, publicFleet, SHOP, TASKS, TEAMS, YOU } from '@/tour/world'
import { clipMs, preload, silence, speak } from '@/tour/voice'
import { ARRIVE_MS } from '@/tour/party'
import type { Gesture } from '@/tour/script'

const tour = useTour()
const scene = computed(() => tour.scene.value)
const { rules } = useGameData()

/** The items he names, priced as the server has them once /rules is in (the tour's copy until then). */
const shopItems = computed(() => SHOP.map((item) => rules.value?.shop.items.find((i) => i.key === item.key) ?? item))
/** How many wares he doesn't name: the shop is public, so the rest are a click away. */
const moreWares = computed(() => {
    const all = rules.value?.shop.items ?? []
    return all.filter((i) => !SHOP.some((s) => s.key === i.key)).length
})
const has = (part: Part) => scene.value.parts.includes(part)

/** Port Sarim takes the left column once he gets to it: the tasks have been told by then. */
const leftPanel = computed(() => (has('feed') ? 'feed' : has('shop') ? 'shop' : has('tasks') ? 'tasks' : null))
const openTask = computed<TaskView | null>(() => (scene.value.task === null ? null : (TASKS[scene.value.task] ?? null)))

const watersOf = computed(() => (scene.value.waters === 'own' ? YOU : ENEMY))
const fleets = computed<Fleet[]>(() =>
    TEAMS.map((t) => {
        const ships = publicFleet(t.id === ENEMY ? scene.value.sunk : [])
        return { teamId: t.id, teamName: t.name, fleetDestroyed: false, ships }
    }),
)
const fleetOf = (team: number) => fleets.value.find((f) => f.teamId === team)!.ships

/** Bullets in hand for the fire card: a few, less each shot. */
const bullets = computed(() => 3 - (scene.value.shots.length - OPENING_SHOTS.length))

function hasFill(t: TaskView) {
    return showsBar(t) && taskPercent(t) > 0
}

// The nav stays in view above the tour, so Earl can point at Dink setup and the code.
const top = ref(0)
function measureTop() {
    top.value = Math.round(document.querySelector('.top-nav')?.getBoundingClientRect().bottom ?? 0)
}

// ── Firing: the real fire card and cannon, pressed for you ──

/** The fire card's countdown for the shot asked for (its "Incoming…"), until the next one. */
const countdown = ref(1600)
const signal = ref<ShotFiredSignal | null>(null)
let fireTimers: ReturnType<typeof setTimeout>[] = []

watch(tour.fireRequest, async (request) => {
    if (!request) return
    countdown.value = request.countdown
    await nextTick()
    const cell = document.querySelector<HTMLElement>(`.tour [data-coord="${request.coord}"]`)
    cell?.click()
    fireTimers.push(
        setTimeout(() => {
            if (tour.fireRequest.value?.nonce === request.nonce) document.querySelector<HTMLButtonElement>('.fire-pop-fire')?.click()
        }, request.press),
    )
})

/** The board's Fire: after the countdown the shot joins the scene, and the board plays the cannon. */
async function onFire(coord: string) {
    const nonce = tour.fireRequest.value?.nonce
    const delay = tour.fireRequest.value?.countdown ?? countdown.value
    fireTimers.push(
        setTimeout(() => {
            if (tour.fireRequest.value?.nonce !== nonce) return
            tour.landFire(coord)
            const shot = scene.value.shots.find((s) => s.targetTeamId === ENEMY && s.coord === coord)
            if (!shot || shot.result === 'decoy') return
            inFlight.value = true
            signal.value = {
                attackerTeamId: YOU,
                targetTeamId: ENEMY,
                coord,
                result: shot.result,
                sunkShipKey: shot.sunkShipKey,
                animationSeed: shot.animationSeed,
                firedAt: shot.firedAt,
            }
        }, delay),
    )
}

// The item he's talking about scrolls into view in Port Sarim's list.
watch(
    () => scene.value.item,
    async (key) => {
        if (!key) return
        await nextTick()
        const item = document.querySelector<HTMLElement>('.tour .tour-shop-item.picked')
        if (item) glideTo(item)
    },
)

/** The element that scrolls the item: Port Sarim's own panel on wide screens, the whole stage on narrow ones. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
    for (let p = el.parentElement; p; p = p.parentElement) {
        const overflow = getComputedStyle(p).overflowY
        if ((overflow === 'auto' || overflow === 'scroll') && p.scrollHeight > p.clientHeight) return p
    }
    return null
}

let glide = 0

/**
 * Scrolls just enough to show the item clear of his chatbox (its scroll margins). A hand-rolled
 * ease, because a smooth scrollIntoView silently does nothing in some mobile browsers.
 */
function glideTo(item: HTMLElement) {
    const scroller = scrollerOf(item)
    if (!scroller) return
    const style = getComputedStyle(item)
    const box = scroller.getBoundingClientRect()
    const rect = item.getBoundingClientRect()
    const above = rect.top - parseFloat(style.scrollMarginTop || '0') - box.top
    const below = rect.bottom + parseFloat(style.scrollMarginBottom || '0') - box.bottom
    const by = above < 0 ? above : below > 0 ? Math.min(below, above) : 0
    if (!by) return
    const from = scroller.scrollTop
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        scroller.scrollTop = from + by
        return
    }
    cancelAnimationFrame(glide)
    const start = performance.now()
    const step = (now: number) => {
        const t = Math.min(1, (now - start) / 450)
        scroller.scrollTop = from + by * (1 - (1 - t) ** 3)
        if (t < 1) glide = requestAnimationFrame(step)
    }
    glide = requestAnimationFrame(step)
}

/** A shot fired and not yet landed: what he says next waits for it. */
const inFlight = ref(false)
/** Move on once the shot in the air lands (a click, or autoplay, came while it flew). */
let nextOnLanding = false
/** From the shell striking the water to his reaction. */
const LANDED_PAUSE_MS = 350

/** The board's burst: the shot has struck. A move on that waited for it goes now. */
function onLanded() {
    inFlight.value = false
    if (!nextOnLanding) return
    nextOnLanding = false
    const index = tour.index.value
    clearTimeout(autoTimer)
    autoTimer = setTimeout(() => {
        if (tour.open.value && tour.index.value === index) tour.next()
    }, LANDED_PAUSE_MS)
}

/**
 * Whether a shot is still to be fired or still flying. A line that fires a shot carrying on into
 * the next one doesn't wait for it: the next line does.
 */
const firesOn = computed(() =>
    (tour.current.value.line.cues ?? []).some((c) => c.action.kind === 'fire' && c.action.carries),
)
const shotPending = () => !firesOn.value && (!!tour.fireRequest.value || inFlight.value)

watch(tour.resetNonce, () => {
    for (const t of fireTimers) clearTimeout(t)
    fireTimers = []
    signal.value = null
    inFlight.value = false
    nextOnLanding = false
})

// ── The chatbox: his line typed out, then a click moves on ──

/** Letters a second when he isn't heard. When he is, the line types in step with his clip. */
const TYPE_RATE = 45
/** He finishes typing a little before he finishes speaking, so the text never lags him. */
const TYPE_SHARE = 0.85
let typeRate = TYPE_RATE
const typed = ref(0)
let typingFrom = performance.now()
const text = computed(() => tour.current.value.line.text)
const typing = computed(() => typed.value < text.value.length)
const shownText = computed(() => text.value.slice(0, typed.value))
/** The rest of the line, laid out but invisible, so typed letters appear where they end up. */
const untypedText = computed(() => text.value.slice(typed.value))

// Each new line: his clip, if there is one and he can be heard, and the typing to match it.
watch([tour.open, tour.index], ([open]) => {
    typed.value = 0
    typingFrom = performance.now()
    if (!open) {
        clearTimeout(autoTimer)
        return silence()
    }
    const { id } = tour.current.value
    const ms = clipMs(id, text.value)
    const heard = ms !== null && speak(id)
    typeRate = heard ? Math.max(8, text.value.length / ((ms * TYPE_SHARE) / 1000)) : TYPE_RATE
    nextOnLanding = false
    scheduleAutoplay(heard ? ms : null)
    const next = LINES[tour.index.value + 1]
    if (next) preload(next.id)
})
function typeOn() {
    if (typing.value) typed.value = Math.min(text.value.length, Math.floor(((performance.now() - typingFrom) / 1000) * typeRate))
}

function advance() {
    if (contentsOpen.value) return void (contentsOpen.value = false)
    if (typing.value) typed.value = text.value.length
    // His reaction to a shot waits for it to land.
    else if (shotPending()) nextOnLanding = true
    else tour.next()
}

const contentsOpen = ref(false)
function jump(chapter: number) {
    contentsOpen.value = false
    tour.jumpTo(chapter)
}

function onKey(e: KeyboardEvent) {
    if (!tour.open.value || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (e.key === 'Escape') tour.close()
    else if (e.key === 'ArrowLeft') tour.back()
    else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault()
        advance()
    }
}

// ── Earl on the move ──

/** Narrower than this, the stage has no room to walk about: he stays by his chatbox. */
const NARROW = 1100
/** His stride, in px a second at his home size. */
const STRIDE = 240
/** How he stands at each mark: turned towards whatever he's talking to. */
const FACING: Record<Mark, number> = { home: 0.45, left: 0.45, centre: 0.15, right: -0.45 }

const earlSpot = ref<HTMLElement | null>(null)
const walker = reactive({ x: 0, bottom: 0, scale: 1, width: 0, height: 0, walking: false, heading: 1 as 1 | -1, ms: 0, ready: false })
let walkTimer: ReturnType<typeof setTimeout> | undefined

/** Where mark `mark` is now, in the tour's own coordinates. */
function placeOf(mark: Mark): { x: number; bottom: number; scale: number } | null {
    const stage = document.querySelector('.tour')?.getBoundingClientRect()
    const spot = earlSpot.value?.getBoundingClientRect()
    if (!stage || !spot || spot.width === 0) return null
    walker.width = spot.width
    walker.height = spot.height
    const home = { x: spot.left - stage.left, bottom: stage.bottom - spot.bottom, scale: 1 }
    if (mark === 'home' || window.innerWidth <= NARROW) return home
    // Out on the stage he stands just above the chatbox (and its controls), as tall as there's room.
    const chatTop = document.querySelector('.tour-controls')?.getBoundingClientRect().top ?? spot.top
    const bottom = stage.bottom - chatTop + 24
    const tall = (stage.height - bottom - (mark === 'centre' ? 250 : 70)) / spot.height
    if (mark === 'centre') {
        const scale = Math.max(1, Math.min(1.8, tall))
        return { x: stage.width / 2 - spot.width / 2, bottom, scale }
    }
    // Beside the picture in the middle, in whatever room it leaves.
    const side = Math.max(0, (stage.width - Math.min(860, stage.width * 0.92)) / 2)
    const scale = Math.max(0.9, Math.min(1.8, tall, (side - 24) / spot.width))
    const centre = mark === 'left' ? side / 2 : stage.width - side / 2
    return { x: centre - spot.width / 2, bottom, scale }
}

/** Walks him to `mark`, or puts him straight there (a jump, or the first sight of him). */
function walkTo(mark: Mark, { teleport = false } = {}) {
    const to = placeOf(mark)
    if (!to) return
    clearTimeout(walkTimer)
    const dx = to.x - walker.x
    const distance = Math.hypot(dx, to.bottom - walker.bottom)
    if (teleport || !walker.ready || distance < 12) {
        Object.assign(walker, to, { ms: 0, walking: false, ready: true })
        return
    }
    const ms = Math.min(3600, Math.max(600, (distance / (STRIDE * Math.max(walker.scale, to.scale))) * 1000))
    Object.assign(walker, to, { ms, walking: true, heading: dx >= 0 ? 1 : -1 })
    walkTimer = setTimeout(() => {
        walker.walking = false
        walker.ms = 0
    }, ms)
}

/** He walks in from the left edge to wherever the line has him. */
function enter() {
    const to = placeOf(scene.value.earl)
    if (!to) return
    Object.assign(walker, to, { x: -walker.width * to.scale - 40, ms: 0, walking: false, ready: true })
    requestAnimationFrame(() => requestAnimationFrame(() => walkTo(scene.value.earl)))
}

/** Standing still, he keeps to his mark as the window resizes or the chatbox grows. */
function followWalker() {
    if (!walker.ready || walker.walking) return
    const to = placeOf(scene.value.earl)
    if (to && (Math.abs(to.x - walker.x) > 1 || Math.abs(to.bottom - walker.bottom) > 1 || to.scale !== walker.scale))
        Object.assign(walker, to)
}

// A line's walk cue walks him; a jump (back, chapters) puts him straight on his mark.
watch([() => scene.value.earl, tour.resetNonce], ([mark], [, nonce]) => {
    if (tour.open.value && walker.ready) walkTo(mark, { teleport: tour.resetNonce.value !== nonce })
})

// ── The organisers' visit: on they come, up beside him; he turns to them and bows; all dance ──

/** The organisers' room: along the bottom, up to Earl's side, or above the chatbox when narrow. */
const organiserBox = reactive({ bottom: 0, room: 320, height: 200 })
/** Earl turned to his guests (on his left), then all dancing. */
const visit = reactive({ looking: false, dancing: false })
/** How he turns to look at them. */
const TO_GUESTS = -1.05
/** His bow, from turning to them to the dance: the emote's length and a beat. */
const BOW_AFTER_MS = 300
const BOW_MS = 1500
let visitTimers: ReturnType<typeof setTimeout>[] = []

/** His gestures: the line's, and his bow to the organisers. */
const earlGesture = shallowRef<{ name: Gesture; nonce: number } | null>(null)
let bowNonce = 1_000_000
watch(tour.gesture, (g) => (earlGesture.value = g))

watch(
    () => has('organisers'),
    (here) => {
        visitTimers.forEach(clearTimeout)
        visitTimers = []
        if (!here) return void Object.assign(visit, { looking: false, dancing: false })
        const stage = document.querySelector('.tour')?.getBoundingClientRect()
        const home = earlSpot.value?.getBoundingClientRect()
        if (!stage || !home) return
        const chatTop = document.querySelector('.tour-controls')?.getBoundingClientRect().top ?? home.top
        const room = home.left - stage.left
        if (window.innerWidth > NARROW && room > home.width * 1.4)
            Object.assign(organiserBox, { bottom: stage.bottom - home.bottom, room, height: home.height })
        else Object.assign(organiserBox, { bottom: stage.bottom - chatTop + 8, room: Math.min(stage.width * 0.7, 340), height: 150 })
        const at = (ms: number, fn: () => void) => visitTimers.push(setTimeout(fn, ms))
        at(ARRIVE_MS, () => (visit.looking = true))
        at(ARRIVE_MS + BOW_AFTER_MS, () => (earlGesture.value = { name: 'bow', nonce: ++bowNonce }))
        at(ARRIVE_MS + BOW_AFTER_MS + BOW_MS, () => (visit.dancing = true))
    },
)

const walkerStyle = computed(() => ({
    left: `${walker.x}px`,
    bottom: `${walker.bottom}px`,
    width: `${walker.width}px`,
    height: `${walker.height}px`,
    transform: `scale(${walker.scale})`,
    transitionDuration: `${walker.ms}ms`,
    visibility: walker.ready ? ('visible' as const) : ('hidden' as const),
}))

// ── Autoplay: on to the next line once he has finished this one ──

/** A breath between lines. */
const PAUSE_MS = 900
/** After his farewell, the tour closes by itself once he has had his say. */
const FAREWELL_MS = 1800
let autoTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Plans the move on for the line just started: after his clip (`spokenMs`), or a read of it. A
 * shot still in the air holds it until it lands (onLanded). His last line always closes the tour.
 */
function scheduleAutoplay(spokenMs: number | null) {
    clearTimeout(autoTimer)
    const last = tour.isLast.value
    if (!autoplay.value && !last) return
    const { line } = tour.current.value
    const reading = spokenMs ?? Math.max(2600, line.text.length * 60)
    const cues = Math.max(0, ...(line.cues ?? []).map((c) => c.at)) + 1200
    const index = tour.index.value
    const check = () => {
        if (!tour.open.value || tour.index.value !== index) return
        // Hold on while the chapters list is open.
        if (contentsOpen.value) return void (autoTimer = setTimeout(check, 400))
        if (last) return tour.close()
        if (shotPending()) return void (nextOnLanding = true)
        tour.next()
    }
    autoTimer = setTimeout(check, Math.max(reading, cues) + (last ? FAREWELL_MS : PAUSE_MS))
}

// Turned on mid-line: carry on from here.
watch(autoplay, (on) => {
    if (on && tour.open.value && !typing.value) scheduleAutoplay(0)
    else if (!on && !tour.isLast.value) clearTimeout(autoTimer)
})

// ── The spotlight ──

/** The enemy's hit on your battleship, before the tour fires (world.ts). */
const ENEMY_HIT = OPENING_SHOTS.find((s) => s.targetTeamId === YOU && s.result === 'hit')!.coord

/** Where each spot is: the tour's own panels, or the nav's buttons above it. */
const SPOTS: Record<Spot, string> = {
    dink: '.top-nav .dink-setup-trigger',
    login: '.top-nav .team-menu-trigger',
    board: '.tour [data-tour-spot="board"] .battle-board-grid',
    // The panel itself: its column runs the stage's full height.
    fleets: '.tour [data-tour-spot="fleets"] .ship-status',
    tasks: '.tour [data-tour-spot="tasks"]',
    'task-card': '.tour [data-tour-spot="task-card"]',
    'fire-card': '.fire-pop',
    shop: '.tour [data-tour-spot="shop"]',
    feed: '.tour [data-tour-spot="feed"]',
    gossip: '.tour [data-tour-spot="gossip"]',
    rules: '.tour [data-tour-spot="rules"]',
    'rules-link': '.top-nav a[href="/rules"]',
    'hit-cell': `.tour [data-tour-spot="board"] [data-coord="${ENEMY_HIT}"]`,
}

const spot = ref<{ left: number; top: number; width: number; height: number } | null>(null)
function followSpot() {
    const name = tour.spotlight.value
    const r = name ? document.querySelector(SPOTS[name])?.getBoundingClientRect() : null
    const next = r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
    if (JSON.stringify(next) !== JSON.stringify(spot.value)) spot.value = next
}

// One frame loop while the tour is open: the typing and the spotlight follow it.
let raf = 0
function frame() {
    typeOn()
    followSpot()
    followWalker()
    raf = requestAnimationFrame(frame)
}

watch(
    tour.open,
    (open) => {
        cancelAnimationFrame(raf)
        contentsOpen.value = false
        if (!open) return void stopMusic()
        measureTop()
        raf = requestAnimationFrame(frame)
        void startMusic()
        void nextTick(enter)
    },
    { immediate: true },
)

onMounted(() => {
    measureTop()
    window.addEventListener('resize', measureTop)
    window.addEventListener('keydown', onKey)
})
onUnmounted(() => {
    window.removeEventListener('resize', measureTop)
    window.removeEventListener('keydown', onKey)
    for (const t of fireTimers) clearTimeout(t)
    cancelAnimationFrame(raf)
    cancelAnimationFrame(glide)
    clearTimeout(autoTimer)
    clearTimeout(walkTimer)
    visitTimers.forEach(clearTimeout)
    stopMusic()
})
</script>
