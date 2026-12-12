import { computed, nextTick, ref } from 'vue'
import * as api from '@/api/client'
import type { GameEvent, RulesResponse, ShopItemKey, ShotResult, StateResponse, StreamUpdate } from '@/api/types'
import { useSession } from '@/composables/useSession'
import { barrageAttackers, barrageKey } from '@/utils/barrage'
import { fireCallFor, fireVoiceSrc } from '@/utils/fireVoice'
import { fleetsOf, shotsOf, teamsOf } from '@/utils/gameModel'
import { playSound } from '@/utils/sound'

// How long every client holds a fired shot before showing it is the length of the voice line that
// calls it (utils/fireVoice.ts), the same for everyone since it's picked from the shot's seed. The
// backend broadcasts shot_fired the moment the shot resolves, so the window starts at the same
// instant everywhere, giving people time to switch to the attacking team's board and watch it land.

/**
 * A shot older than this when it reaches us (replayed after a reconnect) is
 * history, not news: it shows at once, without the countdown and animation.
 */
const STALE_SHOT_MS = 30000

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

const refreshState = coalesced(async () => {
    state.value = await api.getState()
})
const refreshMe = coalesced(session.refreshMe)
// The tasks and Port Sarim's items only appear in /rules from the start.
const refreshRules = coalesced(async () => {
    rules.value = await api.getRules()
})

function refreshAll() {
    refreshRules()
    refreshState()
    refreshMe()
}

function handleEvent(evt: GameEvent, at: string, barrages: Set<number>) {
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
            )
            break
        // Bullets and tasks are public, so any team's change shows on /state.
        case 'team_updated':
            refreshState()
            if (evt.team === session.myTeamId.value) refreshMe()
            break
        case 'roster_changed':
        case 'game_started':
            refreshAll()
            break
        case 'game_finished':
        // A Port Sarim line can change either team (a plunder, a revealed decoy), and the ledger is on /state.
        case 'port_sarim':
            refreshState()
            refreshMe()
            break
    }
}

/**
 * Opens the warning window for a shot: its voice call + blinking card now, animation and
 * the refreshed board once it closes. The shot is in flight from the very
 * start, so its result stays hidden everywhere (see inFlight) — even when other
 * events reload the state while the countdown runs.
 */
function announceAttack(shot: ShotFiredSignal, at: string) {
    const key = shotKey(shot)
    if (announced.has(key)) return
    announced.add(key)
    if (Date.now() - Date.parse(at) > STALE_SHOT_MS) {
        refreshState()
        return
    }
    inFlight.value.set(key, shot)
    refreshState()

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
        playSound(fireVoiceSrc(call.line))
    }

    setTimeout(() => {
        pendingAttacks.value = pendingAttacks.value.filter(
            (a) => !(a.attackerTeamId === shot.attackerTeamId && a.coord === shot.coord),
        )
        lastShotFired.value = shot
        // A board animating the shot claims it during this flush; otherwise reveal now.
        nextTick(() => {
            if (!claimed.has(key)) inFlight.value.delete(key)
        })
    }, warningMs)
}

function start() {
    if (started) return
    started = true

    api.getRules()
        .then((r) => (rules.value = r))
        .catch(reportError)
    // The first load also marks every shot so far as announced, so none of them
    // replays as if it had just been fired.
    api.getState()
        .then((s) => {
            state.value = s
            for (const shot of shotsOf(s)) announced.add(shotKey(shot))
            lastSeq ??= s.seq
        })
        .catch(reportError)
    session.refreshMe().catch(reportError)

    api.connectStream(
        {
            update: (ev) => {
                const update = JSON.parse(ev.data) as StreamUpdate
                if (lastSeq !== null && update.seq <= lastSeq) return
                lastSeq = update.seq
                const barrages = barrageAttackers(update.events)
                for (const evt of update.events) handleEvent(evt, update.at, barrages)
            },
            // An admin rewrote history: everything may have changed.
            resync: (ev) => {
                lastSeq = Number(ev.lastEventId) || lastSeq
                refreshAll()
            },
        },
        () => lastSeq,
        {
            onOpen: () => (connected.value = true),
            onDrop: () => (connected.value = false),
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
