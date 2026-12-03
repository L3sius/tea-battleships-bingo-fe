// The game's 16-bit face colours: 6 bits hue, 3 bits saturation, 7 bits lightness.

/** The client's palette brightness, at its darkest setting, as tea-hub draws members. */
const BRIGHTNESS = 0.6

/** A face colour as RGB in 0..1, brightened like the client. */
export function hslToRgb(hsl: number): [number, number, number] {
    const hue = ((hsl >> 10) & 63) / 64 + 0.5 / 64
    const saturation = ((hsl >> 7) & 7) / 8 + 0.5 / 8
    const lightness = (hsl & 127) / 128
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
    const x = chroma * (1 - Math.abs(((hue * 6) % 2) - 1))
    const m = lightness - chroma / 2
    const sextants: [number, number, number][] = [
        [chroma, x, 0],
        [x, chroma, 0],
        [0, chroma, x],
        [0, x, chroma],
        [x, 0, chroma],
        [chroma, 0, x],
    ]
    const [r, g, b] = sextants[Math.min(5, Math.floor(hue * 6))]!
    const shown = (c: number) => Math.pow(Math.min(1, Math.max(0, c + m)), BRIGHTNESS)
    return [shown(r), shown(g), shown(b)]
}
