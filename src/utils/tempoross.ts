// Staging for TemporossStorm: where Tempoross surfaces beside the cell and how big it and its
// lightning cloud are drawn. In CSS pixels and game units, so it can be tested without a renderer.
import { seededPick } from './seeded'

/** Tempoross across, in game units at the size the game draws it. */
export const TEMPOROSS_WIDTH = 880
/** The lightning cloud across, in game units at the game's size. */
export const CLOUD_WIDTH = 300

export interface StormPlan {
    /** CSS pixels per game unit, for Tempoross. */
    scale: number
    /** How much bigger than the game's own size the cloud and its lightning are drawn. */
    cloudScale: number
    /** 1 when Tempoross is right of the cell, -1 when left of it. */
    dir: 1 | -1
    /** The ground points under Tempoross and under the cell. */
    boss: { x: number; y: number }
    cell: { x: number; y: number }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Plans the storm on a cell centred at (x, y), `size` pixels across, in a viewport of
 * `width` x `height`. Tempoross is about three and a half cells across and surfaces beside the
 * cell on the side with more room, clear of it, so it never hides the cell; its cloud is two cells
 * across, over the cell.
 */
export function planStorm(
    cell: { x: number; y: number; size: number },
    viewport: { width: number; height: number },
): StormPlan {
    const bossPx = clamp(cell.size * 3.4, 130, 380)
    const scale = bossPx / TEMPOROSS_WIDTH
    const cloudScale = (cell.size * 2) / (CLOUD_WIDTH * scale)
    const dir: 1 | -1 = viewport.width - cell.x >= cell.x ? 1 : -1
    const gap = cell.size * 0.9 + bossPx / 2
    const x = clamp(cell.x + dir * gap, bossPx / 2, viewport.width - bossPx / 2)
    return { scale, cloudScale, dir, boss: { x, y: cell.y }, cell: { x: cell.x, y: cell.y } }
}

/** What Tempoross bellows as it calls the storm, and as it sinks back under. */
export const CAST_LINES = [
    'Feel the storm!',
    'Forecast: lightning.',
    'Batten down the hatches!',
    'No fishing in my waters!',
    'Who ordered the weather?',
] as const

export const SINK_LINES = [
    'Until the next tide...',
    'Back to the depths!',
    'Mind the puddles.',
    'Leave my fish alone!',
    'Clear skies? Never.',
] as const

/** Tempoross's lines for the shot with this seed: the same for every viewer. */
export function castLine(seed: number): string {
    return seededPick(CAST_LINES, seed, 'tempoross-cast')
}

export function sinkLine(seed: number): string {
    return seededPick(SINK_LINES, seed, 'tempoross-sink')
}
