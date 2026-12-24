// Hand-mirrored from tea-battleships-bingo-be: src/main/java/.../api/Views.java and docs/api.md.

export type Phase = 'setup' | 'running' | 'finished'
/** What a shot showed as it landed. A decoy hit lands as a plain `hit`. */
export type ShotResult = 'hit' | 'miss' | 'sunk'
/** A shot as the boards show it now: a decoy hit turns into `decoy` once it is revealed. */
export type BoardShotResult = ShotResult | 'decoy'
/** Degrees a ship turns clockwise from its shape. */
export type Rotation = 0 | 90 | 180 | 270
export type FinishReason = 'fleet_sunk' | 'time_up' | 'ended_by_admin'

export interface ShipSpec {
    key: string
    name: string
    /** How many cells it covers. */
    length: number
    image: string | null
    /** Its footprint at rotation 0, a row per string, `#` for a cell (a plus is ['.#.', '###', '.#.']). */
    shape: string[]
}

// GET /rules

export interface BoardShape {
    width: number
    height: number
    /** `#` is a playable cell, anything else is not. Rows can be shorter than `width`. */
    rows: string[]
}

export interface RulesResponse {
    board: BoardShape
    fleet: ShipSpec[]
    endsAt: string | null
    /** 0 until the game starts: during setup only a preview of the tasks is out, and the full count stays secret. */
    tasks: number
    shop: ShopRules
}

export type ShopItemKey =
    | 'sonar'
    | 'shield'
    | 'decoy'
    | 'frozen_powder'
    | 'snow_blind'
    | 'plunder'
    | 'double_down'
    | 'whiteout'
    | 'sabotage'
    | 'lifeboat'
    | 'barrage'

/** Which waters an item aims at. */
export type ShopTarget = 'enemy' | 'own' | 'none'

/** A find's odds per shot: `chance` from 0 to 1, gold uniform from `min` to `max`. */
export interface Find {
    chance: number
    min: number
    max: number
}

/** Port Sarim. `items` is empty only when the event has no shop; they are listed from setup on, but sell only while running. */
export interface ShopRules {
    startingGold: number
    salvage: { miss: Find; hit: Find }
    /** Gold to the owner when a ship of this name sinks. */
    sinkPayout: Record<string, number>
    /** In shop order. */
    items: ShopItem[]
}

/** One item for sale. The knobs are null when the item doesn't use them. */
export interface ShopItem {
    key: ShopItemKey
    target: ShopTarget
    /** It costs a bullet as well as the gold. */
    bullet: boolean
    price: number
    /** How many a team may buy in the whole game. Nothing restocks. */
    stock: number
    size: number | null
    hours: number | null
    shots: number | null
    chance: number | null
}

// GET /state

export interface CompletedTask {
    task: string
    name: string
    /** The member credited, or null when an admin completed it without naming one. */
    by: string | null
    at: string
    /** Bullets the team got to keep: 2 with Double Down, 0 when Plunder took it. */
    bullets: number
    /** Bullets the enemy's Plunder took from it. */
    plundered: number
    /** Bullets lost to the bullet cap. Absent from a backend older than the cap. */
    lost?: number
}

/** Afloat or sunk, nothing in between: `cells` appear only once the ship is sunk. */
export interface PublicShip {
    key: string
    name: string
    length: number
    image: string | null
    shape: string[]
    sunk: boolean
    cells: string[] | null
    /** Set with `cells`, once the ship is sunk. */
    rotation: Rotation | null
    sunkAt: string | null
}

export interface ShotView {
    coord: string
    result: BoardShotResult
    /** Set only when the shot sank the ship. */
    ship: string | null
    at: string
    /** Every client resolves it to the same attack animation. */
    seed: number
}

