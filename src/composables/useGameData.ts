import { computed, nextTick, ref } from 'vue'
import * as api from '@/api/client'
import type { ActivityItem, GameEvent, RulesResponse, ShopItemKey, ShotResult, StateResponse, StreamUpdate, TaskView } from '@/api/types'
import { useSession } from '@/composables/useSession'
import { barrageAttackers, barrageKey } from '@/utils/barrage'
import { fireCallFor, fireVoiceSrc } from '@/utils/fireVoice'
import { fleetsOf, shotsOf, teamsOf } from '@/utils/gameModel'
import { playsOut, unseenLandingSound } from '@/utils/liveShot'
import { playSound, refreshSoundTab, stopMusicNow } from '@/utils/sound'

// How long every client holds a fired shot before showing it is the length of the voice line that
// calls it (utils/fireVoice.ts), the same for everyone since it's picked from the shot's seed. The
// backend broadcasts shot_fired the moment the shot resolves, so the window starts at the same
// instant everywhere, giving people time to switch to the attacking team's board and watch it land.

/** A shot that has been fired but whose animation is still counting down. */
export interface PendingAttack {
    attackerTeamId: number
    targetTeamId: number
    coord: string
}

/** A shot someone (possibly another client) just fired, for replaying its animation. */
export interface ShotFiredSignal {
    attackerTeamId: number
    targetTeamId: number
    coord: string
    result: ShotResult
    sunkShipKey: string | null
    animationSeed: number
    /** When the server recorded it, which picks the pool of attack styles it chooses from. */
    firedAt: string
    /** One cell of a Port Sarim barrage: its shots play together as one attack. */
    barrage?: boolean
}

const session = useSession()

const rules = ref<RulesResponse | null>(null)
const state = ref<StateResponse | null>(null)
const errorMessage = ref<string | null>(null)
const connected = ref(false)
// Reassigned on every shot_fired event (from any client), but only once the
// warning window has elapsed. Components watch its identity to replay the
// attack animation in sync across all viewers.
const lastShotFired = ref<ShotFiredSignal | null>(null)
// Shots inside their warning window right now — drives the blinking fleet card.
const pendingAttacks = ref<PendingAttack[]>([])

const teams = computed(() => teamsOf(state.value))
const shots = computed(() => shotsOf(state.value))
const fleets = computed(() => fleetsOf(state.value))

// Shots whose result mustn't show yet: announced, but the shell hasn't landed.
// Their data still loads as normal (so it's ready at impact); visibleShots and
// visibleFleets just hide it from every view until then. A board animating the
// shot claims it and reports the impact; on a page with nothing animating it,
// it's released when the countdown ends — there's nothing there to spoil.
const inFlight = ref(new Map<string, ShotFiredSignal>())
const claimed = new Set<string>()
const shotKey = (s: { attackerTeamId: number; coord: string }) => `${s.attackerTeamId}:${s.coord}`

const inFlightKeys = computed(() => new Set(inFlight.value.keys()))
const visibleShots = computed(() => shots.value.filter((s) => !inFlight.value.has(shotKey(s))))
const visibleFleets = computed(() => {
    const sinking = [...inFlight.value.values()].filter((s) => s.sunkShipKey)
    if (!sinking.length) return fleets.value
    return fleets.value.map((team) => {
        const keys = new Set(sinking.filter((s) => s.targetTeamId === team.teamId).map((s) => s.sunkShipKey))
        if (!keys.size) return team
        return {
            ...team,
            fleetDestroyed: false,
            // The cells go too: a wreck drawn early would spoil the shot.
            ships: team.ships.map((ship) => (keys.has(ship.key) ? { ...ship, sunk: false, cells: undefined } : ship)),
        }
    })
})

/** A board is animating this shot: keep its result hidden until landShot(). */
function claimLanding(key: string) {
    claimed.add(key)
}

/** The shell has landed (or its animation was cancelled): show the result. */
function landShot(key: string) {
    claimed.delete(key)
    inFlight.value.delete(key)
}

let started = false
// Shots already announced, so a shot never opens two warning windows (a team
// can only fire at a coord once).
const announced = new Set<string>()
// Barrages (and single shots) whose call has played, and the warning window it set for all their cells.
const volleyWarnings = new Map<string, number>()
/** When the browser last woke this tab from a freeze, or null if it never froze it. */
let wokeAt: number | null = null
// The newest update applied; reconnects ask the server to replay what came after.
let lastSeq: number | null = null

function reportError(err: unknown) {
    errorMessage.value = err instanceof Error ? err.message : String(err)
}

// Several events often arrive together (a shot plus team_updated, a burst of
// Dink progress); they share one refetch.
function coalesced(fn: () => Promise<void>) {
    let queued = false
    return () => {
        if (queued) return
        queued = true
        setTimeout(() => {
            queued = false
            fn().catch(reportError)
        }, 50)
    }
}

