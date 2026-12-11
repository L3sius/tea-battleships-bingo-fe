<template>
    <div class="rules-view">
        <header class="rules-hero">
            <h1 class="rules-title">Event Rules</h1>
            <p class="rules-lede">Battleships, bingo style: finish in-game tasks to earn bullets, then use them to sink the enemy fleet.</p>
        </header>

        <!-- The whole game in four steps, for anyone who reads nothing else. -->
        <ol class="rules-steps">
            <li v-for="(step, i) in steps" :key="step.title" class="rules-step" :class="{ goal: i === steps.length - 1 }">
                <span class="rules-step-num">
                    <svg v-if="i === steps.length - 1" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS.trophy" /></svg>
                    <template v-else>{{ i + 1 }}</template>
                </span>
                <b>{{ step.title }}</b>
                <span>{{ step.text }}</span>
            </li>
        </ol>

        <!-- Numbers read from the live rules, so they can't drift from the real game. -->
        <dl v-if="facts.length" class="rules-facts">
            <div v-for="f in facts" :key="f.label" class="rules-fact">
                <dt>{{ f.label }}</dt>
                <dd>{{ f.value }}</dd>
            </div>
        </dl>

        <!-- Two independent columns, so a short card never leaves a hole beside a tall one. -->
        <div class="rules-columns">
            <div v-for="(col, c) in columns" :key="c" class="rules-column">
                <section v-for="s in col" :id="s.id" :key="s.id" class="rules-card">
                    <div class="rules-card-head">
                        <span class="rules-card-icon" aria-hidden="true">
                            <img v-if="s.image" :src="s.image" alt="" />
                            <svg v-else viewBox="0 0 24 24"><path :d="ICONS[s.icon!]" /></svg>
                        </span>
                        <h2 class="rules-card-title">{{ s.title }}</h2>
                    </div>
                    <p class="rules-card-lead">{{ s.lead }}</p>
                    <!-- One point reads as a sentence; several as a list. -->
                    <p v-if="s.points.length === 1" class="rules-card-note"><RichText :text="s.points[0]!" /></p>
                    <ul v-else-if="s.points.length" class="rules-points">
                        <li v-for="p in s.points" :key="p"><RichText :text="p" /></li>
                    </ul>

                    <p v-if="s.callout" class="rules-callout"><RichText :text="s.callout" /></p>

                    <!-- The fleet as blocks, a cell per square. -->
                    <ul v-if="s.id === 'fleets' && fleet.classes.length" class="rules-ships">
                        <li v-for="cls in fleet.classes" :key="cls.name + cls.length" class="rules-ship">
                            <span class="rules-ship-cells" aria-hidden="true"><i v-for="n in cls.length" :key="n" /></span>
                            <span class="rules-ship-name">{{ cls.name }}<small>{{ cls.length }} {{ cls.length === 1 ? 'cell' : 'cells' }}</small></span>
                            <span class="rules-ship-count" :aria-label="`${cls.count} of them`">×{{ cls.count }}</span>
                        </li>
                    </ul>

                    <!-- How shots look on the board. -->
                    <div v-if="s.id === 'firing'" class="rules-markers">
                        <span class="rules-marker"><i class="hit" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg></i>Hit</span>
                        <span class="rules-marker"><i class="miss" aria-hidden="true" />Miss</span>
                        <span class="rules-marker"><i class="sunk" aria-hidden="true" />Sunk: the ship is shown</span>
                    </div>

                    <details v-if="s.fine?.length" class="rules-fine">
                        <summary>{{ s.fineLabel ?? 'Fine print' }}</summary>
                        <ul>
                            <li v-for="f in s.fine" :key="f"><RichText :text="f" /></li>
                        </ul>
                    </details>
                </section>
            </div>
        </div>

        <!-- How Port Sarim's power-ups play together: important enough to show in full. -->
        <section v-if="powerUpRules.length" id="power-ups" class="rules-card rules-powerups">
            <div class="rules-card-head">
                <span class="rules-card-icon" aria-hidden="true"><img :src="goldImage" alt="" /></span>
                <h2 class="rules-card-title">Power-up rules</h2>
            </div>
            <p class="rules-card-lead">How Port Sarim’s items play together.</p>
            <ul class="rules-powerup-list">
                <li v-for="r in powerUpRules" :key="r.text" class="rules-powerup">
                    <span class="rules-powerup-icon"><ItemIcon :src="r.icon" alt="" /></span>
                    <span><RichText :text="r.text" /></span>
                </li>
            </ul>
        </section>

        <section id="winning" class="rules-card rules-winning">
            <div class="rules-card-head">
                <span class="rules-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path :d="ICONS.trophy" /></svg></span>
                <h2 class="rules-card-title">Winning</h2>
            </div>
            <p class="rules-card-lead">First to sink the whole enemy fleet wins</p>
            <p class="rules-card-note"><RichText :text="tiebreak" /></p>
        </section>
    </div>
