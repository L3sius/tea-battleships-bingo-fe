import type { TaskPart, TaskView } from '@/api/types'
import mirrored from '@/assets/itemImages.json'

// The files in the local mirror, by lower-cased name. The game and the task
// config don't always agree on capitals (a drop says "Baby mole", the config
// and the mirror "Baby Mole"), and file names are case-sensitive once served.
const mirroredByLowerName = new Map((mirrored as string[]).map((f) => [f.toLowerCase(), f]))

/**
 * The backend sends a full external wiki URL for a task's icon. We keep a
 * local mirror of them (see scripts/sync-item-images.mjs) for speed and to not
 * depend on the wiki's uptime — this finds the local file from that URL's
 * filename, whatever its capitals; the caller falls back to the original
 * remote URL via the <img> element's error handler if we don't have it yet.
 */
export function localItemImagePath(imageUrl: string): string | null {
    try {
        const { pathname } = new URL(imageUrl)
        const filename = decodeURIComponent(pathname.split('/').pop() ?? '')
        if (!filename) return null
        return `/images/items/${mirroredByLowerName.get(filename.toLowerCase()) ?? filename}`
    } catch {
        return null
    }
}

/**
 * The wiki's image URL for an item (or pet) by its in-game name: the file is
 * the name with spaces as underscores. Task parts only come with names, so
 * this is a best guess; callers hide the image if the wiki has no such file.
 */
export function wikiImageUrl(name: string): string {
    return `https://oldschool.runescape.wiki/images/${encodeURIComponent(name.trim().replace(/ /g, '_'))}.png`
}

/**
 * The picture beside one part in a task's hover card. Parts of compound tasks
 * bring their own; items and pets go by name. A task that's only one boss
 * ("Catch 500 Herbiboars") borrows the task's icon, usually the boss's pet.
 */
export function partIcon(part: TaskPart, task: Pick<TaskView, 'icon' | 'parts'>): string | null {
    if (part.icon) return part.icon
    if (part.kind === 'item' || part.kind === 'pet') return wikiImageUrl(part.name)
    return task.parts.length === 1 ? task.icon : null
}

/**
 * The items to picture under a compound part ("Revenant weapon": the three
 * weapons). A variant of an item already shown ("Horn of Plenty (empty)") adds
 * nothing, and a single item is already the part's own icon, so then none.
 */
export function partItems(part: TaskPart): string[] {
    const names = part.items ?? []
    const shown = names.filter((n) => {
        const base = n.replace(/\s*\([^)]*\)$/, '')
        return base === n || !names.includes(base)
    })
    return shown.length > 1 ? shown : []
}
