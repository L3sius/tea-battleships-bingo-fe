<template>
    <div class="team-login">
        <template v-if="me">
            <span class="team-login-name" :style="{ color: teamColor(teams, me.team) }">{{ me.name }}</span>
            <button type="button" class="team-login-btn" @click="logout">Log out</button>
        </template>
        <button v-else type="button" class="team-login-btn primary" @click="open = true">Team login</button>

        <Teleport to="body">
            <div v-if="open" class="team-login-backdrop" @click.self="close">
                <form class="team-login-modal" @submit.prevent="submit">
                    <h2 class="team-login-title">Team login</h2>
                    <p class="team-login-text">
                        Enter the code your captain shared. Before the game starts it lets captains place the fleet;
                        once it starts, everyone with it can fire your team’s bullets.
                    </p>
                    <input ref="input" v-model="code" class="team-login-input" autocomplete="off" spellcheck="false"
                        placeholder="xxxx-xxxx-xxxx" />
                    <p v-if="error" class="team-login-error">{{ error }}</p>
                    <div class="team-login-actions">
                        <button type="button" class="team-login-btn" @click="close">Cancel</button>
                        <button type="submit" class="team-login-btn primary" :disabled="busy || !code.trim()">
                            {{ busy ? 'Checking…' : 'Log in' }}
                        </button>
                    </div>
                </form>
            </div>
        </Teleport>
    </div>
</template>

<script setup lang="ts">
import '@/assets/teamLogin.css'
import { nextTick, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { teamColor } from '@/utils/teamColors'

const { me, login, logout } = useSession()
const { teams } = useGameData()

const open = ref(false)
const code = ref('')
const error = ref<string | null>(null)
const busy = ref(false)
const input = ref<HTMLInputElement>()

watch(open, async (isOpen) => {
    if (!isOpen) return
    await nextTick()
    input.value?.focus()
})

function close() {
    open.value = false
    code.value = ''
    error.value = null
}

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
</script>