</template>

<script setup lang="ts">
import '@/assets/rulesView.css'
import { computed, defineComponent, h } from 'vue'
import { ATTACK_WARNING_MS, useGameData } from '@/composables/useGameData'
import type { ShopItemKey } from '@/api/types'
import ItemIcon from '@/components/ItemIcon.vue'
import { playableCells } from '@/utils/board'
import { GOLD_ICON, ITEM_INFO } from '@/utils/portSarim'
import { localItemImagePath } from '@/utils/itemImage'

const { rules, state } = useGameData()

/** Text with **bold** runs, rendered as <strong> without any HTML from the string. */
const RichText = defineComponent({
    props: { text: { type: String, required: true } },
    setup: (props) => () => props.text.split('**').map((part, i) => (i % 2 ? h('strong', part) : part)),
})

// Line icons (24×24, stroked) for the section cards.
const ICONS = {
    plug: 'M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5',
    key: 'M15 7a4 4 0 1 1-3.9 4.9L3 20v-3h3v-3h3l1.6-1.6A4 4 0 0 1 15 7zm1 2.5h.01',
    list: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
    grid: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16',
    target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0-3.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1z',
    ship: 'M3 15h18l-2.5 5h-13zM12 3v12M12 4l6 8h-6M12 7l-4 5h4',
    eye: 'M3 3l18 18M10.6 6.1A9.9 9.9 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.6 7.6C4.4 9.2 3 12 3 12s4 6 9 6a8.6 8.6 0 0 0 4-1M10 10a3 3 0 0 0 4 4',
    trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6v4H9z',
} as const

interface Section {
    id: string
    title: string
    icon?: keyof typeof ICONS
    image?: string
    lead: string
    points: string[]
    fine?: string[]
    /** What the fold-out holds, as its toggle reads. */
    fineLabel?: string
    /** A rule worth a callout box rather than a plain line. */
    callout?: string
}

const steps = [
    { title: 'Set up Dink', text: 'Hit Dink setup at the top right so the game sees your drops.' },
    { title: 'Do tasks', text: 'Every task your team completes earns one bullet.' },
    { title: 'Fire', text: 'Spend bullets on cells in the enemy’s waters.' },
    { title: 'Sink them all', text: 'Wipe out the enemy fleet first and the winter is yours.' },
]

const goldImage = localItemImagePath(GOLD_ICON) ?? GOLD_ICON

// The fleet, board and task count are read from the live API rather than
// written into the copy, so the rules can't drift from the real game.
const fleet = computed(() => {
    const ships = rules.value?.fleet ?? []
    const classes = new Map<string, { name: string; length: number; count: number }>()
    for (const s of ships) {
        const key = `${s.name}|${s.length}`
        const c = classes.get(key)
        if (c) c.count++
        else classes.set(key, { name: s.name, length: s.length, count: 1 })
    }
    return {
        hulls: ships.length,
        cells: ships.reduce((n, s) => n + s.length, 0),
        classes: [...classes.values()].sort((a, b) => a.length - b.length || a.name.localeCompare(b.name)),
    }
})

const END_FORMAT = new Intl.DateTimeFormat([], { dateStyle: 'full', timeStyle: 'short' })
// The end as a fact: the day as its number, in line with the others, and the weekday and time in its label.
const END_DAY = new Intl.DateTimeFormat([], { day: 'numeric', month: 'short' })
const END_TIME = new Intl.DateTimeFormat([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })

const board = computed(() => {
    const b = rules.value?.board
    if (!b) return null
    const cells = playableCells(b).length
    return { width: b.width, height: b.height, cells, square: cells === b.width * b.height }
})