export interface PublicTeam {
    id: number
    name: string
    members: string[]
    /** Unspent. Public: anyone may count a team's bullets. */
    bullets: number
    bulletsEarned: number
    gold: number
    /** How many of this team's next shots may misfire (frozen powder). */
    frozenShots: number
    /** How many of this team's next shots land on a random open cell instead (snow blind). */
    snowBlind: number
    /** How many of this team's next earned bullets go to the enemy (plunder). */
    plundered: number
    /** How many of this team's next tasks give an extra bullet. */
    doubleDown: number
    /** Lifeboats waiting for this team's next sunk ship. A launched one is in `fleet`, keyed `lifeboat`. */
    lifeboats: number
    /** Shields over this team's waters that are still up. */
    shields: Shield[]
    /** The enemy's whiteouts on this team's task categories that are still on. */
    whiteouts: Whiteout[]
    /** Ids of this team's tasks the enemy sabotaged: they need twice as much for the rest of the game. */
    sabotaged: string[]
    /** What the team may still buy of each item this game. Empty before the start. */
    stock: StockLeft[]
    completedTasks: CompletedTask[]
    fleet: PublicShip[]
    /** The enemy's shots at this team's board. */
    shotsReceived: ShotView[]
}

export interface StateResponse {
    seq: number
    phase: Phase
    startedAt: string | null
    endsAt: string | null
    finishedAt: string | null
    /** A team id; null while playing and after a draw. */
    winner: number | null
    finishReason: FinishReason | null
    /** How many unspent bullets a team can hold; null (or absent, from an older backend) for any number. */
    bulletCap?: number | null
    teams: PublicTeam[]
    /** Port Sarim's public log, oldest first. */
    ledger: LedgerEntry[]
}

export interface Shield {
    cells: string[]
    until: string
}

/** The team's tasks in `category` count for nothing until `until`. */
export interface Whiteout {
    category: string
    until: string
}

export interface StockLeft {
    item: ShopItemKey
    left: number
}

/**
 * One line of Port Sarim's log. `kind` says which fields are set:
 * - `bought`: `item` and `gold` (the price), plus what it did: sonar sets
 *   `coord`, `cells` and `count`; shield `cells` and `until`; whiteout
 *   `category` and `until`; barrage `coord` and `cells`. A decoy's cell is
 *   never logged.
 * - `salvage`: `gold` found on a shot at `coord`; `won` when that shot hit.
 * - `sink_payout`: `gold` paid to `team` when its `ship` sank.
 * - `misfire`: `team`'s shot at `coord` misfired.
 * - `snow_blind`: `team` aimed at `coord` but fired at the one cell in `cells`
 *   (possibly the same one). The shot itself follows as usual.
 * - `decoy_revealed`: the hit at `coord` in `team`'s waters was a decoy.
 * - `double_down`: a task gave `team` an extra bullet.
 * - `plundered`: `team` took the bullet the enemy had just earned.
 * - `lifeboat`: a lifeboat escaped `team`'s wreck of `ship`; where to is secret.
 */
export interface LedgerEntry {
    kind:
        | 'bought'
        | 'salvage'
        | 'sink_payout'
        | 'misfire'
        | 'snow_blind'
        | 'decoy_revealed'
        | 'double_down'
        | 'plundered'
        | 'lifeboat'
        /** An admin gave (or took) `gold`. */
        | 'admin_gold'
        /** An admin cleared `team`'s `item` effect. */
        | 'admin_cleared'
    team: number
    at: string
    item: ShopItemKey | null
    coord: string | null
    cells: string[] | null
    count: number | null
    gold: number | null
    won: boolean | null
    ship: string | null
    until: string | null
    /** Every client picks the same flavour text from it. */
    seed: number
    /** The whited-out category, on a whiteout's `bought` line. */
    category?: string | null
}

// GET /team/me

export interface OwnShip {
    key: string
    name: string
    length: number
    image: string | null
    shape: string[]
    /** The top-left corner of its footprint; null until placed. */
    at: string | null
    rotation: Rotation | null
    cells: string[] | null
    hits: string[]
    sunk: boolean
}

export interface TaskView {
    id: string
    name: string
    description: string
    /** A cryptic clue task's riddles, one per casket, apart from the description's steps. Empty otherwise. */
    riddles: string[]
    /** An image URL (the OSRS wiki's), or null. */
    icon: string | null
    /** The task list's group ("Bosses", "Raids", "Slayer"…), or null. */
    category: string | null
    tags: string[]
    target: number
    done: number
    /** Progress per key: item, boss, or part of a compound task. */
    counts: Record<string, number>
    /** Everything that would move the task, dropped yet or not. Empty for open-ended tasks. */
    parts: TaskPart[]
    /** What each member added, most first. A hand completion adds nobody; hand-added progress credits whoever the admin picked. */
    crew: TaskCredit[]
    completed: boolean
    completedBy: string | null
    completedAt: string | null
    /** The enemy doubled it: `target` and each part's `need` are already doubled, the description isn't. */
    sabotaged: boolean
}

