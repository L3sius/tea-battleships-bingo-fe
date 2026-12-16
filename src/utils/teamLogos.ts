// The API has no team logos, so the site keeps them by team name, in public/images/teams/.
// A team the admin names otherwise simply has none.
const BY_NAME: Record<string, string> = {
    morgasm: '/images/teams/morgasm.webp',
    cumplexers: '/images/teams/cumplexers.webp',
}

/** The logo of the team called `name`, in any case and spacing, or null when it has none. */
export function teamLogo(name: string | undefined): string | null {
    const key = name?.trim().toLowerCase().replace(/\s+/g, ' ')
    return (key && BY_NAME[key]) || null
}
