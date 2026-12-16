// Draws posed models with three.js. One offscreen WebGL renderer serves the whole page and each
// drawing is copied into the caller's 2D canvas, so any number of canvases costs one WebGL context
// (browsers allow only a handful). Same approach as tea-hub's members page.
//
// Placement is in three.js space in game units: x right, y up, z towards the camera, a tile 128.
// Models come in game space (y down), so a figure turns them over as it shows them.
import * as THREE from 'three'
import { hslToRgb } from './color'
import type { AnimationFrame, Framemap, Model, SkeletalAnimation, Skin } from './files'
import { pose } from './pose'
import { skinPose } from './skin'

/** How far the camera looks down, like the game's default camera pitch. */
export const PITCH = (22 * Math.PI) / 180

export interface FigureOptions {
    /** The client's spotanim resize, x/z then y, out of 128. */
    scale?: [number, number]
    /**
     * A see-through effect (a spell's ice): drawn without hiding what's behind it, so its
     * overlapping faces all show. Off for solid characters, which would show through themselves.
     */
    effect?: boolean
    /**
     * Light rather than stuff (a teleport's swirl, a lightning bolt): added onto what's behind, so
     * it glows. The game draws these with textures we don't export; flat, they'd read as solid.
     */
    glow?: boolean
    /**
     * Hides whatever the model has below ground level. The game draws the ground over it; on the
     * board there's no ground, so a spell rising out of the earth would show under the tile.
     */
    aboveGround?: boolean
}

/** Ground level: figures stand on y = 0 (ScreenGround.place lifts them off it). */
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

/** One model as a three.js mesh, its corners and transparency rewritten for each pose. */
export class Figure {
    readonly root = new THREE.Group()
    private readonly mesh: THREE.Mesh
    private readonly positions: THREE.BufferAttribute
    private readonly colors: THREE.BufferAttribute
    private readonly posed: Int32Array
    private readonly alphas: Uint8Array
    private shown: AnimationFrame | null | undefined = undefined
    /** The blended bone matrices of a skeletal pose. */
    private boneScratch: Float32Array | null = null

    constructor(
        private readonly model: Model,
        options: FigureOptions = {},
    ) {
        const faceCount = model.colors.length
        this.posed = new Int32Array(model.positions.length)
        this.alphas = new Uint8Array(faceCount)
        const geometry = new THREE.BufferGeometry()
        this.positions = new THREE.BufferAttribute(new Float32Array(faceCount * 9), 3)
        this.colors = new THREE.BufferAttribute(new Float32Array(faceCount * 12), 4)
        const color = new THREE.Color()
        for (let face = 0; face < faceCount; face++) {
            const [r, g, b] = hslToRgb(model.colors[face]!)
            color.setRGB(r, g, b, THREE.SRGBColorSpace)
            for (let corner = 0; corner < 3; corner++) {
                this.colors.setXYZ(face * 3 + corner, color.r, color.g, color.b)
            }
        }
        geometry.setAttribute('position', this.positions)
        geometry.setAttribute('color', this.colors)
        const material = new THREE.MeshLambertMaterial({
            vertexColors: true,
            flatShading: true,
            transparent: true,
            // Hidden faces (fully faded) must not hide what's behind them.
            alphaTest: 0.01,
            depthWrite: !options.effect && !options.glow,
            side: options.effect || options.glow ? THREE.DoubleSide : THREE.FrontSide,
            blending: options.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
            clippingPlanes: options.aboveGround ? [GROUND] : null,
        })
        this.mesh = new THREE.Mesh(geometry, material)
        const [xz, y] = options.scale ?? [128, 128]
        this.mesh.scale.set(xz / 128, y / 128, xz / 128)
        this.root.add(this.mesh)
        this.show(null, null)
    }

    /** Poses the model at `frame` of an animation on `skeleton`, or at rest without one. */
    show(frame: AnimationFrame | null, skeleton: Framemap | null): void {
        if (frame === this.shown) return
        this.shown = frame
        pose(this.model, skeleton, frame, this.posed, this.alphas)
        this.draw()
    }

    /** Poses the model `ticks` into a skeletal animation, by the bones `skin` ties its vertices to. */
    showSkinned(skin: Skin, animation: SkeletalAnimation, ticks: number, loop: boolean): void {
        this.shown = undefined
        const size = animation.boneCount * 12
        if (!this.boneScratch || this.boneScratch.length < size) this.boneScratch = new Float32Array(size)
        skinPose(this.model, skin, animation, ticks, loop, this.posed, this.boneScratch)
        this.alphas.set(this.model.alphas)
        this.draw()
    }

