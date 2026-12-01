<template>
    <!-- A chat at the docks: each Port Sarim ledger line a bubble from its team, the item as the speaker.
         Newest first. Used on Port Sarim and in the board page's chat window. -->
    <p v-if="!gossip.length" class="ps-ledger-empty">Nothing’s changed hands yet.</p>
    <ol v-else class="gossip-list">
        <template v-for="(line, i) in gossip" :key="i">
            <li v-if="line.divider" class="ps-ledger-day" aria-hidden="true"><span>{{ line.divider }}</span></li>
            <li class="ps-ledger-line" :class="{ right: line.right }" :style="{ '--team': teamColor(teams, line.team) }">
                <span class="ps-ledger-icon"><ItemIcon :src="line.icon" alt="" /></span>
                <div class="ps-ledger-bubble">
                    <div class="ps-ledger-who">
                        <strong>{{ teamNameOf(line.team) }}</strong>
                        <span class="ps-ledger-meta">
                            <span v-if="line.gift" class="ps-ledger-gift">Gift</span>
                            <span v-if="line.delta" class="ps-ledger-gold" :class="line.delta > 0 ? 'in' : 'out'">
                                {{ line.delta > 0 ? '+' : '' }}{{ line.delta }}
                            </span>
                            <time :datetime="line.at" :title="dayTime.format(new Date(line.at))">{{ clock.format(new Date(line.at)) }}</time>
                        </span>
                    </div>
                    <p class="ps-ledger-text"><template v-for="(p, j) in line.pieces" :key="j"><span
                        v-if="p.coord" class="ps-ledger-coord">{{ p.text }}</span><template v-else>{{ p.text }}</template></template></p>
                </div>
            </li>
        </template>
    </ol>
</template>

<script setup lang="ts">
import '@/assets/harbourGossip.css'
import { computed } from 'vue'
import ItemIcon from '@/components/ItemIcon.vue'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { dayLabel, gossipPieces } from '@/utils/gossip'
import { GOLD_ICON, ITEM_INFO, goldDelta, ledgerText } from '@/utils/portSarim'
import { teamColor } from '@/utils/teamColors'
import { shipDisplayName } from '@/utils/wrecks'

const { state, teams, visibleFleets: fleets } = useGameData()
const { me } = useSession()

function teamNameOf(id: number) {
    return teams.value.find((t) => t.id === id)?.name ?? 'A team'
}

const names = {
    team: teamNameOf,
    ship: (teamId: number, key: string) => shipDisplayName(fleets.value, teamId, key),
}

// Your team talks on the right; with nobody logged in, the second team does.
const rightTeam = computed(() => me.value?.team ?? state.value?.teams[1]?.id ?? null)

/** Newest first, with a day divider wherever the day changes. */
const gossip = computed(() => {
    const now = Date.now()
    let day = ''
    return [...(state.value?.ledger ?? [])].reverse().map((e) => {
        // A free gift reads as a tag on the bubble, not as words tacked onto the line.
        const gift = e.kind === 'bought' && e.gold === 0
        const text = ledgerText(e, names).replace(/ \(on the house\)$/, '')
        const label = dayLabel(e.at, now)
        const divider = label !== day ? label : null
        day = label
        return {
            team: e.team,
            at: e.at,
            pieces: gossipPieces(text),
            delta: goldDelta(e),
            gift,
            icon: e.item ? ITEM_INFO[e.item].icon : GOLD_ICON,
            divider,
            right: e.team === rightTeam.value,
        }
    })
})

const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const dayTime = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
</script>
