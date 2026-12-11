// The tour's script: Earl Grey, in his Santa hat, walks a new player through Battleships: Iced Tea
// on the tour's own game (tour/world.ts) while the page builds itself up beside him. Edit the
// wording here; useTour plays it. docs/earl-grey-script.md is the same script for recording his
// voice, and a test keeps the two in step.
//
// A chapter is lines shown one at a time in his chatbox. A line can start actions when it
// appears, each `at` some ms in. Every action but a spotlight, a gesture and a `say` leaves the
// scene changed for the lines after it, so the tour can start at any line and look as though it
// had played up to there (see scene.ts).
import type { ShopItemKey } from '@/api/types'
import { FIRING } from './world'

/** Earl's gestures: OSRS emotes, built into public/guide by scripts/build-guide.mjs. */
export type Gesture = 'wave' | 'beckon' | 'think' | 'nod' | 'clap' | 'bow' | 'cheer' | 'laugh' | 'sip'

/** Parts of the stage, hidden until he brings them in. */
export type Part = 'board' | 'fleets' | 'tasks' | 'shop' | 'feed' | 'gossip' | 'rules' | 'organisers' | 'dink-setup'

/** Pictures on the empty stage before the board comes in (TourProps.vue). */
export type Prop = 'title' | 'versus' | 'loop' | 'drop'

/**
 * Where Earl stands: beside his chatbox (`home`), or out on the stage, larger, while it is still
 * empty (`centre`, `left`, `right`). He walks between them.
 */
export type Mark = 'home' | 'centre' | 'left' | 'right'

/** What the tour can outline, dimming the rest (marked with `data-tour-spot`). */
export type Spot = 'dink' | 'login' | 'board' | 'fleets' | 'tasks' | 'task-card' | 'fire-card' | 'shop' | 'feed' | 'gossip' | 'rules' | 'rules-link' | 'hit-cell'

export type Action =
    /** Brings parts of the stage in. */
    | { kind: 'show'; parts: Part[] }
    /** Takes parts of the stage away again. */
    | { kind: 'hide'; parts: Part[] }
    /** A picture on the empty stage, or none. */
    | { kind: 'prop'; prop: Prop | null }
    /** Earl walks somewhere. */
    | { kind: 'walk'; to: Mark }
    /** Whose waters the board shows: Blue's own (with its fleet) or Red's. */
    | { kind: 'waters'; team: 'own' | 'enemy' }
    /** Opens an example task's card (by its place in world.TASKS), or closes it. */
    | { kind: 'task'; index: number | null }
    /** Picks out one of Port Sarim's items, or none. */
    /** Port Sarim's item he's on, scrolled into view and lit; 'secret' is the note on the wares still hidden. */
    | { kind: 'item'; key: ShopItemKey | 'secret' | null }
    /**
     * Opens the fire card on a cell of Red's waters, presses Fire `press` ms later (1100 unless
     * given), and the cannon plays after the countdown.
     */
    /**
     * A cannon shot: the card opens on `coord` and Fire is pressed `press` ms later; the shot flies
     * after `countdown` ms. A shot that `carries` goes on into the next line (it lands as he says it).
     */
    | { kind: 'fire'; coord: string; press?: number; countdown?: number; carries?: boolean }
    /** Outlines a part of the page until the line ends. */
    | { kind: 'spotlight'; target: Spot }
    | { kind: 'gesture'; gesture: Gesture }
    /** Flavour over his head; nothing the player must read. */
    | { kind: 'say'; text: string }

export type Cue = { at: number; action: Action }

export type Line = {
    text: string
    gesture?: Gesture
    cues?: Cue[]
}

export type Chapter = {
    id: string
    /** Its name in the tour's contents, which can jump to it. */
    title: string
    lines: Line[]
}

const at = (ms: number, action: Action): Cue => ({ at: ms, action })

