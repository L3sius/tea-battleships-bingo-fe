<template>
    <!-- One button for "who am I" and the settings you set once. Logged out it's a grey
         spectator disc with the code field inside; logged in, the team's disc and colour. -->
    <div ref="root" class="team-menu" @keydown.esc="close">
        <button type="button" class="team-menu-trigger" :class="{ guest: !me, open }" :aria-expanded="open"
            aria-haspopup="true" :style="me ? { '--team': color } : undefined" @click="toggle">
            <span class="team-menu-disc" aria-hidden="true">
                <template v-if="me">{{ initial }}</template>
                <svg v-else viewBox="0 0 24 24" class="team-menu-icon">
                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" />
                </svg>
            </span>
            <span class="team-menu-who">
                <b>{{ me ? me.name : 'Team login' }}</b>
                <span>{{ me ? `Team · ${bulletText}` : 'Spectating' }}</span>
            </span>
            <svg viewBox="0 0 24 24" class="team-menu-icon team-menu-caret" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>

        <div v-if="open" class="team-menu-pop">
            <div v-if="me" class="team-menu-head">
                <b :style="{ color }">{{ me.name }}</b>
                <span>{{ bulletText }} · {{ gold }} gold</span>
            </div>
            <form v-else class="team-menu-login" @submit.prevent="submit">
                <div class="team-menu-head">
                    <b>Team login</b>
                    <span>Your captain has the team code.</span>
                </div>
                <div class="team-menu-field">
                    <input ref="input" v-model="code" class="team-menu-input" autocomplete="off" spellcheck="false"
                        placeholder="xxxx-xxxx-xxxx" aria-label="Team code" />
                    <button type="submit" class="team-menu-join" :disabled="busy || !code.trim()">
                        {{ busy ? '…' : 'Join' }}
                    </button>
                </div>
                <p v-if="error" class="team-menu-error">{{ error }}</p>
            </form>

            <div class="team-menu-sep" />

            <button type="button" class="team-menu-row" role="switch" :aria-checked="autoSwitch"
                aria-label="Auto-switch to the attacking team's board" @click="flipAutoSwitch">
                <span class="team-menu-lead">
                    <svg viewBox="0 0 24 24" class="team-menu-icon" aria-hidden="true">
                        <path d="M17 3l4 4-4 4M21 7H8M7 21l-4-4 4-4M3 17h13" />
                    </svg>
                    Auto-switch
                </span>
                <span class="team-menu-switch" :class="{ on: autoSwitch }"><span /></span>
            </button>
            <!-- The speaker is the row's icon and its mute button. -->
            <div class="team-menu-row static">
                <span class="team-menu-lead">
                    <button type="button" class="team-menu-mute" :class="{ muted }"
                        :aria-label="muted ? 'Unmute sound' : 'Mute sound'" @click="toggleMute">
                        <svg viewBox="0 0 24 24" class="team-menu-icon" aria-hidden="true">
                            <path d="M11 5 6 9H2v6h4l5 4z" />
                            <path v-if="muted" d="m16 9 6 6m0-6-6 6" />
                            <template v-else>
                                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                                <path v-if="volumePct > 55" d="M19 5a10 10 0 0 1 0 14" />
                            </template>
                        </svg>
                    </button>
                    Sound
                </span>
                <input class="team-menu-slider" type="range" min="0" max="100" step="5" :value="volumePct"
                    aria-label="Sound volume" @input="onSlide" />
            </div>

            <template v-if="me">
                <div class="team-menu-sep" />
                <button type="button" class="team-menu-row danger" @click="leave">
                    <span class="team-menu-lead">
                        <svg viewBox="0 0 24 24" class="team-menu-icon" aria-hidden="true">
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
                        </svg>
                        Log out
                    </span>
                </button>
            </template>
        </div>
    </div>
</template>

<script setup lang="ts">
import '@/assets/teamMenu.css'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { autoSwitch } from '@/utils/autoSwitch'
import { setMasterVolume, toggleMute, useMasterVolume } from '@/utils/sound'
import { teamColor } from '@/utils/teamColors'
import { bulletCount } from '@/utils/bulletCap'

const { me, login, logout } = useSession()
const { state, teams } = useGameData()

const open = ref(false)
const code = ref('')
const error = ref<string | null>(null)
const busy = ref(false)
const root = ref<HTMLElement>()
const input = ref<HTMLInputElement>()

const color = computed(() => (me.value ? teamColor(teams.value, me.value.team) : undefined))
const initial = computed(() => me.value?.name.trim().charAt(0).toUpperCase() ?? '')
const bulletText = computed(() => {
    return bulletCount(me.value?.bullets ?? 0, state.value?.bulletCap)
})
const gold = computed(() => me.value?.gold ?? 0)

function toggle() {
    open.value ? close() : (open.value = true)
}

function close() {
    open.value = false
    code.value = ''
    error.value = null
}

// Logged out, opening it is for typing the code.
watch(open, async (isOpen) => {
    if (isOpen && !me.value) {
        await nextTick()
        input.value?.focus()
    }
})

function onOutside(e: PointerEvent) {
    if (open.value && !root.value?.contains(e.target as Node)) close()
}
document.addEventListener('pointerdown', onOutside)
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))

async function submit() {
    busy.value = true
    error.value = null
    try {
        await login(code.value)
        close()
    } catch (err) {
        error.value = err instanceof ApiError && err.status === 401 ? 'That code isn’t right.' : String(err)
    } finally {
        busy.value = false
    }
}

const volume = useMasterVolume()
const volumePct = computed(() => Math.round(volume.value * 100))
const muted = computed(() => volume.value === 0)

function onSlide(e: Event) {
    setMasterVolume(Number((e.target as HTMLInputElement).value) / 100)
}

function flipAutoSwitch() {
    autoSwitch.value = !autoSwitch.value
}

function leave() {
    logout()
    close()
}
</script>
