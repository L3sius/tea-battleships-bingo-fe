// Spotting a new deploy from an open tab. The build writes version.json; the
// running bundle knows the version it was built as.

/**
 * The version in a version.json body, or null when it isn't one (the dev
 * server has no version.json and answers with index.html instead).
 */
export function parseVersion(body: unknown): string | null {
    if (typeof body !== 'object' || body === null) return null
    const v = (body as { version?: unknown }).version
    return typeof v === 'string' && v.trim() ? v.trim() : null
}

/** Whether the deployed version differs from the running one. Unknown never counts as new. */
export function isNewVersion(running: string, deployed: string | null): boolean {
    return deployed !== null && running !== '' && deployed !== running
}
