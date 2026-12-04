import { computed, ref } from 'vue'
import * as api from '@/api/client'
import type { AdminAction, AdminOverview } from '@/api/types'
import { useGameData } from '@/composables/useGameData'
import { useSession } from '@/composables/useSession'
import { journalLine, type JournalNames } from '@/utils/admin'
import { teamColor } from '@/utils/teamColors'

/**
 * The admin page's shared state: the overview, every action (each confirmed by
 * a toast or an error), our own confirm dialog, and whether secret positions
 * show. One instance for the page and its tabs.
 */

export interface Toast {
    id: number
    kind: 'ok' | 'error'
    text: string
}

export interface ConfirmRequest {
    title: string
    body?: string
    confirmLabel: string
    danger?: boolean
    resolve: (ok: boolean) => void
}

const session = useSession()

const overview = ref<AdminOverview | null>(null)
const toasts = ref<Toast[]>([])
const confirming = ref<ConfirmRequest | null>(null)
const newCode = ref<{ team: string; code: string } | null>(null)
// Off on every visit: admins who also play keep the fleets and decoys out of sight until they choose to look.
const revealSecrets = ref(false)

let toastId = 0

function message(err: unknown) {
    return err instanceof Error ? err.message : String(err)
}

function toast(kind: Toast['kind'], text: string) {
    const id = ++toastId
    toasts.value.push({ id, kind, text })
    // Errors stay until dismissed: they usually need reading.
    if (kind === 'ok') setTimeout(() => dismiss(id), 4000)
}

function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
}

async function load() {
    const code = session.adminCode.value
    if (!code) return
    try {
        overview.value = await api.getAdminOverview(code)
    } catch (err) {
        if (err instanceof api.ApiError && err.status === 401) session.adminLogout()
        toast('error', message(err))
    }
}

/**
 * Runs one action, reloads, and says what happened (`done`; null for the
 * first step of a pair, which the second reports). Resolves true when it
 * worked. `revealFor` names the team whose new code to show.
 */
async function run(action: AdminAction, done: string | null, revealFor?: string): Promise<boolean> {
    const code = session.adminCode.value
    if (!code) return false
    try {
        const result = await api.adminAction(code, action)
        if (result.code && revealFor) newCode.value = { team: revealFor, code: result.code }
        if (done) toast('ok', done)
        await load()
        return true
    } catch (err) {
        toast('error', message(err))
        return false
    }
}

/** Asks in our own dialog; resolves true on confirm. */
function ask(req: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
    // A second question replaces the first, which counts as cancelled.
    confirming.value?.resolve(false)
    return new Promise((resolve) => {
        confirming.value = {
            ...req,
            resolve: (ok) => {
                confirming.value = null
                resolve(ok)
            },
        }
    })
}

async function revert(seq: number): Promise<void> {
    const code = session.adminCode.value
    if (!code) return
    try {
        const { reverted } = await api.adminRevert(code, seq)
        toast('ok', reverted.length > 1 ? `Undid #${seq} and ${reverted.length - 1} entries that depended on it` : `Undid #${seq}`)
        await load()
    } catch (err) {
        toast('error', message(err))
    }
}

async function copy(text: string, done: string) {
    try {
        await navigator.clipboard.writeText(text)
        toast('ok', done)
    } catch {
        toast('error', 'Couldn’t reach the clipboard: select the text and copy it by hand')
    }
}

const { rules } = useGameData()

const teamName = (id: number) => overview.value?.teams.find((t) => t.id === id)?.name ?? `team ${id}`
const teamColorOf = (id: number) => teamColor(overview.value?.teams ?? [], id)

const journalNames = computed<JournalNames>(() => {
    const rsnTeam = new Map<string, number>()
    for (const t of overview.value?.teams ?? []) {
        for (const m of t.members) for (const a of m.accounts) rsnTeam.set(a.toLowerCase(), t.id)
    }
    const tasks = new Map((overview.value?.tasks ?? []).map((t) => [t.id, t.name]))
    const ships = new Map((rules.value?.fleet ?? []).map((s) => [s.key, s.name]))
    return {
        team: teamName,
        task: (id) => tasks.get(id) ?? id,
        ship: (key) => ships.get(key) ?? key,
        teamOfRsn: (rsn) => rsnTeam.get(rsn.toLowerCase()) ?? null,
    }
})

/** The journal tail, newest first, as sentences. */
const history = computed(() =>
    [...(overview.value?.journal ?? [])]
        .sort((a, b) => b.seq - a.seq)
        .map((e) => journalLine(e, journalNames.value, revealSecrets.value)),
)

export function useAdmin() {
    return {
        overview,
        toasts,
        confirming,
        newCode,
        revealSecrets,
        history,
        load,
        run,
        ask,
        revert,
        toast,
        dismiss,
        copy,
        teamName,
        teamColorOf,
    }
}
