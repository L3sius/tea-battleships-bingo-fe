// The tour's own game: two made-up teams, their fleets, a few shots, some example tasks and part
// of Port Sarim's stock. It never changes and never touches the real game, so the tour looks the
// same before the start (when the real tasks are still secret) and after it.
//
// The tasks are examples of each kind, not taken from the pool. The shop shows only the items the
// tour talks about, with the event's real prices (the overlay prefers the server's, once loaded).
import type { BoardShape, OwnShip, Rotation, ShopItem, ShopItemKey, TaskPart, TaskView } from '@/api/types'
import type { FleetShip, Shot, Team } from '@/utils/gameModel'
import { shipCells } from '@/utils/board'
import { wikiImageUrl } from '@/utils/itemImage'

export const BOARD: BoardShape = { width: 10, height: 10, rows: Array.from({ length: 10 }, () => '#'.repeat(10)) }

/** You play Blue; Red is the enemy. Negative, so no real team's data is ever mixed in. */
export const YOU = -1
export const ENEMY = -2

export const TEAMS: Team[] = [
    { id: YOU, name: 'Team Blue', members: ['Jaytee', 'Koko', 'LuckyImp'] },
    { id: ENEMY, name: 'Team Red', members: ['Chrisog', 'Parala', 'Aurorin'] },
]

/** The event's fleet, as config/game.json in the backend has it. */
const FLEET: { key: string; name: string; length: number; image: string; shape: string[] }[] = [
    { key: 'dingy_1', name: 'Dingy', length: 1, image: 'dingy-1.png', shape: ['#'] },
    { key: 'dingy_2', name: 'Dingy', length: 1, image: 'dingy-2.png', shape: ['#'] },
    { key: 'speedboat_1', name: 'Speedboat', length: 2, image: 'speedboat-1.png', shape: ['##'] },
    { key: 'speedboat_2', name: 'Speedboat', length: 2, image: 'speedboat-2.png', shape: ['##'] },
    { key: 'submarine_1', name: 'Submarine', length: 3, image: 'submarine-1.png', shape: ['###'] },
    { key: 'destroyer_1', name: 'Destroyer', length: 3, image: 'destroyer-1.png', shape: ['###'] },
    { key: 'battleship_1', name: 'Battleship', length: 4, image: 'battleship-1.png', shape: ['####'] },
    { key: 'carrier_1', name: 'Carrier', length: 5, image: 'carrier-1.png', shape: ['#####'] },
    { key: 'icebreaker_1', name: 'Icebreaker', length: 5, image: 'icebreaker-1.png', shape: ['.#.', '###', '.#.'] },
    { key: 'barge_1', name: 'Barge', length: 4, image: 'barge-1.png', shape: ['##', '##'] },
    { key: 'catamaran_1', name: 'Catamaran', length: 5, image: 'catamaran-1.png', shape: ['#.#', '###'] },
    { key: 'tugboat_1', name: 'Tugboat', length: 5, image: 'tugboat-1.png', shape: ['#..', '#..', '###'] },
]

/** Where Blue hid its fleet: the corner of each footprint and how it is turned. */
const OUR_PLACES: Record<string, [string, Rotation]> = {
    carrier_1: ['B2', 0],
    battleship_1: ['H4', 90],
    destroyer_1: ['B5', 90],
    submarine_1: ['D4', 0],
    speedboat_1: ['E6', 0],
    speedboat_2: ['G7', 90],
    dingy_1: ['J1', 0],
    dingy_2: ['C8', 0],
    icebreaker_1: ['H8', 0],
    barge_1: ['D7', 0],
    catamaran_1: ['G1', 0],
    tugboat_1: ['A8', 0],
}

/** Red's speedboat the tour sinks, and where it lies. */
export const TARGET_SHIP = 'speedboat_2'
export const TARGET_CELLS = ['D3', 'E3']

/** The shots the tour fires into Red's waters, in order: a miss, a hit, then the sinking. */
export const FIRING = {
    miss: 'G6',
    hit: TARGET_CELLS[0]!,
    sink: TARGET_CELLS[1]!,
}

const at = (minutesAgo: number) => new Date(Date.UTC(2026, 11, 20, 18, 0) - minutesAgo * 60_000).toISOString()

/** The battle so far, before the tour fires: a few shots each way. */
export const OPENING_SHOTS: Shot[] = [
    shot(ENEMY, YOU, 'F5', 'miss', 80),
    shot(ENEMY, YOU, 'H5', 'hit', 64),
    shot(YOU, ENEMY, 'B8', 'miss', 50),
    shot(ENEMY, YOU, 'C1', 'miss', 33),
    shot(YOU, ENEMY, 'I2', 'miss', 20),
]

