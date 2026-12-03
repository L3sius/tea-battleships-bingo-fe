<template>
    <!-- A chat at the docks: each Port Sarim ledger line a bubble from its team, the item as the speaker.
         Oldest at the top, newest at the bottom, as in any chat: it opens scrolled to the bottom and
         follows new lines while you're there. Used on Port Sarim and in the board page's chat window. -->
    <p v-if="!gossip.length" class="ps-ledger-empty">Nothing’s changed hands yet.</p>
    <ol v-else ref="list" class="gossip-list" @scroll="onScroll">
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
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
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

/** Oldest first, as a chat reads, with a day divider wherever the day changes. */
const gossip = computed(() => {
    const now = Date.now()
    let day = ''
    return (state.value?.ledger ?? []).map((e) => {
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

// Stay at the newest line: on opening, when a line comes in, and as icons load
// and the list grows. Once you scroll up to read back, leave you there until
// you scroll down to the bottom again.
const list = ref<HTMLOListElement>()
const atBottom = ref(true)

function scrollToBottom() {
    if (list.value && atBottom.value) list.value.scrollTop = list.value.scrollHeight
}

function onScroll() {
    const el = list.value
    if (el) atBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24
}

// The list's own box barely changes as icons load, so watch its rows too.
const resize = new ResizeObserver(() => scrollToBottom())
watch(list, (el, old) => {
    resize.disconnect()
    if (el) {
        resize.observe(el)
        for (const row of el.children) resize.observe(row)
        scrollToBottom()
    }
})
watch(
    () => gossip.value.length,
    () =>
        nextTick(() => {
            if (list.value) for (const row of list.value.children) resize.observe(row)
            scrollToBottom()
        }),
)
onBeforeUnmount(() => resize.disconnect())

const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const dayTime = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
</script>