const facts = computed(() => {
    const out: { label: string; value: string }[] = []
    const b = board.value
    if (b) out.push({ label: 'Board', value: b.square ? `${b.width}×${b.height}` : `${b.cells} cells` })
    if (fleet.value.hulls) out.push({ label: 'Ships each', value: String(fleet.value.hulls) })
    if (rules.value?.tasks) out.push({ label: 'Tasks', value: String(rules.value.tasks) })
    out.push({ label: 'Bullets per task', value: '1' })
    if (rules.value?.shop?.startingGold) out.push({ label: 'Starting gold', value: String(rules.value.shop.startingGold) })
    if (rules.value?.endsAt) {
        const end = new Date(rules.value.endsAt)
        out.push({ label: `Ends ${END_TIME.format(end)}`, value: END_DAY.format(end) })
    }
    return out
})

// How Port Sarim's items combine, for items this event actually sells. Each line
// leads with the item it's mostly about, shown as its icon.
const powerUpRules = computed(() => {
    const sold = new Set(rules.value?.shop?.items.map((i) => i.key) ?? [])
    const has = (...keys: ShopItemKey[]) => keys.every((k) => sold.has(k))
    const name = (k: ShopItemKey) => `**${ITEM_INFO[k].name}**`
    const out: { icon: string; text: string }[] = []
    const add = (k: ShopItemKey, text: string) => out.push({ icon: ITEM_INFO[k].icon, text })
    if (has('frozen_powder', 'snow_blind'))
        add(
            'frozen_powder',
            `${name('frozen_powder')} and ${name('snow_blind')} can both be on a team at once. The powder is checked first: a misfire **wastes the bullet**, and ${name('snow_blind')} waits for the next shot that goes off.`,
        )
    if (has('snow_blind'))
        add('snow_blind', `A ${name('snow_blind')} shot can land on **any cell not yet fired at or shielded**, including the one that was picked, or a decoy.`)
    if (has('barrage')) {
        const ignored = (['frozen_powder', 'snow_blind'] as const).filter((k) => sold.has(k)).map(name)
        add(
            'barrage',
            `A ${name('barrage')} skips cells already fired at or shielded` +
                (ignored.length ? `, and **always goes off where it’s aimed**: ${ignored.join(' and ')} don’t touch it.` : '.'),
        )
    }
    if (has('shield')) add('shield', `**Nobody can fire** at a cell under an ${name('shield')} until it melts.`)
    if (has('sonar', 'decoy')) add('sonar', `${name('sonar')} **counts a decoy as a ship** until the decoy is revealed.`)
    if (has('whiteout'))
        add('whiteout', `During a ${name('whiteout')}, a drop that fits a buried task goes to **the best task outside that category**, if any. Progress made before it stays.`)
    if (has('sabotage'))
        add(
            'sabotage',
            `${name('sabotage')} picks from the enemy’s open tasks, rare ones included, and **doubles them for the rest of the game**. Progress made before it counts towards the doubled target.`,
        )
    if (has('lifeboat'))
        add(
            'lifeboat',
            `A ${name('lifeboat')} launches on the next ship you lose and **has to be sunk before the enemy wins**. It doesn’t count in the ships-sunk tiebreak and pays no gold when it sinks.`,
        )
    if (has('plunder'))
        add(
            'plunder',
            `${name('plunder')} only takes a bullet **earned after it was bought**.` +
                (has('double_down') ? ` On a ${name('double_down')} task it takes one of the two bullets.` : ''),
        )
    return out
})

