// Port Sarim, the shop. The server decides every outcome; this mirrors its
// checks only so the page never offers a purchase it would refuse, and turns
// the public ledger into lines worth reading.

import type { BoardShape, LedgerEntry, ShopItem, ShopItemKey, StockLeft, TaskView, Whiteout } from '@/api/types'
import { isPlayable } from '@/utils/board'
import { formatCoord, parseCoord } from '@/utils/coord'
import { wikiImageUrl } from '@/utils/itemImage'
import { possessive } from '@/utils/possessive'
import { taskCategories } from '@/utils/taskCategories'

export interface ItemInfo {
    name: string
    /** An OSRS item's wiki image, mirrored locally by scripts/sync-item-images.mjs. */
    icon: string
    /** What it does, with this event's numbers. */
    blurb: (item: ShopItem) => string
    /** Shown while aiming. */
    aimHint?: string
}

/** Gold, wherever the site shows a coin. */
export const GOLD_ICON = wikiImageUrl('Coins 10000')

const pct = (chance: number | null) => `${Math.round((chance ?? 0) * 100)}%`

export const ITEM_INFO: Record<ShopItemKey, ItemInfo> = {
    sonar: {
        name: 'Sonar',
        icon: wikiImageUrl('Sextant'),
        blurb: (i) => `Counts the ship cells in a ${i.size}×${i.size} patch of enemy waters. Everyone sees the reading.`,
        aimHint: 'Pick the centre of the patch to sound',
    },
    shield: {
        name: 'Ice Shield',
        icon: wikiImageUrl('Elemental shield'),
        blurb: (i) =>
            `Freezes a ${i.size}×${i.size} patch of your waters for ${i.hours}h. Enemy shots can't land there, and everyone can see it.`,
        aimHint: 'Pick the top-left cell of the patch to freeze',
    },
    decoy: {
        name: 'Decoy Buoy',
        icon: '/images/ships/decoy-buoy.webp',
        blurb: (i) =>
            `A fake one-cell ship in your waters. A hit on it looks real to everyone until ${i.hours}h later, or until no ship could fit there. Only your team knows where it is.`,
        aimHint: 'Pick open water for the buoy',
    },
    frozen_powder: {
        name: 'Frozen Powder',
        icon: wikiImageUrl('Gunpowder'),
        blurb: (i) =>
            `Damp the enemy's powder: each of their next ${i.shots} shots has a ${pct(i.chance)} chance to misfire and waste the bullet.`,
    },
    snow_blind: {
        name: 'Snow Blind',
        icon: wikiImageUrl('Snow goggles & hat'),
        blurb: () => "Blow snow in the enemy gunners' eyes: their next shot lands on a random cell in your waters, not the one they picked.",
    },
    plunder: {
        name: 'Plunder',
        icon: wikiImageUrl('Pirate hat'),
        blurb: () =>
            'Lie in wait: the next bullet the enemy earns comes to you instead. Bullets they already hold are safe.',
    },
    double_down: {
        name: 'Double Down',
        icon: wikiImageUrl('Pieces of eight'),
        blurb: () => 'Your next completed task pays two bullets instead of one.',
    },
    whiteout: {
        name: 'Whiteout',
        icon: wikiImageUrl('Snow globe'),
        blurb: (i) =>
            `Bury one of the enemy's task categories in snow for ${i.hours}h: their drops for those tasks count for nothing. Everyone sees it.`,
    },
    sabotage: {
        name: 'Sabotage',
        icon: wikiImageUrl('Rotten tomato'),
        blurb: (i) =>
            `${i.size} of the enemy's open tasks, picked at random, need twice as much for the rest of the game. Their progress so far stays. Everyone sees which.`,
    },
    lifeboat: {
        name: 'Lifeboat',
        icon: '/images/ships/lifeboat-1.webp',
        blurb: (i) =>
            `When your next ship sinks, its crew escape in a one-cell lifeboat to a random open cell within ${i.size} of the wreck. The enemy has to sink it too. Nobody but you knows where it went.`,
    },
    barrage: {
        name: 'Barrage',
        icon: wikiImageUrl('Ice Barrage'),
        blurb: () =>
            'One bullet fires at five cells: the target and the four beside it. Costs a bullet as well as the gold.',
        aimHint: 'Pick the centre of the barrage',
    },
}