export const TOUR: Chapter[] = [
    {
        id: 'welcome',
        title: 'Welcome',
        lines: [
            {
                text: 'Ahoy there, and a merry winter to you! I am Earl Grey, and I bid you welcome to Battleships: Iced Tea.',
                gesture: 'wave',
                // He walks in to centre stage (scene.ts starts him there), under the event's name.
                cues: [at(0, { kind: 'prop', prop: 'title' }), at(3000, { kind: 'say', text: '*sips iced tea*' })],
            },
            {
                text: 'Pour yourself something warm, for I shall teach you all you need to send the enemy fleet to the bottom of the frozen sea.',
                // He raises his cup of tea as he says it, and slurps.
                gesture: 'sip',
                cues: [at(1100, { kind: 'say', text: '*slurp*' })],
            },
        ],
    },
    {
        id: 'game',
        title: 'The game',
        lines: [
            {
                text: 'Two teams, two hidden fleets, and one frozen sea. Here is the whole game in a teacup.',
                gesture: 'think',
                cues: [at(0, { kind: 'prop', prop: 'versus' }), at(0, { kind: 'walk', to: 'left' })],
            },
            {
                text: 'Complete tasks in Old School RuneScape to earn bullets. Fire those bullets into the enemy’s waters. Sink every last one of their ships, and the winter is yours!',
                gesture: 'cheer',
                // The loop lights up a step at a time as he says each (TourProps.vue times them).
                cues: [at(0, { kind: 'prop', prop: 'loop' }), at(0, { kind: 'walk', to: 'right' })],
            },
        ],
    },
    {
        id: 'dink',
        title: 'Dink',
        lines: [
            {
                text: 'But first, the game must see your drops. For that, we use the Dink plugin in RuneLite.',
                gesture: 'beckon',
                cues: [at(0, { kind: 'prop', prop: 'drop' }), at(0, { kind: 'walk', to: 'left' })],
            },
            {
                text: 'Press Dink setup at the top of the page and follow the steps. It takes but a minute, and without it, your hard work goes unseen.',
                // The button lights up, then the popup it opens shows its steps (DinkSetupModal.vue).
                cues: [
                    at(0, { kind: 'walk', to: 'right' }),
                    at(300, { kind: 'spotlight', target: 'dink' }),
                    at(1300, { kind: 'show', parts: ['dink-setup'] }),
                ],
            },
            {
                text: 'Make sure your account, and any alts, are on your team’s roster: a drop on an alt counts for you. And mind this: nothing counts before the battle begins.',
                gesture: 'nod',
                // Shut once he has said "counts for you" (from his recording).
                cues: [at(5700, { kind: 'hide', parts: ['dink-setup'] })],
            },
        ],
    },
    {
        id: 'board',
        title: 'The board',
        lines: [
            {
                text: 'Now, behold the battlefield!',
                gesture: 'beckon',
                cues: [at(0, { kind: 'prop', prop: null }), at(0, { kind: 'walk', to: 'home' }), at(200, { kind: 'show', parts: ['board'] })],
            },
            {
                text: 'Each team hides its fleet in its own waters, and fires into the enemy’s. Both boards are the very same shape.',
            },
            {
                text: 'These are your waters, and your fleet: from little one-cell dingies to a mighty five-cell carrier.',
                cues: [at(200, { kind: 'show', parts: ['fleets'] }), at(1200, { kind: 'spotlight', target: 'board' })],
            },
            {
                text: 'Ships lie straight, across or down. They may touch one another, but they never overlap.',
                gesture: 'nod',
            },
            {
                text: 'You can see every shot the enemy has fired at you. That cross on your battleship? A hit. Ouch.',
                gesture: 'laugh',
                // The cross itself, outlined as he says "that cross" (from his recording).
                cues: [at(1500, { kind: 'say', text: 'Brr!' }), at(2900, { kind: 'spotlight', target: 'hit-cell' })],
            },
            {
                text: 'Before the battle, only the captains hold the team code. They log in with it and place the fleet, and nobody else can see where it lies.',
                cues: [at(300, { kind: 'spotlight', target: 'login' })],
            },
            {
                text: 'When the battle begins, the captains share the code with their team. Log in at the top of the page, and anyone with the code can fire.',
                cues: [at(300, { kind: 'spotlight', target: 'login' })],
            },
        ],
    },
    {
        id: 'tasks',
        title: 'Tasks and bullets',
        lines: [
            {
                text: 'Now, how does one come by bullets? Why, with tasks!',
                gesture: 'laugh',
                cues: [at(200, { kind: 'show', parts: ['tasks'] })],
            },
            {
                text: 'Both teams get the very same list, and every task you complete earns your team one bullet. Let me show you the kinds you will meet.',
                cues: [at(300, { kind: 'spotlight', target: 'tasks' })],
            },
            {
                text: 'Some are simple: one drop, and the task is done. Get a Dragon warhammer, and there is your bullet.',
                cues: [at(200, { kind: 'task', index: 0 })],
            },
            {
                text: 'Some ask for several. The ring fills as you go, and the card shows who got what, so you know whom to thank.',
                cues: [at(200, { kind: 'task', index: 1 }), at(1000, { kind: 'spotlight', target: 'task-card' })],
            },
            {
                text: 'Some give you a choice. Where the card says “or”, any one way will finish it: the visage, or three hundred wyverns slain.',
                gesture: 'think',
                cues: [at(200, { kind: 'task', index: 2 })],
            },
            {
                text: 'Others want every part. The cape and the quiver both, and only then is the task complete.',
                cues: [at(200, { kind: 'task', index: 3 })],
            },
            {
                text: 'Kill counts and agility laps count too, one by one, all the way to the target.',
                cues: [at(200, { kind: 'task', index: 4 })],
            },
            {
                text: 'And the cunning ones are clue tasks. A riddle tells you where to open your casket. Solve it, open it in the right spot, and the task is yours.',
                gesture: 'think',
                cues: [at(200, { kind: 'task', index: 5 })],
            },
            {
                text: 'Loot, kill counts, laps, slayer tasks, caskets, combat achievements and pets all come in through Dink. Each task counts once, and a drop goes to the task it fits most closely.',
                cues: [at(200, { kind: 'task', index: null })],
            },
            {
                text: 'Bullets never expire: spend them at once, or save them for the perfect moment. And should Dink ever miss a drop, send an organiser a screenshot, and they will put it right.',
                gesture: 'nod',
                // The organisers come on as he gets to them, up beside him: they wave, he bows, and they all
                // crab dance (TourOrganisers.vue, TourOverlay.vue), on into the next line.
                cues: [at(4800, { kind: 'show', parts: ['organisers'] })],
            },
            {
                text: 'One more thing: both teams’ tasks and bullets are public. The enemy can see what you are holding, and you can see theirs.',
                cues: [at(3000, { kind: 'hide', parts: ['organisers'] })],
            },
        ],
    },
    {
        id: 'firing',
        title: 'Firing',
        lines: [
            {
                text: 'And now, the fun part. Let us fire!',
                gesture: 'cheer',
                cues: [at(200, { kind: 'waters', team: 'enemy' })],
            },
            {
                text: 'Pick the enemy in the Fleets panel, and click a cell you have not fired at. A card opens beside it. Press Fire, and one bullet is spent.',
                // The card opens on "a card opens" and Fire goes on "Press Fire". The gunner then sets
                // up the cannon through the next line, so it goes off on "roars" (times from his
                // recording, with autoplay's pause between lines). That line waits for the shot to land.
                cues: [
                    at(400, { kind: 'spotlight', target: 'fleets' }),
                    at(4000, { kind: 'fire', coord: FIRING.miss, press: 1600, countdown: 3600, carries: true }),
                ],
            },
            {
                text: 'Every shot sounds the alarm for both teams: a countdown, and then the cannon roars.',
            },
            {
                text: 'Splash! A miss. The ice sinks into the sea. No matter, there are plenty more cells to try.',
                gesture: 'laugh',
            },
            {
                text: 'Let us try another.',
                cues: [at(100, { kind: 'fire', coord: FIRING.hit, press: 700 })],
            },
            {
                text: 'A hit! The ice cracks and glows red. But mark this: a hit never tells you which ship you struck.',
                gesture: 'clap',
            },
            {
                text: 'So we fire beside it...',
                cues: [at(100, { kind: 'fire', coord: FIRING.sink, press: 700 })],
            },
            {
                text: 'And down she goes! Sink every cell of a ship, and only then is her shape revealed for all to see.',
                gesture: 'cheer',
            },
            {
                text: 'In the Fleets panel, a ship is only ever afloat or sunk. Nobody learns how damaged a ship is until she goes under.',
                cues: [at(300, { kind: 'spotlight', target: 'fleets' })],
            },
        ],
    },
    {
        id: 'port-sarim',
        title: 'Port Sarim',
        lines: [
            {
                text: 'Now, a word about gold. Every team starts with a little, and more washes up as you play.',
                gesture: 'beckon',
                cues: [at(200, { kind: 'show', parts: ['shop'] }), at(2500, { kind: 'say', text: '*rattles coin purse*' })],
            },
            {
                text: 'Any shot may salvage some gold from the sea. And when you lose a ship, your team is paid for the wreck, so even a sinking brings some comfort.',
            },
            {
                text: 'Spend your gold at Port Sarim, on power-ups. Let me show you a few of its wares.',
                cues: [at(300, { kind: 'spotlight', target: 'shop' })],
            },
            {
                // Just their names, each lit up as he says it (times from his recording): the rules page has the details.
                text: 'Sonar sounds out the enemy waters, and an Ice Shield guards your own. A Decoy Buoy fools the enemy, Frozen Powder and Snow Blind spoil their aim, and a Lifeboat saves a sinking crew.',
                cues: [
                    at(0, { kind: 'item', key: 'sonar' }),
                    at(2600, { kind: 'item', key: 'shield' }),
                    at(4600, { kind: 'item', key: 'decoy' }),
                    at(6800, { kind: 'item', key: 'frozen_powder' }),
                    at(7700, { kind: 'item', key: 'snow_blind' }),
                    at(9900, { kind: 'item', key: 'lifeboat' }),
                ],
            },
            {
                text: 'Each item can be bought only once per game, and nothing restocks. Every purchase is announced to both teams, except where a decoy hides.',
                gesture: 'nod',
                cues: [at(100, { kind: 'item', key: null })],
            },
            {
                text: 'There are more wares on those shelves, but those, my friend, you shall discover when the battle begins.',
                gesture: 'laugh',
                // Down to the note on the hidden wares as he mentions them.
                cues: [at(300, { kind: 'item', key: 'secret' }), at(2000, { kind: 'say', text: '*taps nose*' })],
            },
        ],
    },
    {
        id: 'winning',
        title: 'Winning',
        lines: [
            {
                text: 'Keep an eye on the live feed and the harbour gossip. Every shot, every task and every purchase is told there as it happens.',
                // The feed takes Port Sarim's place; the gossip opens in its corner, as on the board page.
                cues: [
                    at(0, { kind: 'item', key: null }),
                    at(0, { kind: 'hide', parts: ['shop'] }),
                    at(100, { kind: 'show', parts: ['feed'] }),
                    at(600, { kind: 'spotlight', target: 'feed' }),
                    // Its button comes in, is pressed and opens it as he says "harbour gossip".
                    at(1300, { kind: 'show', parts: ['gossip'] }),
                    at(2500, { kind: 'spotlight', target: 'gossip' }),
                ],
            },
            {
                text: 'The first team to sink the whole enemy fleet wins the winter!',
                gesture: 'cheer',
                cues: [at(0, { kind: 'hide', parts: ['gossip'] }), at(1800, { kind: 'say', text: 'Huzzah!' })],
            },
            {
                text: 'If no fleet is sunk by the end of the event, the team that sank more ships wins. If that is a tie, then more cells hit, and then whoever got there first.',
                gesture: 'think',
            },
        ],
    },
    {
        id: 'farewell',
        title: 'Farewell',
        lines: [
            {
                text: 'That is all from me. The rules page has every detail, should you need it. Now go forth, complete your tasks, and may your cannons fly true!',
                gesture: 'bow',
                // The rules page itself, in place of the game, with its link in the nav outlined.
                cues: [
                    at(800, { kind: 'hide', parts: ['board', 'fleets', 'tasks', 'shop', 'feed', 'gossip'] }),
                    at(1000, { kind: 'show', parts: ['rules'] }),
                    at(1200, { kind: 'spotlight', target: 'rules-link' }),
                    at(3400, { kind: 'spotlight', target: 'rules' }),
                    at(5200, { kind: 'say', text: 'Merry winter!' }),
                ],
            },
        ],
    },
]
