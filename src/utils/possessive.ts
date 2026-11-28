/**
 * A name with its possessive ending: "Frostbite Tea Party’s", but "Polar Kettle
 * Pirates’" rather than "Pirates’s". Team names are set by organisers and can
 * end in anything, so every "{team}’s ..." in the UI goes through this.
 */
export function possessive(name: string): string {
    const trimmed = name.trimEnd()
    return /s$/i.test(trimmed) ? `${trimmed}’` : `${trimmed}’s`
}
