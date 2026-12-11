// The organisers and the crab dance, from the site's character export (public/characters/, built
// by scripts/export-characters.mjs from scripts/characters.json): L3sius and ReaperS0raka in their
// own bodies and Santa hats, nothing worn or held. Earl joins the dance with the same animations.
import { loadAnimation, loadFramemap, loadIndex, loadModel, type Animation, type Framemap, type Model } from '@/characters/files'

export type PartyClip = 'idle' | 'wave' | 'skip' | 'sneak' | 'crab-dance-in' | 'crab-dance'

/** Who comes on, by their key in the export, and how: a skip and a sneak. */
const ORGANISERS: { key: string; walk: PartyClip }[] = [
    { key: 'l3sius', walk: 'skip' },
    { key: 'reapers0raka', walk: 'sneak' },
]

const CLIPS: PartyClip[] = ['idle', 'wave', 'skip', 'sneak', 'crab-dance-in', 'crab-dance']

export interface PartyGuest {
    name: string
    model: Model
    walk: PartyClip
}

export interface Party {
    organisers: PartyGuest[]
    clips: Record<PartyClip, { animation: Animation; skeleton: Framemap }>
}

let load: Promise<Party> | null = null

export function loadParty(): Promise<Party> {
    load ??= (async () => {
        const index = await loadIndex()
        const organisers = await Promise.all(
            ORGANISERS.map(async ({ key, walk }) => {
                const entry = index.characters[key]
                if (!entry) throw new Error(`${key} is not in the character export`)
                return { name: entry.name, model: await loadModel(entry.model), walk }
            }),
        )
        const clips = await Promise.all(
            CLIPS.map(async (key) => {
                const entry = index.animations[key]
                if (!entry) throw new Error(`animation ${key} is not in the character export`)
                const [animation, skeleton] = await Promise.all([loadAnimation(entry.id), loadFramemap(entry.framemap)])
                return [key, { animation, skeleton }] as const
            }),
        )
        return { organisers, clips: Object.fromEntries(clips) as Party['clips'] }
    })()
    load.catch(() => (load = null))
    return load
}

/** How long the organisers take to come on, and the second one's head start behind the first. */
export const WALK_MS = 2000
export const STAGGER_MS = 450
/** From their cue to both standing beside Earl. */
export const ARRIVE_MS = WALK_MS + STAGGER_MS + 30