/**
 * One member's share of a task. `counts` is keyed by the finest thing each drop
 * matched: the item, even inside a compound task's part ("Ancient relic", not
 * "Ancient artefacts"), else the boss, pet or part name, or "value"/"clue" for
 * open-ended tasks. `total` sums them.
 */
export interface TaskCredit {
    name: string
    total: number
    counts: Record<string, number>
    /**
     * How much of the task their drops did, 0 to 1. Every part weighs the same
     * however many it needs, and on an alternatives task only the option that
     * finished it counts.
     */
    share: number
}

export interface TaskPart {
    name: string
    /** `part` of a task that needs every part; `option` of one that any one option finishes. */
    kind: 'item' | 'boss' | 'monster' | 'pet' | 'combat_achievement' | 'part' | 'option'
    /** Where it has to come from; null when any source counts. */
    sources: string[] | null
    count: number
    /**
     * How many of this part the task wants on its own ("each of the three
     * shards"), or null when any mix counts towards the task's target ("any 5
     * uniques", repeats included).
     */
    need: number | null
    /**
     * An image URL (the OSRS wiki's) for the part of a compound or alternatives
     * task, whose name is only a label; null otherwise.
     */
    icon: string | null
    /** The items (and pets) such a part takes, when it takes items; null otherwise. */
    items: string[] | null
}

export interface MeResponse {
    seq: number
    team: number
    name: string
    phase: Phase
    canPlaceShips: boolean
    canFire: boolean
    bullets: number
    bulletsEarned: number
    gold: number
    ships: OwnShip[]
    /** Private to the team until one is hit and revealed. */
    decoys: Decoy[]
    shotsFired: ShotView[]
    tasks: TaskView[]
}

export interface Decoy {
    coord: string
    /** The enemy fired at it. */
    hit: boolean
    /** Everyone can now see it was a decoy. */
    revealed: boolean
}

// GET /team/feed

export interface Drop {
    name: string
    quantity: number
    priceEach: number
}

export type Observation =
    | { kind: 'loot'; source: string; items: Drop[] }
    | { kind: 'clue'; tier: string; items: Drop[] }
    | { kind: 'kill_count'; boss: string; seconds: number | null; lap: boolean }
    | { kind: 'slayer'; task: string }
    | { kind: 'pet'; name: string }
    | { kind: 'combat_achievement'; task: string }
    | { kind: 'death'; killer: string | null; pvp: boolean }

/** One of the team's own Dink events. */
export interface ActivityItem {
    id: number
    at: string
    team: number
    rsn: string
    /** The roster name behind `rsn`; null if the account has since been removed. */
    member: string | null
    observation: Observation
    /** It moved one of the team's tasks. */
    counted: boolean
}

export interface SeqResponse {
    seq: number
}

// Admin

export interface AdminMember {
    /** Empty for an RSN Dink posted for that nobody registered. */
    name: string
    accounts: string[]
    lastDinkPost: string | null
    dinkPosts: number
}

export interface AdminTeam {
    id: number
    name: string
    members: AdminMember[]
    /** The whole fleet, as the team itself sees it. */
    ships: OwnShip[]
    decoys: Decoy[]
    bullets: number
    bulletsEarned: number
    /** Task ids. */
    completedTasks: string[]
}

export interface TaskRef {
    id: string
    name: string
}

export interface JournalEntry {
    seq: number
    at: string
    /** The journaled command as JSON. */
    command: string
}

export interface AdminOverview {
    seq: number
    state: StateResponse
    /** Every task, for the manual completion form. */
    tasks: TaskRef[]
    teams: AdminTeam[]
    unknownAccounts: AdminMember[]
    journal: JournalEntry[]
}