/** The cells an item would touch from `coord`, those on the board. */
export function footprint(item: ShopItem, coord: string, shape: BoardShape): string[] {
    const { row, col } = parseCoord(coord)
    let offsets: [number, number][]
    switch (item.key) {
        case 'sonar':
        case 'shield': {
            const size = item.size ?? 1
            // Sonar centres on the target (an even size leans down and right); a shield hangs from its top-left.
            const from = item.key === 'sonar' ? -Math.floor((size - 1) / 2) : 0
            offsets = []
            for (let dr = from; dr < from + size; dr++) for (let dc = from; dc < from + size; dc++) offsets.push([dr, dc])
            break
        }
        case 'barrage':
            offsets = [
                [0, 0],
                [-1, 0],
                [0, -1],
                [0, 1],
                [1, 0],
            ]
            break
        default:
            offsets = [[0, 0]]
    }
    return offsets
        .map(([dr, dc]) => [row + dr, col + dc] as const)
        .filter(([r, c]) => r >= 0 && c >= 0)
        .map(([r, c]) => formatCoord(r, c))
        .filter((c) => isPlayable(shape, c))
}

/** What's in the waters being aimed at, as far as the viewer may know. */
export interface AimContext {
    shape: BoardShape
    /** Cells of these waters already fired at. */
    firedAt: Set<string>
    /** Cells of these waters under a shield. */
    shielded: Set<string>
    /** Your own ship cells (for a decoy). */
    ownShipCells: Set<string>
    /** Your own decoys (for a decoy). */
    decoys: Set<string>
}

/** Why the server would refuse this target, or null if it would accept it. */
export function aimProblem(item: ShopItem, coord: string, ctx: AimContext): string | null {
    if (!isPlayable(ctx.shape, coord)) return 'Not on the board'
    const cells = footprint(item, coord, ctx.shape)
    switch (item.key) {
        case 'shield':
            return cells.length < (item.size ?? 1) ** 2 ? 'The shield must fit inside your waters' : null
        case 'decoy':
            if (ctx.ownShipCells.has(coord)) return "A decoy can't sit on one of your ships"
            if (ctx.firedAt.has(coord)) return 'The enemy has already fired here'
            if (ctx.decoys.has(coord)) return 'There is already a decoy here'
            return null
        case 'barrage':
            return cells.some((c) => !ctx.firedAt.has(c) && !ctx.shielded.has(c)) ? null : 'Nothing left to hit here'
        default:
            return null
    }
}

/** The barrage cells that would actually be fired at. */
export function barrageCells(item: ShopItem, coord: string, ctx: AimContext): string[] {
    return footprint(item, coord, ctx.shape).filter((c) => !ctx.firedAt.has(c) && !ctx.shielded.has(c))
}

export interface Purse {
    gold: number
    bullets: number
    stock: StockLeft[]
}

/** Why the team can't buy this right now, or null if it can. Shown instead of the Buy button. */
export function buyProblem(item: ShopItem, purse: Purse): string | null {
    const left = purse.stock.find((s) => s.item === item.key)?.left ?? 0
    if (left < 1) return 'Already bought'
    if (purse.gold < item.price) return `Need ${item.price - purse.gold} more gold`
    if (item.bullet && purse.bullets < 1) return 'Needs a bullet too'
    return null
}

/**
 * The enemy categories a whiteout can bury, in chip order, with how many open
 * tasks each still holds. The server refuses a category with nothing open or
 * one already whited out, so those are left out.
 */
export function whiteoutChoices(enemyTasks: TaskView[], active: Whiteout[]): { name: string; open: number }[] {
    const buried = new Set(active.map((w) => w.category))
    const open = enemyTasks.filter((t) => !t.completed)
    return taskCategories(open)
        .filter((c) => !buried.has(c.name))
        .map((c) => ({ name: c.name, open: c.count }))
}

/** When `category` stops being whited out for a team, or null if it isn't. */
export function whitedOutUntil(whiteouts: Whiteout[], category: string | null, now: number): string | null {
    if (!category) return null
    const ends = whiteouts
        .filter((w) => w.category === category && Date.parse(w.until) > now)
        .map((w) => w.until)
        .sort()
    return ends[ends.length - 1] ?? null
}

/** An item being aimed on a board: what it would touch, and why a cell won't do. */
export interface BoardAim {
    footprint: (coord: string) => string[]
    problem: (coord: string) => string | null
    /** What a click does, shown on hover. */
    label: string
}

/** A public sonar reading. */
export interface SonarReading {
    coord: string
    cells: string[]
    count: number
    at: string
}

/** The sonar readings `attacker` took, which all sit in the other team's waters. */
export function sonarsBy(ledger: LedgerEntry[], attacker: number): SonarReading[] {
    return ledger
        .filter((e) => e.kind === 'bought' && e.item === 'sonar' && e.team === attacker && e.coord)
        .map((e) => ({ coord: e.coord!, cells: e.cells ?? [], count: e.count ?? 0, at: e.at }))
}

/** The grid area a sonar patch covers: its cells' bounding box (smaller than the item's size where the patch meets the board's edge). */
export function sonarBox(cells: { row: number; col: number }[]): { row: number; col: number; rows: number; cols: number } | null {
    if (!cells.length) return null
    const rows = cells.map((c) => c.row)
    const cols = cells.map((c) => c.col)
    const row = Math.min(...rows)
    const col = Math.min(...cols)
    return { row, col, rows: Math.max(...rows) - row + 1, cols: Math.max(...cols) - col + 1 }
}

