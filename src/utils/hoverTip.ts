// Where the site's styled tooltip (HoverTip.vue) goes: centred above the thing
// hovered, flipped below when there's no room above, and kept on screen.

export interface Box {
    left: number
    top: number
    width: number
    height: number
}

const GAP = 8
const EDGE = 8

export function tipPosition(anchor: Box, tip: { width: number; height: number }, viewport: { width: number; height: number }) {
    const below = anchor.top - GAP - tip.height < EDGE
    const top = below ? anchor.top + anchor.height + GAP : anchor.top - GAP - tip.height
    const centred = anchor.left + anchor.width / 2 - tip.width / 2
    const left = Math.max(EDGE, Math.min(centred, viewport.width - EDGE - tip.width))
    return { left, top, below }
}