const sections = computed<Section[]>(() => {
    const b = board.value
    const f = fleet.value
    const tasks = rules.value?.tasks ?? 0
    const shop = rules.value?.shop
    const warnSeconds = Math.round(ATTACK_WARNING_MS / 1000)

    const list: Section[] = [
        {
            id: 'start',
            title: 'Getting started',
            icon: 'plug',
            lead: 'Progress is tracked automatically by the Dink RuneLite plugin.',
            points: [
                'Hit **Dink setup** at the top right and follow the steps before you play.',
                'Your account and any alts must be on your team’s roster: **drops on an alt count for you**.',
                'Not on a team? Ask an organiser to add you.',
                '**Nothing counts before the game starts.**',
            ],
        },
        {
            id: 'code',
            title: 'Team code',
            icon: 'key',
            lead: 'Each team has one secret code. Log in with it at the top right.',
            points: [
                'Logging in shows your team’s fleet, tasks and bullets.',
                'Before the game starts, **only captains have the code**: they use it to place the fleet.',
                'When the game starts, captains share it with the team. **Anyone with the code can fire.**',
            ],
        },
        {
            id: 'tasks',
            title: 'Tasks and bullets',
            icon: 'list',
            lead: `${tasks ? `${tasks} tasks` : 'A list of tasks'}, the same for both teams. Each completed task earns one bullet.`,
            points: [
                ...(state.value?.phase === 'setup' ? ['The task list and Port Sarim’s stock are **revealed when the battle starts**.'] : []),
                'See your list and progress in the Live Feed’s **Tasks** tab.',
                'Loot, kill counts, agility laps, slayer tasks, clue caskets, combat achievements and pets all come in through Dink. **Each task counts once.**',
                '**Bullets never expire**: spend them or save them.',
                'Both teams’ tasks and bullets are public, so the other side can see what you’re holding.',
                '**Dink missed a drop?** Send an organiser a screenshot and they’ll add it to the task.',
            ],
            fineLabel: 'Which task gets my drop?',
            fine: [
                'Each kill, casket and item counts towards **one task**. When it fits several, **the most specific task takes it**: a Twisted bow fills “Dex, buckler, Dinh’s, maul or tbow” before “CoX unique”, and the broader task waits for the next purple.',
                'A boss pet goes to “Any boss pet” first; after that it counts as one of its boss’s uniques.',
            ],
        },
        {
            id: 'board',
            title: 'The board',
            icon: 'grid',
            lead: b ? (b.square ? `A ${b.width}×${b.height} grid of water.` : `${b.cells} cells of water in a custom shape.`) : 'A grid of water.',
            points: [
                'Both teams play on the same shape.',
                'You hide your fleet in **your waters** and fire into **theirs**.',
                ...(b && !b.square ? ['Only the water can hold ships or be fired at.'] : []),
            ],
        },
        {
            id: 'firing',
            title: 'Firing',
            icon: 'target',
            lead: 'Pick the enemy in the Fleets panel and click a cell you haven’t fired at. A card opens beside it: hit **Fire** to spend a bullet.',
            points: [
                `Every shot plays a **${warnSeconds}-second “Attack incoming”** countdown for everyone, with a siren, and the target’s tab blinks.`,
                'The board **switches to the target’s waters** to show the shot land, then goes back to what you were watching.',
                'A hit doesn’t say which ship it struck. **Sink the whole ship and its shape is revealed.**',
            ],
        },
        {
            id: 'fleets',
            title: 'The fleets',
            icon: 'ship',
            lead: f.hulls ? `Each team has ${f.hulls} ships covering ${f.cells} cells.` : 'Each team has a secret fleet of ships.',
            points: [],
            callout: 'Ships run **straight across or down**. **They may touch each other**, but never overlap.',
        },
        {
            id: 'secret',
            title: 'Keeping fleets secret',
            icon: 'eye',
            lead: 'Nobody sees your ships until one is sunk.',
            points: [
                'Before the start, captains log in and place the fleet from their card in the Fleets panel.',
                'Your own waters show your ships and every enemy shot.',
                'The Fleets panel only ever shows **afloat or sunk**, never how damaged a ship is.',
            ],
        },
    ]

    if (shop && shop.items.length)
        list.push({
            id: 'port-sarim',
            title: 'Port Sarim',
            image: goldImage,
            lead: `Spend gold on power-ups. Every team starts with ${shop.startingGold}.`,
            points: [
                'More gold comes from **salvage** (any shot may turn some up) and from **losing a ship**.',
                'Each item can be bought **once per game**, and nothing restocks.',
                'Every purchase shows in the harbour gossip for both teams, **except where a decoy was placed**.',
            ],
        })
    return list
})

// Cards alternate between the two columns, keeping reading order across the page.
const columns = computed(() => [sections.value.filter((_, i) => i % 2 === 0), sections.value.filter((_, i) => i % 2 === 1)])

const tiebreak = computed(() => {
    const endsAt = rules.value?.endsAt
    const when = endsAt ? `If no fleet is sunk by **${END_FORMAT.format(new Date(endsAt))}**` : 'If the game has to end before a fleet is sunk'
    return `${when}, the team that **sank more ships** wins; then **more cells hit**; then whoever got there first.`
})
</script>
