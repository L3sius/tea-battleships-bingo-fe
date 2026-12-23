import type { ShopItemKey } from '@/api/types'
import { ITEM_INFO } from '@/utils/portSarim'

/** One rule for how Port Sarim's items play together. `text` marks bold runs with `**`. */
export interface PowerUpRule {
    /** The item the rule is mostly about: its icon leads the line on the Rules page. */
    lead: ShopItemKey
    /** Every item the rule names, so each of their shop cards can show it. */
    about: ShopItemKey[]
    icon: string
    text: string
}

/**
 * How the items this event actually sells combine. The Rules page lists them all;
 * Port Sarim shows each card the ones that name its item. `cap` is how many
 * bullets a team can hold, if there is a limit.
 */
export function powerUpRules(soldKeys: Iterable<ShopItemKey>, cap?: number | null): PowerUpRule[] {
    const sold = new Set(soldKeys)
    const has = (...keys: ShopItemKey[]) => keys.every((k) => sold.has(k))
    const name = (k: ShopItemKey) => `**${ITEM_INFO[k].name}**`
    const out: PowerUpRule[] = []
    const add = (lead: ShopItemKey, about: ShopItemKey[], text: string) => out.push({ lead, about, icon: ITEM_INFO[lead].icon, text })

    if (has('frozen_powder', 'snow_blind'))
        add(
            'frozen_powder',
            ['frozen_powder', 'snow_blind'],
            `${name('frozen_powder')} and ${name('snow_blind')} can both be on a team at once. The powder is checked first: a misfire **wastes the bullet**, and ${name('snow_blind')} waits for the next shot that goes off.`,
        )
    if (has('snow_blind'))
        add(
            'snow_blind',
            sold.has('decoy') ? ['snow_blind', 'decoy'] : ['snow_blind'],
            `A ${name('snow_blind')} shot can land on **any cell not yet fired at or shielded**, including the one that was picked, or a decoy.`,
        )
    if (has('barrage')) {
        const ignored = (['frozen_powder', 'snow_blind'] as const).filter((k) => sold.has(k))
        add(
            'barrage',
            ['barrage', ...ignored],
            `A ${name('barrage')} skips cells already fired at or shielded` +
                (ignored.length ? `, and **always goes off where it’s aimed**: ${ignored.map(name).join(' and ')} don’t touch it.` : '.'),
        )
    }
    if (has('shield')) add('shield', ['shield'], `**Nobody can fire** at a cell under an ${name('shield')} until it melts.`)
    if (has('sonar', 'decoy')) add('sonar', ['sonar', 'decoy'], `${name('sonar')} **counts a decoy as a ship** until the decoy is revealed.`)
    if (has('whiteout'))
        add(
            'whiteout',
            ['whiteout'],
            `During a ${name('whiteout')}, a drop that fits a buried task goes to **the best task outside that category**, if any. Progress made before it stays.`,
        )
    if (has('sabotage'))
        add(
            'sabotage',
            ['sabotage'],
            `${name('sabotage')} picks from the enemy’s open tasks, rare ones included, and **doubles them for the rest of the game**. Progress made before it counts towards the doubled target.`,
        )
    if (has('lifeboat'))
        add(
            'lifeboat',
            ['lifeboat'],
            `A ${name('lifeboat')} launches on the next ship you lose and **has to be sunk before the enemy wins**. It doesn’t count in the ships-sunk tiebreak and pays no gold when it sinks.`,
        )
    if (has('plunder')) {
        const dd = has('double_down')
        add(
            'plunder',
            dd ? ['plunder', 'double_down'] : ['plunder'],
            `${name('plunder')} only takes a bullet **earned after it was bought**.` + (dd ? ` On a ${name('double_down')} task it takes one of the two bullets.` : ''),
        )
    }
    if (cap && has('plunder'))
        add('plunder', ['plunder'], `While you hold **${cap} bullets**, ${name('plunder')} **keeps waiting**. It takes the first bullet the enemy earns once you have room.`)
    if (cap && has('double_down'))
        add(
            'double_down',
            ['double_down'],
            `${name('double_down')} can’t take you past **${cap} bullets**: whatever doesn’t fit is lost, so make room for both.`,
        )
    return out
}

/** The rules that name one item, for its shop card. */
export function rulesFor(item: ShopItemKey, rules: PowerUpRule[]): PowerUpRule[] {
    return rules.filter((r) => r.about.includes(item))
}