/**
 * Takes a newer state. A refetch that set off before a pushed update can land after it, and must not put the
 * board back.
 */
function applyState(next: StateResponse) {
    if (!state.value || next.seq >= state.value.seq) state.value = next
}

const refreshState = coalesced(async () => {
    applyState(await api.getState())
})
const refreshMe = coalesced(session.refreshMe)
// The task count only appears in /rules from the start.
const refreshRules = coalesced(async () => {
    rules.value = await api.getRules()
})

function refreshAll() {
    refreshRules()
    refreshState()
    refreshMe()
}

// ── What the stream pushes besides the state ──
// The stream carries the data, so views apply it instead of refetching (see docs/api.md, GET /stream).

type Listener<T extends unknown[]> = (...args: T) => void
const feedListeners = new Set<Listener<[ActivityItem]>>()
const taskRowListeners = new Set<Listener<[number, TaskView[]]>>()
const tasksStaleListeners = new Set<Listener<[number | null]>>()
const reconnectListeners = new Set<Listener<[]>>()

function listen<T extends unknown[]>(set: Set<Listener<T>>, fn: Listener<T>) {
    set.add(fn)
    return () => {
        set.delete(fn)
    }
}

/** Each accepted Dink post, shaped as a `/feed` item. */
export const onFeedItem = (fn: Listener<[ActivityItem]>) => listen(feedListeners, fn)
/** Task rows that changed, for one team. */
export const onTaskRows = (fn: Listener<[number, TaskView[]]>) => listen(taskRowListeners, fn)
/** A team's task list (or every team's, null) may have changed without its rows coming along: reload it. */
export const onTasksStale = (fn: Listener<[number | null]>) => listen(tasksStaleListeners, fn)
/** The stream came back after a drop: anything not replayed by seq (the feed) has to be reloaded. */
export const onReconnect = (fn: Listener<[]>) => listen(reconnectListeners, fn)

/** What an update's events call for, beyond what a live update already brought. */
interface Needs {
    state: boolean
    me: boolean
    rules: boolean
    /** Teams whose task lists the events touched; null in the set means every team. */
    tasks: Set<number | null>
}

function handleEvent(evt: GameEvent, at: string, barrages: Set<number>, needs: Needs) {
    switch (evt.type) {
        case 'shot_fired':
            announceAttack(
                {
                    attackerTeamId: evt.attacker,
                    targetTeamId: evt.target,
                    coord: evt.coord,
                    result: evt.result,
                    sunkShipKey: evt.ship,
                    animationSeed: evt.seed,
                    firedAt: at,
                    barrage: barrages.has(evt.attacker),
                },
                at,
                needs,
            )
            break
        // Bullets and tasks are public, so any team's change shows on /state.
        case 'team_updated':
            needs.state = true
            needs.tasks.add(evt.team)
            if (evt.team === session.myTeamId.value) needs.me = true
            break
        // The bullet cap is on /state.
        case 'rules_changed':
            needs.state = true
            break
        case 'roster_changed':
        case 'game_started':
            needs.state = needs.me = needs.rules = true
            needs.tasks.add(null)
            break
        case 'game_finished':
        // A Port Sarim line can change either team (a plunder, a revealed decoy), and the ledger is on /state.
        case 'port_sarim':
            needs.state = needs.me = true
            break
    }
}

/** Applies one stream update: its events, then the data it carries or, on a replay, refetches. */
function applyUpdate(update: StreamUpdate) {
    const needs: Needs = { state: false, me: false, rules: false, tasks: new Set() }
    const barrages = barrageAttackers(update.events)
    for (const evt of update.events) handleEvent(evt, update.at, barrages, needs)
    // After the events, so a shot it carries is already marked in flight and stays hidden until it lands.
    if (update.state) {
        applyState(update.state)
        for (const [team, rows] of Object.entries(update.tasks ?? {})) {
            taskRowListeners.forEach((fn) => fn(Number(team), rows))
        }
    } else {
        if (needs.state) refreshState()
        needs.tasks.forEach((team) => tasksStaleListeners.forEach((fn) => fn(team)))
    }
    // Your own team's ships, bullets and gold are private, so they're never on the public stream.
    if (needs.me) refreshMe()
    if (needs.rules) refreshRules()
}

/**
 * Opens the warning window for a shot: its voice call + blinking card now, animation and
 * the refreshed board once it closes. The shot is in flight from the very
 * start, so its result stays hidden everywhere (see inFlight) — even when other
 * events reload the state while the countdown runs.
 */
