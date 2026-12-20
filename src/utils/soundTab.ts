// Which of the site's open tabs plays sound. Every tab gets every shot, so with two board tabs (or a
// board in two windows) each would call it and play its attack, talking over each other. The tabs
// keep each other posted on whether they're on screen, and exactly one of them plays: the one being
// looked at, or, when none is on screen, the one looked at last. A player watching YouTube in
// another tab, or playing the game on another screen, still hears the shot called.

export interface TabPresence {
    id: string
    /** On screen: not a background tab, not minimised. */
    visible: boolean
    /** Its window has the keyboard focus. */
    focused: boolean
    /** When it last came on screen or took the focus, in ms. */
    lookedAt: number
}

function rank(tab: TabPresence): number {
    if (!tab.visible) return 0
    return tab.focused ? 2 : 1
}

function ranksAbove(a: TabPresence, b: TabPresence): boolean {
    if (rank(a) !== rank(b)) return rank(a) > rank(b)
    if (a.lookedAt !== b.lookedAt) return a.lookedAt > b.lookedAt
    // Every tab must pick the same one, so a tie goes by id.
    return a.id < b.id
}

/**
 * The tab that plays sound: one on screen before one in the background, among those on screen the
 * focused one, then the one looked at last.
 */
export function pickSoundTab(tabs: TabPresence[]): string | null {
    let best: TabPresence | null = null
    for (const tab of tabs) if (!best || ranksAbove(tab, best)) best = tab
    return best?.id ?? null
}

type Message = { type: 'hello' | 'here' | 'bye'; tab: TabPresence }

const CHANNEL = 'bb:sound-tabs'
const LOCK_PREFIX = 'bb:tab:'

export interface SoundTabs {
    /**
     * Drops tabs that went without saying (discarded to save memory, or crashed), then decides
     * again. Call it just before something worth hearing.
     */
    refresh(): Promise<void>
    /** This window never plays sound (the pop-out feed): it leaves the roll for good. */
    leave(): void
}

/**
 * Joins the roll of open tabs and tells `onChange` whenever this tab becomes, or stops being, the one
 * that plays sound. Browser only. Without BroadcastChannel every tab plays, as before.
 */
export function joinSoundTabs(onChange: (isSoundTab: boolean) => void): SoundTabs {
    const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Math.random()).slice(2)
    const others = new Map<string, TabPresence>()
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    let lookedAt = Date.now()
    let left = false

    // Held as long as the tab is open, so the others can tell from the locks who is still there.
    locks?.request(LOCK_PREFIX + id, () => new Promise<void>(() => {})).catch(() => {})

    const me = (): TabPresence => ({
        id,
        visible: document.visibilityState === 'visible',
        focused: document.hasFocus(),
        lookedAt,
    })
    const decide = () => onChange(!left && pickSoundTab([me(), ...others.values()]) === id)
    const post = (type: Message['type']) => {
        if (!left) channel?.postMessage({ type, tab: me() } satisfies Message)
    }
    const changed = () => {
        post('here')
        decide()
    }
    const looked = () => {
        lookedAt = Date.now()
        changed()
    }
    // Back from a freeze or the back/forward cache: who else is open may have changed meanwhile.
    const rejoin = () => {
        others.clear()
        post('hello')
        decide()
    }

    if (channel) {
        channel.onmessage = (e: MessageEvent<Message>) => {
            const { type, tab } = e.data
            if (type === 'bye') others.delete(tab.id)
            else others.set(tab.id, tab)
            if (type === 'hello') post('here')
            decide()
        }
    }
    document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? looked() : changed()))
    window.addEventListener('focus', looked)
    window.addEventListener('blur', changed)
    // A frozen tab (the browser saving power in the background) can't play anything, and a page in the
    // back/forward cache isn't open at all: both leave the roll until they're back.
    document.addEventListener('freeze', () => post('bye'))
    document.addEventListener('resume', rejoin)
    window.addEventListener('pagehide', () => post('bye'))
    window.addEventListener('pageshow', (e) => {
        if (e.persisted) rejoin()
    })
    post('hello')
    decide()

    return {
        async refresh() {
            if (locks) {
                try {
                    // A tab that has only just opened may still be waiting for its lock.
                    const { held = [], pending = [] } = await locks.query()
                    const open = new Set([...held, ...pending].map((l) => l.name))
                    for (const other of [...others.keys()]) if (!open.has(LOCK_PREFIX + other)) others.delete(other)
                } catch {
                    // Without the locks we go by what the tabs said.
                }
            }
            decide()
        },
        leave() {
            post('bye')
            left = true
            channel?.close()
            decide()
        },
    }
}