export type AdminAction =
    | { type: 'create_team'; name: string }
    | { type: 'rename_team'; team: number; name: string }
    | { type: 'reset_team_code'; team: number }
    | { type: 'add_member'; team: number; name: string }
    | { type: 'remove_member'; team: number; name: string }
    /** `member` becomes `name`; their task credit moves along. */
    | { type: 'rename_member'; team: number; member: string; name: string }
    | { type: 'add_account'; team: number; member: string; rsn: string }
    | { type: 'remove_account'; team: number; rsn: string }
    | { type: 'place_ship'; team: number; ship: string; at: string; rotation: Rotation }
    | { type: 'remove_ship'; team: number; ship: string }
    | { type: 'start_game' }
    | { type: 'end_game' }
    | { type: 'complete_task'; team: number; task: string; member?: string }
    /** `key` is one of the task's `parts` names; left out for an open-ended task. */
    | { type: 'add_progress'; team: number; task: string; key?: string; amount: number; member?: string }
    | { type: 'adjust_gold'; team: number; amount: number }
    | { type: 'give_item'; team: number; item: ShopItemKey; target?: string; category?: string }
    | { type: 'reset_shop'; team: number; what: ShopReset }

/** What an admin can clear from a team's Port Sarim state. `plunder` is one waiting for this team's next bullet. */
export type ShopReset = 'shields' | 'decoys' | 'frozen_powder' | 'snow_blind' | 'plunder' | 'double_down' | 'whiteout' | 'sabotage' | 'lifeboat'

export interface AdminActionResult {
    seq: number
    /** Only for create_team and reset_team_code: the new code, shown this once. */
    code: string | null
}

export interface ApiErrorBody {
    error: string
}

// GET /stream

export type GameEvent =
    | { type: 'roster_changed'; team: number }
    | { type: 'team_updated'; team: number }
    /** The bullet cap changed. */
    | { type: 'rules_changed' }
    | { type: 'game_started'; at: string }
    | { type: 'task_completed'; team: number; task: string; name: string; by: string | null; at: string }
    | {
          type: 'shot_fired'
          attacker: number
          target: number
          coord: string
          result: ShotResult
          ship: string | null
          cells: string[] | null
          seed: number
          at: string
      }
    | { type: 'game_finished'; winner: number | null; reason: FinishReason; at: string }
    | { type: 'port_sarim'; entry: LedgerEntry }

export interface StreamUpdate {
    seq: number
    at: string
    events: GameEvent[]
    /**
     * `/state` as of this update, on live updates. Null on updates replayed after a reconnect: those refetch.
     * Optional so a backend from before the data-carrying stream still works.
     */
    state?: StateResponse | null
    /** By team id, the rows of that team's task list that changed (`{}`: none). Null when `state` is. */
    tasks?: Record<string, TaskView[]> | null
}

/** `GET /hours`: time played during the game, from Dink's logins and logouts. Cached a minute server-side. */
export interface HoursView {
    /** The game's window; null during setup, when every count is 0. */
    since: string | null
    until: string | null
    teams: TeamHours[]
}

export interface TeamHours {
    id: number
    name: string
    /** Its players' seconds added up. */
    seconds: number
    /** Most first. A main and their alts are one player, time on both at once counted once. */
    players: { name: string; seconds: number }[]
}

/** `GET /crew`: who's playing on each team, what they've been doing lately and which open tasks it helps. */
export interface CrewView {
    /** How far back `activities` reach. */
    windowMinutes: number
    teams: CrewTeam[]
}

export interface CrewTeam {
    id: number
    name: string
    /** Playing first, then whoever was seen last. */
    players: CrewPlayer[]
}

export type CrewStatus = 'active' | 'online' | 'offline'

export interface CrewPlayer {
    name: string
    accounts: string[]
    /** active: did something in the last 10 minutes; online: logged in or posted in the last hour. */
    status: CrewStatus
    lastSeen: string | null
    /** The world of the latest login, or null. */
    world: number | null
    /** In the window, busiest first (at most two). */
    activities: CrewActivity[]
    /** With nothing in the window: the latest activity however old, or null. */
    last: CrewActivity | null
    /** The latest drops that moved a task, newest first. */
    credits: CrewCredit[]
}

export interface CrewActivity {
    /** source: kills of a boss or loot from one source; clue: caskets of one tier. */
    kind: 'source' | 'clue'
    /** The source or boss as Dink names it, or the clue tier ("hard"). */
    label: string
    count: number
    since: string
    at: string
    /** The team's open tasks this moves, most specific first. */
    helps: CrewHelp[]
}

export interface CrewHelp {
    id: string
    name: string
    done: number
    target: number
}

export interface CrewCredit {
    task: string
    name: string
    amount: number
    at: string
}