export function shot(
    attacker: number,
    target: number,
    coord: string,
    result: Shot['result'],
    minutesAgo = 0,
    sunkShipKey: string | null = null,
): Shot {
    return {
        attackerTeamId: attacker,
        targetTeamId: target,
        coord,
        result,
        sunkShipKey,
        firedAt: at(minutesAgo),
        animationSeed: coord.charCodeAt(0) * 31 + minutesAgo,
    }
}

/** Blue's fleet as Blue sees it: every ship placed, the battleship hit once. */
export const OUR_SHIPS: OwnShip[] = FLEET.map((s) => {
    const [at, rotation] = OUR_PLACES[s.key]!
    const cells = shipCells(at, rotation, s.shape)
    const hits = OPENING_SHOTS.filter((x) => x.targetTeamId === YOU && x.result === 'hit' && cells.includes(x.coord))
    return { ...s, at, rotation, cells, hits: hits.map((x) => x.coord), sunk: false }
})

/** A team's public fleet: afloat or sunk, and a sunk ship's cells. */
export function publicFleet(sunk: string[]): FleetShip[] {
    return FLEET.map((s) => ({
        key: s.key,
        displayName: s.name,
        length: s.length,
        image: s.image,
        shape: s.shape,
        sunk: sunk.includes(s.key),
        ...(sunk.includes(s.key) && s.key === TARGET_SHIP ? { cells: TARGET_CELLS, rotation: 0 as const } : {}),
    }))
}

// ── Example tasks: one of each kind ──

function part(name: string, kind: TaskPart['kind'], more: Partial<TaskPart> = {}): TaskPart {
    return { name, kind, sources: null, count: 0, need: null, icon: null, items: null, ...more }
}

function task(t: Partial<TaskView> & Pick<TaskView, 'id' | 'name' | 'description' | 'parts'>): TaskView {
    return {
        riddles: [],
        icon: null,
        category: null,
        tags: [],
        target: 1,
        done: 0,
        counts: {},
        crew: [],
        completed: false,
        completedBy: null,
        completedAt: null,
        sabotaged: false,
        ...t,
    }
}

export const TASKS: TaskView[] = [
    // One drop and it's done.
    task({
        id: 'tour-warhammer',
        name: 'Hammer time',
        description: 'Get a Dragon warhammer',
        icon: wikiImageUrl('Dragon warhammer'),
        category: 'Slayer',
        parts: [part('Dragon warhammer', 'item')],
    }),
    // Several of something, shared out across the team.
    task({
        id: 'tour-tench',
        name: 'Something fishy',
        description: 'Catch 3 Golden tench',
        icon: wikiImageUrl('Golden tench'),
        category: 'Skilling',
        target: 3,
        done: 2,
        parts: [part('Golden tench', 'item', { count: 2 })],
        crew: [
            { name: 'LuckyImp', total: 1, counts: { 'Golden tench': 1 }, share: 0.5 },
            { name: 'Koko', total: 1, counts: { 'Golden tench': 1 }, share: 0.5 },
        ],
    }),
    // Either of two ways finishes it.
    task({
        id: 'tour-visage',
        name: 'Bone dry',
        description: 'Get a Wyvern visage or kill 300 Skeletal wyverns',
        icon: wikiImageUrl('Wyvern visage'),
        category: 'Slayer',
        parts: [
            part('Wyvern visage', 'option', { need: 1, icon: wikiImageUrl('Wyvern visage'), items: ['Wyvern visage'] }),
            part('Skeletal wyvern kills', 'option', { need: 300, count: 87 }),
        ],
        crew: [{ name: 'Jaytee', total: 87, counts: { 'Skeletal wyvern kills': 87 }, share: 1 }],
    }),
    // Every part, and only then.
    task({
        id: 'tour-fire',
        name: 'Trial by fire',
        description: "Get an Infernal cape and Dizana's quiver",
        icon: wikiImageUrl('Infernal cape'),
        category: 'Bosses',
        target: 2,
        done: 1,
        parts: [
            part('Infernal cape', 'part', { need: 1, count: 1, icon: wikiImageUrl('Infernal cape'), items: ['Infernal cape'] }),
            part("Dizana's quiver", 'part', {
                need: 1,
                icon: wikiImageUrl("Dizana's quiver (uncharged)"),
                items: ["Dizana's quiver (uncharged)"],
            }),
        ],
        crew: [{ name: 'Koko', total: 1, counts: { 'Infernal cape': 1 }, share: 1 }],
    }),
    // Counted one by one: kills, laps.
    task({
        id: 'tour-laps',
        name: 'Gnome runner',
        description: 'Run 300 laps of the Gnome Stronghold course',
        icon: wikiImageUrl('Graceful hood'),
        category: 'Skilling',
        target: 300,
        done: 124,
        parts: [part('Gnome Stronghold Agility', 'boss', { count: 124 })],
        crew: [
            { name: 'LuckyImp', total: 80, counts: { 'Gnome Stronghold Agility': 80 }, share: 0.65 },
            { name: 'Jaytee', total: 44, counts: { 'Gnome Stronghold Agility': 44 }, share: 0.35 },
        ],
    }),
    // A riddle says where to open the casket.
    task({
        id: 'tour-clue',
        name: 'Message in a bottle',
        description: 'Open a hard casket there',
        riddles: ['Where gulls steal chips and sailors snore, dig by the rope beside the door.'],
        icon: wikiImageUrl('Reward casket (hard)'),
        category: 'Clues',
        parts: [
            part('Hard casket in the right place', 'part', {
                need: 1,
                icon: wikiImageUrl('Reward casket (hard)'),
            }),
        ],
    }),
]

