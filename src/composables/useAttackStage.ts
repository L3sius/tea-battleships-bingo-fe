// What every attack drawn with the game's models shares (Solo H, the cannon, the shooting star, the
// god wizards, the Kraken, Tempoross, the molanisks, Complex's snakes, Chrisog's eggs, the train,
// the Draynor trees, Nex and the ram, Earl Grey's sled, Doom):
// staging it when it mounts, skipping it with reduced motion or when the models can't be drawn, a
// full-viewport canvas sized for the screen, the frame loop in client ticks, revealing the result
// once the moment has come and the result is known, saying it's done once the reveal and the
// attack's own parts are over, and cleaning up. Each attack keeps its
// own timeline and choreography.
import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import type { ShotResult } from '@/api/types'
import { TICK_MS } from '@/characters/pose'
import type { Figure } from '@/characters/stage'

const PREFERS_REDUCED_MOTION =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

export interface AttackStageOptions<Part extends string> {
    props: { targetEl: HTMLElement; result: ShotResult | null }
    /** What has to be over, besides the reveal, before the attack is done: its actors gone, its effects cleared. */
    parts: readonly Part[]
    /** Loads and starts the attack; throws if it can't (no WebGL, or the export lacks something). */
    stage: (rect: DOMRect) => Promise<void>
    /** Puts away anything of the attack's own when it's skipped: its lines, a trail, a game message. */
    onSkip?: () => void
    onBurst: () => void
    onDone: () => void
}

export function useAttackStage<Part extends string>(options: AttackStageOptions<Part>) {
    const { props } = options
    const canvasEl = ref<HTMLCanvasElement | null>(null)
    const staged = ref(false)
    const targetPos = ref<{ x: number; y: number } | null>(null)
    const burst = ref<ShotResult | null>(null)

    let frame = 0
    let struck = false
    let impactDone = false
    let disposed = false
    const finished = new Set<Part>()
    const figures: Figure[] = []
    const played = new Set<string>()

    onMounted(async () => {
        const rect = props.targetEl.getBoundingClientRect()
        targetPos.value = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        if (PREFERS_REDUCED_MOTION) return skip()
        try {
            await options.stage(rect)
        } catch {
            // No WebGL, or the models failed to load: the shot still lands, just without the show.
            skip()
        }
    })

    function skip() {
        staged.value = false
        options.onSkip?.()
        for (const part of options.parts) finished.add(part)
        strike()
    }

    /** Does something once per attack, however many frames pass its moment. */
    function once(key: string, play: () => void) {
        if (played.has(key)) return
        played.add(key)
        play()
    }

    /** Keeps a figure to dispose of when the attack goes. */
    function track<F extends Figure>(figure: F): F {
        figures.push(figure)
        return figure
    }

    /** False once the attack has gone: a load that finishes after that must not stage anything. */
    const alive = () => !disposed

    /**
     * Shows the canvas (and any others the attack draws into), sized for the screen at up to twice
     * its pixels. Null if the attack went while it waited.
     */
    async function openCanvases(
        width: number,
        height: number,
        ...others: Ref<HTMLCanvasElement | null>[]
    ): Promise<HTMLCanvasElement[] | null> {
        staged.value = true
        await nextTick()
        const canvases = [canvasEl, ...others].map((c) => c.value)
        if (disposed || canvases.some((c) => !c)) return null
        const ratio = Math.min(2, window.devicePixelRatio || 1)
        for (const canvas of canvases as HTMLCanvasElement[]) {
            canvas.width = Math.round(width * ratio)
            canvas.height = Math.round(height * ratio)
        }
        return canvases as HTMLCanvasElement[]
    }

    /** Runs `tick` every frame with the ticks since it started, until it says it's over. */
    function animate(tick: (t: number) => boolean) {
        const startedAt = performance.now()
        const step = (now: number) => {
            if (disposed) return
            if (tick(Math.floor((now - startedAt) / TICK_MS))) {
                staged.value = false
                return
            }
            frame = requestAnimationFrame(step)
        }
        frame = requestAnimationFrame(step)
    }

    /** The moment of impact: the reveal shows now if the real result is known, or as soon as it is. */
    function strike() {
        struck = true
        showBurst()
    }

    // AttackImpact owns the hit/miss/sunk reveal; the attack plays on regardless.
    watch(() => props.result, showBurst)

    function showBurst() {
        if (!struck || !props.result || burst.value) return
        burst.value = props.result
        options.onBurst()
    }

    /** One of the attack's parts is over. */
    function finish(part: Part) {
        if (finished.has(part)) return
        finished.add(part)
        maybeDone()
    }

    const isFinished = (part: Part) => finished.has(part)

    function onImpactDone() {
        impactDone = true
        maybeDone()
    }

    // The reveal usually finishes before the attack's actors have left; wait for all of it.
    function maybeDone() {
        if (impactDone && options.parts.every((p) => finished.has(p))) options.onDone()
    }

    onUnmounted(() => {
        disposed = true
        cancelAnimationFrame(frame)
        for (const figure of figures) figure.dispose()
    })

    return {
        canvasEl,
        staged,
        targetPos,
        burst,
        once,
        track,
        alive,
        openCanvases,
        animate,
        strike,
        finish,
        isFinished,
        onImpactDone,
    }
}