    /** Writes the posed corners and transparency into the mesh. */
    private draw(): void {
        const out = this.positions.array as Float32Array
        const colors = this.colors.array as Float32Array
        const faces = this.model.faces
        for (let face = 0; face < this.alphas.length; face++) {
            const opacity = 1 - this.alphas[face]! / 255
            for (let corner = 0; corner < 3; corner++) {
                const v = faces[face * 3 + corner]! * 3
                const at = (face * 3 + corner) * 3
                out[at] = this.posed[v]!
                out[at + 1] = -this.posed[v + 1]!
                out[at + 2] = -this.posed[v + 2]!
                colors[(face * 3 + corner) * 4 + 3] = opacity
            }
        }
        this.positions.needsUpdate = true
        this.colors.needsUpdate = true
        this.mesh.geometry.computeBoundingSphere()
    }

    /**
     * Moves the model so its point (x, z), in game units as the model has them, stands where the
     * figure is placed, rather than its own origin.
     */
    centreOn(point: { x: number; z: number }): void {
        // The model is turned over as it's shown: its z runs the other way.
        this.mesh.position.set(-point.x * this.mesh.scale.x, 0, point.z * this.mesh.scale.z)
    }

    /** Fades the whole figure, on top of its faces' own transparency. */
    setOpacity(opacity: number): void {
        ;(this.mesh.material as THREE.Material).opacity = opacity
    }

    /** The middle of the current pose, in game units from the figure's feet (y up), unscaled. */
    centre(): { x: number; y: number; z: number } {
        const sphere = this.mesh.geometry.boundingSphere
        if (!sphere) return { x: 0, y: 0, z: 0 }
        const { x, y, z } = sphere.center
        return { x: x * this.mesh.scale.x, y: y * this.mesh.scale.y, z: z * this.mesh.scale.z }
    }

    /** The model's rest height, in game units. */
    get height(): number {
        let top = 0
        let bottom = 0
        for (let v = 1; v < this.model.positions.length; v += 3) {
            top = Math.min(top, this.model.positions[v]!)
            bottom = Math.max(bottom, this.model.positions[v]!)
        }
        return bottom - top
    }

    dispose(): void {
        this.mesh.geometry.dispose()
        ;(this.mesh.material as THREE.Material).dispose()
    }
}

/**
 * Where a point on the ground lands on screen and back. A full-viewport canvas drawn with
 * `view()` shows `scale` CSS pixels per game unit across; ground further up the screen lies
 * further from the camera, so figures higher up are drawn behind ones lower down.
 */
export class ScreenGround {
    constructor(
        readonly width: number,
        readonly height: number,
        readonly scale: number,
    ) {}

    /** Stands `figure` on the ground under screen point (x, y), `lift` game units above it. */
    place(figure: Figure, x: number, y: number, lift = 0): void {
        figure.root.position.set(
            (x - this.width / 2) / this.scale,
            lift,
            -(this.height / 2 - y) / (this.scale * Math.sin(PITCH)),
        )
    }

    /** How many CSS pixels up the screen something `units` above the ground is drawn. */
    rise(units: number): number {
        return units * Math.cos(PITCH) * this.scale
    }

    view(): View {
        return { center: { x: 0, y: 0, z: 0 }, span: this.height / this.scale }
    }
}

/** What the camera frames: the point it looks at, and how many game units fit top to bottom. */
export interface View {
    center: { x: number; y: number; z: number }
    span: number
}

let shared: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.OrthographicCamera } | null =
    null

function stage() {
    if (!shared) {
        const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false })
        renderer.setPixelRatio(1)
        renderer.localClippingEnabled = true
        const scene = new THREE.Scene()
        scene.add(new THREE.AmbientLight(0xffffff, 1.6))
        const sun = new THREE.DirectionalLight(0xffffff, 2.2)
        sun.position.set(-1, 2, 1.5)
        scene.add(sun)
        shared = { renderer, scene, camera: new THREE.OrthographicCamera() }
    }
    return shared
}

/** Draws `figures` into `canvas`, at the canvas's own pixel size, through the game's camera pitch. */
export function render(canvas: HTMLCanvasElement, figures: Figure[], view: View): void {
    const { renderer, scene, camera } = stage()
    const w = canvas.width
    const h = canvas.height
    if (!w || !h) return
    renderer.setSize(w, h, false)
    const aspect = w / h
    camera.left = (-view.span * aspect) / 2
    camera.right = (view.span * aspect) / 2
    camera.top = view.span / 2
    camera.bottom = -view.span / 2
    const distance = view.span * 10
    camera.near = 1
    camera.far = distance * 2
    const { x, y, z } = view.center
    camera.position.set(x, y + Math.sin(PITCH) * distance, z + Math.cos(PITCH) * distance)
    camera.lookAt(x, y, z)
    camera.updateProjectionMatrix()
    for (const figure of figures) scene.add(figure.root)
    renderer.render(scene, camera)
    for (const figure of figures) scene.remove(figure.root)
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, w, h)
    context.drawImage(renderer.domElement, 0, 0)
}
