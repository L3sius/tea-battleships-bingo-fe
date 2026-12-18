import type {
    ActivityItem,
    Observation,
    CrewView,
    HoursView,
    AdminAction,
    AdminActionResult,
    AdminOverview,
    ApiErrorBody,
    MeResponse,
    Rotation,
    RulesResponse,
    SeqResponse,
    ShopItemKey,
    StateResponse,
    TaskView,
} from './types'

export const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '')

/** The server's refusal, with the HTTP status so callers can tell a bad code (401) from a rule (422). */
export class ApiError extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message)
    }
}

async function request<T>(method: string, path: string, headers: Record<string, string> = {}, body?: unknown): Promise<T> {
    const init: RequestInit = { method, headers: { ...headers } }
    if (body !== undefined) {
        init.headers = { ...init.headers, 'Content-Type': 'application/json' }
        init.body = JSON.stringify(body)
    }
    const res = await fetch(`${BASE_URL}${path}`, init)
    if (!res.ok) throw new ApiError(await extractError(res), res.status)
    return res.json() as Promise<T>
}

async function extractError(res: Response): Promise<string> {
    try {
        const body = (await res.json()) as ApiErrorBody
        if (body?.error) return body.error
    } catch {
        // response wasn't JSON — fall through to the generic message
    }
    return `Request failed (${res.status})`
}

const team = (code: string) => ({ 'X-Team-Code': code })
const admin = (code: string) => ({ 'X-Admin-Code': code })

export const getRules = () => request<RulesResponse>('GET', '/rules')
export const getState = () => request<StateResponse>('GET', '/state')

export const getMe = (code: string) => request<MeResponse>('GET', '/team/me', team(code))

/** A team's whole task list with progress. Public. */
export const getTeamTasks = (teamId: number) => request<TaskView[]>('GET', `/teams/${teamId}/tasks`)

/** Every team's Dink activity, newest first; `team` narrows it to one, `counted` to what moved a task, `kind` to one kind (say 'pet'). */
export function getFeed(filter: { team?: number | null; counted?: boolean; kind?: Observation['kind']; limit?: number } = {}) {
    const q = new URLSearchParams()
    if (filter.team !== undefined && filter.team !== null) q.set('team', String(filter.team))
    if (filter.counted) q.set('counted', 'true')
    if (filter.kind) q.set('kind', filter.kind)
    q.set('limit', String(filter.limit ?? 200))
    return request<ActivityItem[]>('GET', `/feed?${q}`)
}

export const getCrew = () => request<CrewView>('GET', '/crew')
export const getHours = () => request<HoursView>('GET', '/hours')

export const placeShip = (code: string, ship: string, at: string, rotation: Rotation) =>
    request<SeqResponse>('PUT', `/team/ships/${encodeURIComponent(ship)}`, team(code), { at, rotation })

export const removeShip = (code: string, ship: string) =>
    request<SeqResponse>('DELETE', `/team/ships/${encodeURIComponent(ship)}`, team(code))

export const fire = (code: string, coord: string) => request<SeqResponse>('POST', '/team/fire', team(code), { coord })

/** Buys an item at Port Sarim and uses it at once. `target` only for items that aim, `category` only for a whiteout. */
export const buy = (code: string, item: ShopItemKey, target: string | null, category: string | null = null) =>
    request<SeqResponse>('POST', `/team/shop/${item}`, team(code), {
        ...(target ? { target } : {}),
        ...(category ? { category } : {}),
    })

export const getAdminOverview = (code: string) => request<AdminOverview>('GET', '/admin/overview', admin(code))

export const adminAction = (code: string, action: AdminAction) =>
    request<AdminActionResult>('POST', '/admin/action', admin(code), action)

export const adminRevert = (code: string, seq: number) =>
    request<{ reverted: number[] }>('POST', `/admin/revert/${seq}`, admin(code))

/**
 * The URL players paste into Dink's "Dynamic Config URL". In production it's the clan's fixed one, which always serves
 * the running event's config, so players who set Dink up for an earlier event need not touch it.
 */
export const DINK_CONFIG_URL = (import.meta.env.VITE_DINK_CONFIG_URL ?? `${BASE_URL}/dink/config`).replace(/\/$/, '')

type SSEListeners = Record<string, (ev: MessageEvent) => void>

/**
 * Opens the game stream with exponential backoff reconnection (the browser's
 * built-in retry is a fixed short interval; this avoids hammering the server if
 * it's down for a while). Each reconnect passes the last seq seen, and the
 * server replays everything after it. `onOpen` and `onDrop` run each time the
 * connection opens or is lost. Returns a function that permanently closes it.
 */
export function connectStream(
    listeners: SSEListeners,
    lastSeq: () => number | null,
    hooks: { onOpen?: () => void; onDrop?: () => void } = {},
): () => void {
    let es: EventSource | null = null
    let stopped = false
    let delay = 1000
    const maxDelay = 30000

    function open() {
        if (stopped) return
        const seen = lastSeq()
        es = new EventSource(`${BASE_URL}/stream${seen === null ? '' : `?lastEventId=${seen}`}`)
        for (const [name, handler] of Object.entries(listeners)) {
            es.addEventListener(name, handler)
        }
        es.onopen = () => {
            delay = 1000
            hooks.onOpen?.()
        }
        es.onerror = () => {
            es?.close()
            if (stopped) return
            hooks.onDrop?.()
            setTimeout(open, delay)
            delay = Math.min(delay * 2, maxDelay)
        }
    }

    open()

    return () => {
        stopped = true
        es?.close()
    }
}