/**
 * What an aim covers, for the aiming panel's footer: "3×3 patch D5–F7" for a full
 * rectangle, "5 cells" for a scattered one (a barrage), null for a single cell.
 */
export function aimSpan(cells: string[]): string | null {
    if (cells.length < 2) return null
    const box = sonarBox(cells.map(parseCoord))!
    if (box.rows * box.cols !== cells.length) return `${cells.length} cells`
    const from = formatCoord(box.row, box.col)
    const to = formatCoord(box.row + box.rows - 1, box.col + box.cols - 1)
    return `${box.cols}×${box.rows} patch ${from}–${to}`
}

// ── The ledger ──

function pick(lines: string[], seed: number): string {
    return lines[Math.floor(Math.abs(seed)) % lines.length]!
}

const SALVAGE_MISS = [
    'missed, but a mermaid surfaced and pressed {gold} gold into the gunner’s hand',
    'missed, and the splash cracked the ice over a lost purse of {gold} gold',
    'missed, but the crew fished a drifting chest out of the slush: {gold} gold',
    'missed, and a startled seagull dropped {gold} gold on the deck',
    'missed, but a Port Sarim fisherman paid {gold} gold for the stunned fish',
    'missed, and found {gold} gold frozen into an iceberg',
    'missed, but a penguin spy sold them gossip and change worth {gold} gold',
]

const SALVAGE_HIT = [
    'hit the ship and looted {gold} gold from the cargo hold',
    'boarded in the confusion and lifted the captain’s purse: {gold} gold',
    'hit, and a chest of {gold} gold bobbed loose from the hull',
    'knocked a crate of rum overboard and sold it back for {gold} gold',
    'split a barrel of coins across the ice and scooped up {gold} gold',
]

const SINK_PAYOUT = [
    'got {gold} gold out of the {ship} before abandoning ship',
    'rowed ashore from the {ship} with the ship’s purse: {gold} gold',
    'sold the {ship}’s cannons in Port Sarim for {gold} gold',
    'claimed the {ship}’s insurance: {gold} gold',
    'salvaged {gold} gold from the frozen wreck of the {ship}',
]

const MISFIRE = [
    'fired at {coord}, but the frozen powder fizzled',
    'aimed at {coord}, and the cannon coughed out a snowball',
    'lit the fuse for {coord}, and it froze solid',
    'fired at {coord}, but the ball stuck fast in an icy barrel',
]

const SNOW_BLIND = [
    'aimed at {coord}, but a gust of snow sent the shot to {landed}',
    'squinted at {coord} through the blizzard and fired at {landed}',
    'lost sight of {coord} in a whiteout; the ball came down on {landed}',
    'wiped the frost off the sights too late: {coord} became {landed}',
]

// A snow-blind shot can still land where it was aimed.
const SNOW_BLIND_LUCKY = [
    'fired blind into the snow at {coord}, and by sheer luck it went there anyway',
    'couldn’t see a thing, but the shot found {coord} all the same',
]

const DECOY_REVEALED = [
    'had the enemy fooled: the hit at {coord} was a painted buoy',
    'had a decoy at {coord}: just a barrel with a flag on it',
    'reeled in the decoy at {coord}, riddled with holes',
]

const PLUNDERED = [
    'boarded {enemy’s} supply boat and made off with their fresh bullet',
    'waylaid {enemy’s} powder runner on the ice and kept the bullet',
    'had a spy on {enemy’s} quay: their new bullet sailed to the wrong ship',
    'cut {enemy’s} cargo net loose and fished their bullet out of the slush',
]

const LIFEBOAT = [
    'rowed away from the wreck of the {ship} in a lifeboat. Where to? Nobody’s saying',
    'lowered a lifeboat off the sinking {ship} and slipped into the fog',
    'got the {ship}’s crew into a lifeboat before she went under. They’re out there somewhere',
]

/** Names the ledger needs: teams by id and ships by key. */
export interface LedgerNames {
    team: (id: number) => string
    ship: (teamId: number, key: string) => string
}

