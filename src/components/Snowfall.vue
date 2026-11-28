<template>
    <!-- Behind everything: it only shows in the gaps around the panels and board. -->
    <div class="snowfall" aria-hidden="true">
        <div class="snow snow-far" />
        <div class="snow snow-mid" />
        <div class="snow snow-near" />

        <!-- A few real crystals among the dust: each one its own design, size, speed, sway and spin. -->
        <svg class="flake-defs" width="0" height="0">
            <defs>
                <!-- Each design is one arm, drawn pointing up from the centre, repeated six times. -->
                <g id="flake-arm-0"><path d="M0 0V-9M0-4.5l-2.6-2.4M0-4.5l2.6-2.4M0-7l-1.6-1.5M0-7l1.6-1.5" /></g>
                <g id="flake-arm-1"><path d="M0 0V-8" /><circle cx="0" cy="-8.6" r="1" /></g>
                <g id="flake-arm-2"><path d="M0-2.6V-9M-1.4-6.2h2.8" /></g>
                <g id="flake-arm-3"><path d="M0 0V-9M0-3l-2-1.8M0-3l2-1.8M0-5.5l-2.6-2.4M0-5.5l2.6-2.4" /></g>
                <g id="flake-arm-4"><path d="M0 0V-8.5M-1.8-5.2L0-3.6 1.8-5.2" /></g>
                <g v-for="d in DESIGNS" :id="`flake-${d}`" :key="d">
                    <use v-for="a in ARMS" :key="a" :href="`#flake-arm-${d}`" :transform="`rotate(${a})`" />
                    <path v-if="d === 2" d="M0-2.6 2.25-1.3V1.3L0 2.6-2.25 1.3V-1.3Z" />
                </g>
            </defs>
        </svg>
        <div v-for="(f, i) in flakes" :key="i" class="flake" :style="f.style">
            <div class="flake-sway">
                <svg class="flake-shape" viewBox="-10 -10 20 20"><use :href="`#flake-${f.design}`" /></svg>
            </div>
        </div>

        <!-- Drifts piled along the bottom edge; the flakes sink into them. -->
        <svg class="snow-piles" viewBox="0 0 1440 60" preserveAspectRatio="none">
            <defs>
                <linearGradient id="snow-pile-front" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#f4fbff" />
                    <stop offset="0.55" stop-color="#cfe6f5" />
                    <stop offset="1" stop-color="#9fc3dc" />
                </linearGradient>
            </defs>
            <path class="snow-pile-back"
                d="M0 34C60 22 120 20 190 28S330 16 420 22 560 30 640 20 800 12 880 24 1030 30 1110 18 1260 14 1330 24 1410 28 1440 26V60H0Z" />
            <path class="snow-pile-front" fill="url(#snow-pile-front)"
                d="M0 44C50 36 100 30 150 38S250 50 320 40 450 28 530 36 640 48 720 42 860 30 940 38 1060 50 1140 42 1260 30 1340 38 1420 46 1440 44V60H0Z" />
            <path class="snow-pile-rim"
                d="M0 44C50 36 100 30 150 38S250 50 320 40 450 28 530 36 640 48 720 42 860 30 940 38 1060 50 1140 42 1260 30 1340 38 1420 46 1440 44" />
        </svg>
    </div>
</template>

<script setup lang="ts">
import '@/assets/snowfall.css'

const DESIGNS = [0, 1, 2, 3, 4]
const ARMS = [0, 60, 120, 180, 240, 300]
const FLAKE_COUNT = 30

// Seeded, so the sky looks the same on every load instead of reshuffling.
function mulberry32(seed: number) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const rand = mulberry32(1225)
const flakes = Array.from({ length: FLAKE_COUNT }, () => {
    // Mostly small: squaring the roll skews it towards the low end.
    const depth = rand() ** 2
    const size = 6 + depth * 12
    const fall = 34 - depth * 16 + rand() * 6
    return {
        design: DESIGNS[Math.floor(rand() * DESIGNS.length)],
        style: {
            left: `${(rand() * 100).toFixed(2)}%`,
            '--size': `${size.toFixed(1)}px`,
            '--fall': `${fall.toFixed(1)}s`,
            // Negative delay: every flake is already mid-fall when the page opens.
            '--delay': `${(-rand() * fall).toFixed(1)}s`,
            '--sway': `${(8 + rand() * 26).toFixed(0)}px`,
            '--sway-time': `${(3 + rand() * 4).toFixed(1)}s`,
            '--spin': `${(rand() < 0.5 ? -1 : 1) * Math.round(90 + rand() * 360)}deg`,
            '--alpha': (0.4 + depth * 0.45).toFixed(2),
        },
    }
})
</script>
