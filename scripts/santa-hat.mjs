// Earl Grey's Santa hat in the game's low-poly style, as a model part (the hosted layout), for
// scripts/build-guide.mjs (Earl) and scripts/export-characters.mjs (the organisers).
//
// It is drawn for his head (game units: y down, a tile 128, his crown at y -196, his face towards
// -z); `at` moves it onto another head: the top and centre of that head's vertices (see headOf).

/** The skeleton label of his head: the hat is fixed to it, so it nods and turns with him. */
export const HEAD = 1

/** 16-bit HSL, as the game stores face colours: hue 6 bits, saturation 3, lightness 7. */
const hsl = (hue, saturation, lightness) => (hue << 10) | (saturation << 7) | lightness
const RED = hsl(0, 7, 42)
const DARK_RED = hsl(0, 7, 30)
const FUR = hsl(0, 0, 118)

/**
 * A Santa hat in the game's low-poly style, sized to his head (game units: y down, a tile 128,
 * his crown at y -196, his face towards -z): a fur brim round his brow, a red cone that flops over
 * to his left and back, and a bobble on the tip. No NPC in the hosted set wears the game's own.
 */
/** Earl's head, measured from his model (headOf): the hat is drawn to fit it. */
export const EARL_HEAD = { x: 0, top: -196, z: -6.5 }

export function santaHat(at = EARL_HEAD) {
    const SIDES = 10
    const [dx, dy, dz] = [at.x - EARL_HEAD.x, at.top - EARL_HEAD.top, at.z - EARL_HEAD.z]
    /** Up off his brow, so his eyes show under the fur. */
    const LIFT = -4
    const positions = []
    const faces = []
    const colors = []
    const ring = (x, y, z, r) => {
        const start = positions.length / 3
        for (let i = 0; i < SIDES; i++) {
            const a = (i / SIDES) * Math.PI * 2
            positions.push(Math.round(x + dx + Math.cos(a) * r), Math.round(y + LIFT + dy), Math.round(z + dz + Math.sin(a) * r))
        }
        return start
    }
    const point = (x, y, z) => (positions.push(Math.round(x + dx), Math.round(y + LIFT + dy), Math.round(z + dz)), positions.length / 3 - 1)
    // Both windings: whichever way the client culls, one of them faces out.
    const face = (a, b, c, color) => {
        faces.push(a, b, c, a, c, b)
        colors.push(color, color)
    }
    const band = (lower, upper, color) => {
        for (let i = 0; i < SIDES; i++) {
            const j = (i + 1) % SIDES
            face(lower + i, lower + j, upper + j, color)
            face(lower + i, upper + j, upper + i, color)
        }
    }
    const cone = (base, tip, color) => {
        for (let i = 0; i < SIDES; i++) face(base + i, base + ((i + 1) % SIDES), tip, color)
    }
    const Z = -6
    // The brim: a fat ring of fur.
    const brim = [ring(0, -184, Z, 15.5), ring(0, -188, Z, 17.5), ring(0, -193, Z, 16)]
    band(brim[0], brim[1], FUR)
    band(brim[1], brim[2], FUR)
    // The cone, bending over as it rises and drooping at the end.
    const body = [
        ring(0, -192, Z, 14.5),
        ring(1, -202, Z + 1, 12),
        ring(4, -210, Z + 3, 8.5),
        ring(9, -215, Z + 6, 5.5),
        ring(15, -214, Z + 9, 3.5),
    ]
    for (let k = 0; k < body.length - 1; k++) band(body[k], body[k + 1], k % 2 ? DARK_RED : RED)
    const tip = point(20, -209, Z + 11)
    cone(body.at(-1), tip, RED)
    // The bobble: a little ball of fur on the tip.
    const [bx, by, bz, br] = [21, -207, Z + 12, 4.5]
    const top = point(bx, by - br, bz)
    const bottom = point(bx, by + br, bz)
    const middle = ring(bx, by, bz, br)
    cone(middle, top, FUR)
    cone(middle, bottom, FUR)
    const vertexCount = positions.length / 3
    return {
        vertexCount,
        faceCount: colors.length,
        positions,
        labels: Array(vertexCount).fill(HEAD),
        faces,
        colors,
        alphas: null,
    }
}

/** The top and the centre (x, z) of a model's head: its vertices with the head's label. */
export function headOf(positions, labels) {
    let top = Infinity
    const xs = []
    const zs = []
    labels.forEach((label, v) => {
        if (label !== HEAD) return
        top = Math.min(top, positions[v * 3 + 1])
        xs.push(positions[v * 3])
        zs.push(positions[v * 3 + 2])
    })
    const mid = (a) => (Math.min(...a) + Math.max(...a)) / 2
    return { x: mid(xs), top, z: mid(zs) }
}
