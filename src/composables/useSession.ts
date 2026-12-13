import { computed, ref } from 'vue'
import * as api from '@/api/client'
import type { MeResponse } from '@/api/types'

// One code per team. Captains log in with it to place ships; once the game
// starts, everyone on the team uses the same code to fire. The code is kept on
// this device so a refresh doesn't log you out.
const TEAM_KEY = 'bb:team-code'
// The admin code is kept on this device too, so organisers don't paste it in every tab; the
// admin page's Log out forgets it, for a shared machine.
const ADMIN_KEY = 'bb:admin-code'

function read(storage: Storage, key: string): string | null {
    try {
        return storage.getItem(key)
    } catch {
        return null
    }
}

function write(storage: Storage, key: string, value: string | null) {
    try {
        if (value === null) storage.removeItem(key)
        else storage.setItem(key, value)
    } catch {
        // best-effort — a blocked storage just means no persistence
    }
}

const teamCode = ref<string | null>(read(localStorage, TEAM_KEY))
const me = ref<MeResponse | null>(null)
const adminCode = ref<string | null>(read(localStorage, ADMIN_KEY))

let meRequest = 0

/** Refetches the team's private view. A rejected code logs out. */
async function refreshMe() {
    const code = teamCode.value
    if (!code) {
        me.value = null
        return
    }
    const id = ++meRequest
    try {
        const fresh = await api.getMe(code)
        // A slower, older response must not overwrite a newer one.
        if (id === meRequest && code === teamCode.value) me.value = fresh
    } catch (err) {
        if (err instanceof api.ApiError && err.status === 401 && code === teamCode.value) logout()
        else throw err
    }
}

/** Checks the code with the server before keeping it. */
async function login(code: string) {
    const trimmed = code.trim()
    const fresh = await api.getMe(trimmed)
    teamCode.value = trimmed
    me.value = fresh
    write(localStorage, TEAM_KEY, trimmed)
}

function logout() {
    teamCode.value = null
    me.value = null
    write(localStorage, TEAM_KEY, null)
}

async function adminLogin(code: string) {
    const trimmed = code.trim()
    await api.getAdminOverview(trimmed)
    adminCode.value = trimmed
    write(localStorage, ADMIN_KEY, trimmed)
}

function adminLogout() {
    adminCode.value = null
    write(localStorage, ADMIN_KEY, null)
}

export function useSession() {
    return {
        teamCode,
        me,
        myTeamId: computed(() => me.value?.team ?? null),
        refreshMe,
        login,
        logout,
        adminCode,
        adminLogin,
        adminLogout,
    }
}
