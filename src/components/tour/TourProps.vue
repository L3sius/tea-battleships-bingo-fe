<template>
    <!-- Pictures on the stage while it is still empty, before the board comes in. Each step's
         entrance is timed (CSS, --at) to the moment Earl says it in his recording. -->
    <div class="tour-props" aria-hidden="true">
        <Transition name="tour-prop" mode="out-in">
            <div v-if="prop === 'title'" key="title" class="tp-title">
                <span class="tp-kicker">The Tea clan’s winter event</span>
                <h2 class="tp-name">Battleships</h2>
                <h2 class="tp-name tp-name-sub" style="--at: 5.4s">Iced Tea</h2>
                <span class="tp-flakes">❄ ❅ ❄</span>
            </div>

            <div v-else-if="prop === 'versus'" key="versus" class="tp-versus">
                <div v-for="(team, i) in TEAMS" :key="team.id" class="tp-team" :style="{ '--team': teamColor(TEAMS, team.id), '--at': `${0.4 + i * 1.1}s` }">
                    <span class="tp-team-name">{{ team.name }}</span>
                    <span class="tp-team-crew">{{ CREWS[i]!.join(' · ') }}</span>
                    <div class="tp-fleet">
                        <img v-for="ship in SHIPS" :key="ship" :src="`/images/ships/${ship}`" alt="" />
                        <span class="tp-fleet-fog">hidden</span>
                    </div>
                </div>
                <span class="tp-vs" style="--at: 0.9s">vs</span>
                <span class="tp-sea" style="--at: 2.2s">one frozen sea</span>
                <span class="tp-note">example teams</span>
            </div>

            <ol v-else-if="prop === 'loop'" key="loop" class="tp-loop">
                <li v-for="step in LOOP" :key="step.label" class="tp-step" :style="{ '--at': `${step.at}s` }">
                    <span class="tp-step-icon">
                        <!-- The bullet as the fire card shows it (battleshipBoard.css's shell), drawn large. -->
                        <span v-if="step.icon === 'shell'" class="fire-pop-shell tp-shell" />
                        <img v-else :src="step.icon" alt="" />
                    </span>
                    <span class="tp-step-label">{{ step.label }}</span>
                </li>
            </ol>

            <div v-else-if="prop === 'drop'" key="drop" class="tp-drop">
                <div class="tp-dink" style="--at: 0.3s">
                    <span class="tp-dink-from">Dink · RuneLite</span>
                    <div class="tp-dink-body">
                        <img :src="WARHAMMER" alt="" />
                        <p><strong>Jaytee</strong> received a drop:<br /><span class="tp-dink-item">Dragon warhammer</span></p>
                    </div>
                </div>
                <span class="tp-arrow" style="--at: 2s">➜</span>
                <div class="tp-earned" style="--at: 2.4s">
                    <span class="fire-pop-shell tp-shell tp-shell-small" />
                    <span><strong>+1 bullet</strong> for Team Blue</span>
                    <span class="tp-earned-task">Hammer time ✓</span>
                </div>
            </div>
        </Transition>
    </div>
</template>

<script setup lang="ts">
import '@/assets/tourProps.css'
import type { Prop } from '@/tour/script'
import { TEAMS } from '@/tour/world'
import { teamColor } from '@/utils/teamColors'

defineProps<{ prop: Prop | null }>()

const CREWS = TEAMS.map((t) => t.members ?? [])
const SHIPS = ['dingy-1.webp', 'speedboat-1.webp', 'submarine-1.webp', 'destroyer-1.webp', 'carrier-1.webp']
const WARHAMMER = '/images/items/Dragon_warhammer.png'

/** The game in four steps, each lit as he says it (from his recording of "game-2"). */
const LOOP = [
    { label: 'Complete a task', icon: WARHAMMER, at: 0.1 },
    { label: 'Earn a bullet', icon: 'shell', at: 2.4 },
    { label: 'Fire it', icon: '/images/items/Dwarf_multicannon.png', at: 3.6 },
    { label: 'Sink their fleet', icon: '/images/ships/dingy-1.webp', at: 6.1 },
]
</script>
