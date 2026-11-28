<template>
    <div class="rules-view">
        <h1 class="rules-title">Event Rules</h1>

        <section v-for="section in sections" :key="section.title" class="rules-card">
            <h2 class="rules-card-title">{{ section.title }}</h2>
            <p v-for="(para, i) in section.paragraphs" :key="i" class="rules-card-body">{{ para }}</p>
            <ul v-if="section.items?.length" class="rules-list">
                <li v-for="item in section.items" :key="item">{{ item }}</li>
            </ul>
        </section>
    </div>
</template>

<script setup lang="ts">
import '@/assets/rulesView.css'
import { computed } from 'vue'
import { ATTACK_WARNING_MS, useGameData } from '@/composables/useGameData'
import type { ShopItemKey } from '@/api/types'
import { playableCells } from '@/utils/board'
import { ITEM_INFO } from '@/utils/portSarim'

const { rules } = useGameData()

interface RulesSection {
    title: string
    paragraphs: string[]
    items?: string[]
}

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

// How Port Sarim's items combine. Each item's own card says what it does; this
// is the fine print, and only for items this event actually sells.
const portSarim = computed<RulesSection[]>(() => {
    const shop = rules.value?.shop
    const sold = new Set(shop?.items.map((i) => i.key) ?? [])
    if (!shop || !sold.size) return []
    const has = (...keys: ShopItemKey[]) => keys.every((k) => sold.has(k))
    const name = (k: ShopItemKey) => ITEM_INFO[k].name
    const items: string[] = []
    if (has('frozen_powder', 'snow_blind'))
        items.push(
            `${name('frozen_powder')} and ${name('snow_blind')} can both be on a team at once. The powder is checked first: a misfire wastes the bullet, and ${name('snow_blind')} waits for the next shot that goes off.`,
        )
    if (has('snow_blind'))
        items.push(
            `A snow-blind shot can land on any cell that hasn’t been fired at and isn’t shielded, including the one that was picked or a decoy.`,
        )
    if (has('barrage')) {
        const ignored = (['frozen_powder', 'snow_blind'] as const).filter((k) => sold.has(k)).map(name)
        items.push(
            `A ${name('barrage')} skips cells already fired at or shielded` +
                (ignored.length ? `, and always goes off where it’s aimed: ${ignored.join(' and ')} don’t touch it.` : '.'),
        )
    }
    if (has('shield')) items.push(`Nobody can fire at a cell under an ${name('shield')} until it melts.`)
    if (has('sonar', 'decoy')) items.push(`${name('sonar')} counts a decoy as a ship until the decoy is revealed.`)
    if (has('whiteout'))
        items.push(
            `During a ${name('whiteout')}, a drop that fits a buried task goes to the best task outside that category, if any. Progress made before it stays.`,
        )
    if (has('sabotage'))
        items.push(
            `${name('sabotage')} picks from the enemy’s open tasks, rare ones included, and doubles them for the rest of the game. Progress made before it counts towards the doubled target.`,
        )
    if (has('lifeboat'))
        items.push(
            `A ${name('lifeboat')} launches on the next ship you lose and has to be sunk like any other ship before the enemy wins. It doesn’t count in the ships-sunk tiebreak and pays no gold when it sinks.`,
        )
    if (has('plunder'))
        items.push(
            `${name('plunder')} only takes a bullet earned after it was bought.` +
                (has('double_down') ? ` On a ${name('double_down')} task it takes one of the two bullets.` : ''),
        )

    return [
        {
            title: 'Port Sarim',
            paragraphs: [
                `Gold comes from salvage (any shot may turn some up) and from losing a ship, and every team starts with ${shop.startingGold}. Spend it at Port Sarim. Each item can be bought once per game, and nothing restocks.`,
                'Every purchase shows in the harbour gossip for both teams, except where a decoy was placed.',
            ],
            items,
        },
    ]
})

const END_FORMAT =new Intl.DateTimeFormat([], { dateStyle: 'full', timeStyle: 'short' })

