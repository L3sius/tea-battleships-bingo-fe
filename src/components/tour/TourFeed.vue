<template>
    <!-- The live feed as on the board page (LiveFeed.vue's look), with the tour's example lines. -->
    <div class="live-feed tour-feed">
        <div class="live-feed-header">
            <div class="live-feed-head-left">
                <h3 class="panel-title live-feed-title">Live Feed</h3>
                <span class="live-feed-status"><span class="live-feed-dot" /> LIVE</span>
            </div>
            <span class="tour-panel-note">examples</span>
        </div>
        <div class="feed-list">
            <template v-for="(line, i) in FEED" :key="i">
                <div v-if="line.kind === 'task'" class="feed-item feed-act feed-line completion">
                    <span class="feed-marker" aria-hidden="true">✓</span>
                    <span class="feed-message">
                        <strong :style="{ color: colorOf(line.team) }">{{ line.who }}</strong>
                        <span class="feed-bullet">+1 bullet</span> <strong>{{ line.task }}</strong>
                    </span>
                    <span class="feed-time">{{ line.time }}</span>
                </div>
                <div v-else-if="line.kind === 'shot'" class="feed-item feed-line feed-shot" :class="line.result">
                    <span class="feed-marker">{{ line.result === 'sunk' ? '☠' : line.result === 'hit' ? '✕' : '◌' }}</span>
                    <span class="feed-message">
                        <strong :style="{ color: colorOf(line.team) }">{{ nameOf(line.team) }}</strong>
                        fired at <span class="feed-shot-coord">{{ line.coord }}</span>
                        <span class="feed-shot-result" :class="line.result">{{ line.label }}</span>
                    </span>
                    <span class="feed-time">{{ line.time }}</span>
                </div>
                <div v-else class="feed-item feed-act feed-line" :class="line.tone">
                    <span class="feed-marker" aria-hidden="true">{{ line.icon }}</span>
                    <span class="feed-message">
                        <strong :style="{ color: colorOf(line.team) }">{{ line.who }}</strong>
                        <span class="feed-what">{{ line.what }}</span>
                        <span class="feed-where">{{ line.where }}</span>
                    </span>
                    <span class="feed-time">{{ line.time }}</span>
                </div>
            </template>
        </div>
    </div>
</template>

<script setup lang="ts">
import '@/assets/liveFeed.css'
import { teamColor } from '@/utils/teamColors'
import { FEED, TEAMS } from '@/tour/world'

const colorOf = (team: number) => teamColor(TEAMS, team)
const nameOf = (team: number) => TEAMS.find((t) => t.id === team)?.name ?? ''
</script>
