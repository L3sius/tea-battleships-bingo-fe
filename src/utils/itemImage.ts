/**
 * The backend sends a full external wiki URL for a task's icon. We keep a
 * local mirror of them (see scripts/sync-item-images.mjs) for speed and to not
 * depend on the wiki's uptime — this just guesses the local path from that
 * URL's filename; the caller falls back to the original remote URL via the
 * <img> element's error handler if we don't have it yet.
 */
export function localItemImagePath(imageUrl: string): string | null {
    try {
        const { pathname } = new URL(imageUrl)
        const filename = decodeURIComponent(pathname.split('/').pop() ?? '')
        return filename ? `/images/items/${filename}` : null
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