const sections = computed<RulesSection[]>(() => {
    const board = rules.value?.board
    const cells = board ? playableCells(board).length : 0
    const square = board && cells === board.width * board.height
    const warnSeconds = Math.round(ATTACK_WARNING_MS / 1000)
    const f = fleet.value
    const tasks = rules.value?.tasks ?? 0
    const endsAt = rules.value?.endsAt

    return [
        {
            title: 'Getting Started',
            paragraphs: [
                'Progress is tracked automatically through the Dink RuneLite plugin. Hit Dink setup in the top-right corner and follow the steps before you start playing.',
                'Your account and any alts must be on your team’s roster — drops on an alt count for you. If you’re not on a team, ask an organiser to add you. Nothing counts before the game starts.',
            ],
        },
        {
            title: 'Team Code',
            paragraphs: [
                'Each team has one code. Log in with it from the top-right corner to see your fleet, your tasks and your bullets.',
                'Before the start, only captains have the code and use it to place the fleet. Once the game starts, captains share it with the team, and anyone with it can fire.',
            ],
        },
        {
            title: 'Tasks and Bullets',
            paragraphs: [
                `There ${tasks === 1 ? 'is 1 task' : `are ${tasks || 'a list of'} tasks`}, the same for both teams. Every task your team completes earns one bullet. Log in and open the Tasks tab in the Live Feed to see your list and progress.`,
                'Loot, kill counts, agility laps, slayer tasks, clue caskets, combat achievements and pets are picked up from Dink automatically. Each task counts once.',
                'Each kill, casket and item counts towards one task. When it fits several, the most specific task takes it: a Twisted bow fills “Dex, buckler, Dinh’s, maul or tbow” before “CoX unique”, and the broader task waits for the next purple. A boss pet goes to “Any boss pet” first; after that it counts as one of its boss’s uniques.',
                'Bullets don’t expire. Spend them as they come in, or save a few, but both teams’ tasks and bullets are public, so the other side can see what you’re holding.',
            ],
        },
        {
            title: 'The Board',
            paragraphs: [
                board
                    ? square
                        ? `The board is a ${board.width}×${board.height} grid of water.`
                        : `The board is ${cells} cells of water in a custom shape. Only the water can hold ships or be fired at.`
                    : 'The board is a grid of water.',
                'Both teams play on the same shape: you hide your fleet in your waters, and fire into theirs.',
            ],
        },
        {
            title: 'Firing',
            paragraphs: [
                'Pick the enemy in the Fleets panel to see their waters, then click any cell you haven’t fired at and confirm to spend a bullet there.',
                `When anyone fires, a ${warnSeconds}-second “Attack incoming” countdown plays for everyone, with a siren, and the target’s card blinks in the Fleets panel. Switch to their waters to watch the shot land.`,
                'A hit leaves a red ✕; a miss leaves a blue dot. A hit doesn’t say which ship it struck. Sink the whole ship and its shape is revealed.',
            ],
        },
        {
            title: 'The Fleets',
            paragraphs: [
                f.hulls ? `Each team has ${f.hulls} ships covering ${f.cells} cells:` : 'Each team has a secret fleet of ships.',
                'Ships run straight across or down. They may touch each other but not overlap.',
            ],
            items: f.classes.map((c) => `${c.count}× ${c.name} — ${c.length} ${c.length === 1 ? 'cell' : 'cells'}`),
        },
        {
            title: 'Keeping Fleets Secret',
            paragraphs: [
                'Before the start, captains log in and place the fleet from their card in the Fleets panel. Your own waters show your ships and every enemy shot; nobody else sees them until a ship is sunk.',
                'The Fleets panel only ever shows afloat or sunk — never how damaged a ship is.',
            ],
        },
        ...portSarim.value,
        {
            title: 'Winning',
            paragraphs: [
                'The first team to sink every ship in the enemy fleet wins.',
                endsAt
                    ? `If no fleet is sunk by ${END_FORMAT.format(new Date(endsAt))}, the team that sank more ships wins; then more cells hit; then whoever got there first.`
                    : 'If the game has to end before a fleet is sunk, the team that sank more ships wins; then more cells hit; then whoever got there first.',
            ],
        },
    ]
})
</script>