/** One ledger line, without the team's name in front. */
export function ledgerText(e: LedgerEntry, names: LedgerNames): string {
    const fill = (template: string) =>
        template
            .replace(/{gold}/g, String(e.gold ?? 0))
            // {enemy’s} gets the right possessive: "Pirates’", not "Pirates’s".
            .replace(/{enemy’s}/g, possessive(names.team(e.team === 0 ? 1 : 0)))
            .replace(/{enemy}/g, names.team(e.team === 0 ? 1 : 0))
            .replace(/{coord}/g, e.coord ?? '?')
            .replace(/{ship}/g, e.ship ? names.ship(e.team, e.ship) : 'ship')
            .replace(/{landed}/g, e.cells?.[0] ?? '?')
    switch (e.kind) {
        case 'salvage':
            return fill(pick(e.won ? SALVAGE_HIT : SALVAGE_MISS, e.seed))
        case 'sink_payout':
            return fill(pick(SINK_PAYOUT, e.seed))
        case 'misfire':
            return fill(pick(MISFIRE, e.seed))
        case 'snow_blind':
            return fill(pick(e.cells?.[0] === e.coord ? SNOW_BLIND_LUCKY : SNOW_BLIND, e.seed))
        case 'decoy_revealed':
            return fill(pick(DECOY_REVEALED, e.seed))
        case 'double_down':
            return 'doubled down: that task was worth two bullets'
        case 'plundered':
            return fill(pick(PLUNDERED, e.seed))
        case 'lifeboat':
            return fill(pick(LIFEBOAT, e.seed))
        case 'bought':
            // Nothing paid: an admin's gift.
            return boughtText(e, names) + (e.gold === 0 ? ' (on the house)' : '')
        case 'admin_gold':
            return (e.gold ?? 0) >= 0
                ? `received ${e.gold} gold from the harbourmaster`
                : `handed ${-(e.gold ?? 0)} gold over to the harbourmaster`
        case 'admin_cleared':
            return `had their ${e.item ? ITEM_INFO[e.item].name : 'Port Sarim effects'} cleared by the harbourmaster`
    }
}

function boughtText(e: LedgerEntry, names: LedgerNames): string {
    const enemy = names.team(e.team === 0 ? 1 : 0)
    switch (e.item) {
        case 'sonar':
            return `sounded around ${e.coord}: ${e.count} ship ${e.count === 1 ? 'cell' : 'cells'} below`
        case 'shield':
            return `froze ${e.cells?.length ?? 0} cells of their waters until ${clock(e.until)}`
        case 'decoy':
            return 'set a decoy buoy adrift somewhere in their waters'
        case 'frozen_powder':
            return `slipped frozen powder into ${possessive(enemy)} magazine`
        case 'snow_blind':
            return `blew snow in ${possessive(enemy)} gunners’ eyes`
        case 'plunder':
            return `lay in wait for ${possessive(enemy)} next bullet`
        case 'double_down':
            return 'doubled down on their next task'
        case 'lifeboat':
            return 'stocked a lifeboat for the next ship that goes down'
        case 'whiteout':
            return `buried ${possessive(enemy)} ${e.category ?? '?'} tasks in a whiteout until ${clock(e.until)}`
        case 'sabotage':
            return `sabotaged ${e.count ?? 0} of ${possessive(enemy)} tasks: they need twice as much now`
        case 'barrage':
            return `opened a barrage around ${e.coord}`
        default:
            return 'bought something'
    }
}

/** The item behind a ledger line that is a power-up being used or taking effect. */
const POWER_UP_KIND: Partial<Record<LedgerEntry['kind'], ShopItemKey>> = {
    misfire: 'frozen_powder',
    snow_blind: 'snow_blind',
    decoy_revealed: 'decoy',
    double_down: 'double_down',
    plundered: 'plunder',
    lifeboat: 'lifeboat',
}

export interface PowerUpLine {
    entry: LedgerEntry
    item: ShopItemKey
}

/**
 * The Battles tab's power-ups: every purchase (or admin gift) and every effect one had later, newest first. Gold
 * lines (salvage, payouts, admin gold) and admin clears are left out.
 */
export function powerUpLines(ledger: LedgerEntry[]): PowerUpLine[] {
    const out: PowerUpLine[] = []
    for (const entry of ledger) {
        const item = entry.kind === 'bought' ? entry.item : POWER_UP_KIND[entry.kind]
        if (item) out.push({ entry, item })
    }
    return out.reverse()
}

/** Gold each shot salvaged, keyed `attacker:coord` (a team never fires at a cell twice). */
export function salvageByShot(ledger: LedgerEntry[]): Map<string, number> {
    const out = new Map<string, number>()
    for (const e of ledger) {
        if (e.kind !== 'salvage' || !e.coord || !e.gold) continue
        const key = `${e.team}:${e.coord}`
        out.set(key, (out.get(key) ?? 0) + e.gold)
    }
    return out
}

/** Gold in (positive) or out (negative) for the team on this line, or 0. */
export function goldDelta(e: LedgerEntry): number {
    switch (e.kind) {
        case 'salvage':
        case 'sink_payout':
        case 'admin_gold':
            return e.gold ?? 0
        case 'bought':
            return -(e.gold ?? 0)
        default:
            return 0
    }
}

const CLOCK = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function clock(at: string | null): string {
    return at ? CLOCK.format(new Date(at)) : '?'
}