// ── Port Sarim: only what the tour shows ──

/** Prices, sizes, hours and odds as config/shop.json in the backend has them. */
const ITEM = (key: ShopItemKey, target: ShopItem['target'], price: number, more: Partial<ShopItem> = {}): ShopItem => ({
    key,
    target,
    bullet: false,
    price,
    stock: 1,
    size: null,
    hours: null,
    shots: null,
    chance: null,
    ...more,
})

export const SHOP: ShopItem[] = [
    ITEM('sonar', 'enemy', 15, { size: 3 }),
    ITEM('shield', 'own', 20, { size: 2, hours: 12 }),
    ITEM('decoy', 'own', 25, { hours: 12 }),
    ITEM('frozen_powder', 'none', 25, { shots: 2, chance: 0.5 }),
    ITEM('snow_blind', 'none', 20),
    ITEM('lifeboat', 'none', 50, { size: 4 }),
]

/**
 * The live feed as he shows it: a few lines of the tour's game, newest first, in the feed's own
 * kinds (a task done, a shot, Dink drops).
 */
export type FeedLine =
    | { kind: 'task'; who: string; team: number; task: string; time: string }
    | { kind: 'shot'; team: number; coord: string; result: 'miss' | 'hit' | 'sunk'; label: string; time: string }
    | { kind: 'drop'; who: string; team: number; icon: string; tone: string; what: string; where: string; time: string }

export const FEED: FeedLine[] = [
    { kind: 'task', who: 'Koko', team: YOU, task: 'Trial by fire', time: '21:42' },
    { kind: 'shot', team: YOU, coord: 'E3', result: 'sunk', label: 'SUNK · Speedboat', time: '21:37' },
    { kind: 'drop', who: 'LuckyImp', team: YOU, icon: '◆', tone: 'loot', what: 'Golden tench', where: 'Aerial fishing', time: '21:31' },
    { kind: 'drop', who: 'Aurorin', team: ENEMY, icon: '⚔', tone: 'slayer', what: 'Wyvern task', where: 'finished', time: '21:26' },
    { kind: 'shot', team: ENEMY, coord: 'C1', result: 'miss', label: 'MISS', time: '21:18' },
    { kind: 'drop', who: 'Jaytee', team: YOU, icon: '◇', tone: 'clue', what: 'Hard casket', where: 'opened', time: '21:09' },
    { kind: 'task', who: 'Parala', team: ENEMY, task: 'Hammer time', time: '20:55' },
]

/**
 * Harbour gossip as he shows it: Port Sarim's ledger, as chat bubbles from each team, with each
 * line's gold as the real log shows it (spent or found).
 */
export const GOSSIP: { team: number; item: ShopItemKey | 'gold'; text: string; gold: number; time: string }[] = [
    { team: ENEMY, item: 'shield', text: 'froze a patch of their waters with an Ice Shield', gold: -20, time: '20:12' },
    { team: YOU, item: 'gold', text: 'salvaged gold from a shot at E3', gold: 7, time: '21:37' },
    { team: YOU, item: 'sonar', text: 'sounded B7 with Sonar: 2 ship cells', gold: -15, time: '21:40' },
]