function announceAttack(shot: ShotFiredSignal, at: string, needs: Needs) {
    const key = shotKey(shot)
    if (announced.has(key)) return
    announced.add(key)
    needs.state = true
    // Stale, or backlog from a tab waking up: the result just shows (utils/liveShot.ts).
    if (!playsOut(at, Date.now(), wokeAt)) return
    inFlight.value.set(key, shot)

    pendingAttacks.value.push({ attackerTeamId: shot.attackerTeamId, targetTeamId: shot.targetTeamId, coord: shot.coord })
    // A voice calls the shot (in place of the old siren), the same line for every viewer, and the
    // attack starts when he finishes. A barrage's cells come in together and get one call between
    // them, so they all wait for the first cell's line.
    const volley = barrageKey(shot)
    let warningMs = volleyWarnings.get(volley)
    if (warningMs === undefined) {
        const call = fireCallFor(shot.animationSeed)
        warningMs = call.warningMs
        volleyWarnings.set(volley, warningMs)
        // Only the one tab that plays sound calls it (utils/soundTab.ts), in the background too.
        const src = fireVoiceSrc(call.line)
        refreshSoundTab().then(() => playSound(src))
    }

    setTimeout(() => {
        pendingAttacks.value = pendingAttacks.value.filter(
            (a) => !(a.attackerTeamId === shot.attackerTeamId && a.coord === shot.coord),
        )
        if (document.visibilityState === 'hidden') return landUnseen(shot, volley)
        lastShotFired.value = shot
        // A board animating the shot claims it during this flush; otherwise reveal now.
        nextTick(() => {
            if (!claimed.has(key)) inFlight.value.delete(key)
        })
    }, warningMs)
}

// Volleys whose landing sound a background tab has played, so a barrage's cells share one.
const landedUnseen = new Set<string>()

/**
 * The countdown ended in a background tab. The browser freezes animations there, so a board given
 * the shot would sit on it and play the whole attack, sounds and all, when the tab comes back. The
 * result shows at once instead, and a landing sound tells the player in the other tab how it went.
 */
function landUnseen(shot: ShotFiredSignal, volley: string) {
    const cells = [...inFlight.value.values()].filter((s) => barrageKey(s) === volley)
    inFlight.value.delete(shotKey(shot))
    if (landedUnseen.has(volley)) return
    landedUnseen.add(volley)
    playSound(unseenLandingSound(cells.map((s) => s.result)))
}

function start() {
    if (started) return
    started = true
    // Going into the background, the boards skip the attacks they're playing (BattleshipBoard.vue);
    // their music goes with them. Countdowns run on, so a call that started keeps going.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') stopMusicNow()
    })
    // A background tab gets its shots as they come; only one the browser froze gets them in a burst.
    document.addEventListener('resume', () => (wokeAt = Date.now()))

    api.getRules()
        .then((r) => (rules.value = r))
        .catch(reportError)
    // The first load also marks every shot so far as announced, so none of them
    // replays as if it had just been fired.
    api.getState()
        .then((s) => {
            applyState(s)
            for (const shot of shotsOf(s)) announced.add(shotKey(shot))
            lastSeq ??= s.seq
        })
        .catch(reportError)
    session.refreshMe().catch(reportError)

    let dropped = false
    api.connectStream(
        {
            update: (ev) => {
                const update = JSON.parse(ev.data) as StreamUpdate
                if (lastSeq !== null && update.seq <= lastSeq) return
                lastSeq = update.seq
                applyUpdate(update)
            },
            feed: (ev) => {
                const item = JSON.parse(ev.data) as ActivityItem
                feedListeners.forEach((fn) => fn(item))
            },
            // An admin rewrote history: everything may have changed.
            resync: (ev) => {
                lastSeq = Number(ev.lastEventId) || lastSeq
                refreshAll()
                tasksStaleListeners.forEach((fn) => fn(null))
                reconnectListeners.forEach((fn) => fn())
            },
        },
        () => lastSeq,
        {
            onOpen: () => {
                connected.value = true
                // Missed updates replay by seq; feed lines aren't kept, so views reload those.
                if (dropped) reconnectListeners.forEach((fn) => fn())
                dropped = false
            },
            onDrop: () => {
                connected.value = false
                dropped = true
            },
        },
    )
}

/** Spends a bullet. The result arrives for everyone, this client included, as a shot_fired event. */
async function fireAt(coord: string) {
    const code = session.teamCode.value
    if (!code) throw new Error('Log in with your team code to fire')
    try {
        await api.fire(code, coord)
        refreshMe()
    } catch (err) {
        reportError(err)
        throw err
    }
}

/**
 * Buys an item at Port Sarim and uses it at once. What it did arrives for
 * everyone as a port_sarim event (and a barrage's shots as shot_fired).
 */
async function buyItem(item: ShopItemKey, target: string | null, category: string | null = null) {
    const code = session.teamCode.value
    if (!code) throw new Error('Log in with your team code to shop')
    await api.buy(code, item, target, category)
    refreshMe()
}

export function useGameData() {
    start()
    return {
        rules,
        state,
        teams,
        fleets,
        errorMessage,
        connected,
        lastShotFired,
        pendingAttacks,
        visibleShots,
        visibleFleets,
        inFlightKeys,
        claimLanding,
        landShot,
        fireAt,
        buyItem,
        refreshState,
        refreshMe,
    }
}
