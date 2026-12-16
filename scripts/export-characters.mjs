// Builds the OSRS characters and spell effects the attack animations draw, from the game cache,
// into public/characters/ for src/characters/ to pose. Only the exported files ship; the cache
// never leaves the machine that runs this. Re-run after a game update changes a look, or after
// adding a character, animation or effect to scripts/characters.json.
//
// Members are dressed from tea-hub's members.json (the clan's one record of everyone's look), the
// way the client dresses a player: default body parts (kits), replaced or hidden by worn items. The
// dressing is ported from tea-hub's tools/members/export.mjs. Effects are spotanims (the game's
// graphics, like a spell's projectile), with their own skeletons and fading faces. Props are objects
// from the game world (the parts of a dwarf multicannon), and NPCs the game's creatures (the
// Kraken), both with their own animations too. With
// `members` set, every member with a hub look is exported as well, for the cannon's gunner. A
// character can also be made up for an attack, with a `look` of its own (the star's prospectors).
// On top of either: `wield` (item names worn over their look, each in its own slot: a staff in
// hand, or Chrisog's bunny feet), `bare` (their body only, nothing worn or
// held), `kits` (kit ids replacing their body parts), `colors` (body colours by part, like
// { "HAIR": 1 }) and `hat: "santa"` (Earl Grey's, santa-hat.mjs; the tour's organisers).
//
// It borrows tea-tweetea-fe's character tools (osrscachereader, patched, and the qodat cache
// lookup), so both sibling repos must be checked out and tea-tweetea-fe's tools installed
// (npm install --prefix tools/characters). The cache is OSRS_CACHE or qodat's newest download.
//
// Usage: node scripts/export-characters.mjs [--hub <path to tea-hub>] [--tweetea <path to tea-tweetea-fe>]
//
//   index.json             { characters, animations, effects, members, props, npcs, skeletal }, see src/characters/files.ts
//   models/<name>.bin      a model (encodeModel); <slug>.<animation>.bin is a character holding
//                          what that animation puts in their hands (a teacup while drinking)
//   models/members/<name>.bin  a member as they look on tea-hub
//   models/item-<key>.bin  a worn item on its own (`items`), drawn over a character in their pose
//   models/loc-<id>.bin    a prop (an object's models, merged and recoloured)
//   models/npc-<id>.bin    an NPC (its models, merged and recoloured)
//   models/npc-<id>.skin.bin  the bones that move each of its vertices, for skeletal animations (encodeSkin)
//   framemaps/<id>.bin     a skeleton (encodeFramemap)
//   anims/<id>.bin         an animation (encodeAnimation)
//   skeletal/<id>.bin      a skeletal (maya) animation, baked to bone matrices (encodeSkeletal)
//   sprites/<key>.png      a sprite from the game's interface (a hit splat), as the game draws it

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { headOf, santaHat } from './santa-hat.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')
const out = path.join(repoRoot, 'public', 'characters')

function parseArgs(argv) {
    const args = {
        hub: path.resolve(repoRoot, '..', 'tea-hub'),
        tweetea: path.resolve(repoRoot, '..', 'tea-tweetea-fe'),
    }
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--hub' && argv[i + 1]) args.hub = path.resolve(argv[++i])
        else if (argv[i] === '--tweetea' && argv[i + 1]) args.tweetea = path.resolve(argv[++i])
    }
    return args
}

const args = parseArgs(process.argv.slice(2))
const tools = path.join(args.tweetea, 'tools', 'characters')
const load = (file) => import(pathToFileURL(path.join(tools, file)).href)
const { IndexType, ConfigType } = await load('node_modules/osrscachereader/src/index.js')
const { default: ItemLoader } = await load('node_modules/osrscachereader/src/cacheReader/loaders/ItemLoader.js')
const { default: KitLoader } = await load('node_modules/osrscachereader/src/cacheReader/loaders/KitLoader.js')
const { default: SpotAnimLoader } = await load('node_modules/osrscachereader/src/cacheReader/loaders/SpotAnimLoader.js')
const { default: ObjectLoader } = await load('node_modules/osrscachereader/src/cacheReader/loaders/ObjectLoader.js')
const { default: NpcLoader } = await load('node_modules/osrscachereader/src/cacheReader/loaders/NpcLoader.js')
const { openCache, framemapOf } = await load('cache.mjs')

const config = JSON.parse(readFileSync(path.join(here, 'characters.json'), 'utf8'))
const hubMembers = JSON.parse(readFileSync(path.join(args.hub, 'tools', 'members', 'members.json'), 'utf8')).members
// Women's kit id to the men's kit of the same style (see tea-hub's export.mjs).
const MALE_KIT = Object.assign(
    {},
    ...Object.values(JSON.parse(readFileSync(path.join(args.hub, 'tools', 'members', 'kit-pairs.json'), 'utf8'))),
)

// --- osrscachereader 1.1.3 predates newer cache opcodes; unpatched it misreads every field after them ---

// Items: 4-byte model ids (44-54), flag 15 and the conditional ops 200-202, as tea-hub patches them.
const itemOpcode = ItemLoader.prototype.handleOpcode
ItemLoader.prototype.handleOpcode = function (def, op, d, last) {
    if (op === 15) return
    if (op === 44) def.inventoryModel = d.readInt32()
    else if (op === 45) {
        def.maleModel0 = d.readInt32()
        def.maleOffset = d.readUint8()
    } else if (op === 46) def.maleModel1 = d.readInt32()
    else if (op === 47) def.maleModel2 = d.readInt32()
    else if (op === 48) {
        def.femaleModel0 = d.readInt32()
        def.femaleOffset = d.readUint8()
    } else if (op === 49) def.femaleModel1 = d.readInt32()
    else if (op === 50) def.femaleModel2 = d.readInt32()
    else if (op >= 51 && op <= 54) d.readInt32()
    else if (op === 200) {
        d.readUint8()
        d.readUint8()
        d.readString()
    } else if (op === 201 || op === 202) {
        d.readUint8()
        d.readUint16()
        d.readUint16()
        if (op === 202) d.readUint16()
        d.readInt32()
        d.readInt32()
        d.readString()
    } else return itemOpcode.call(this, def, op, d, last)
}
// Kits: 4-byte model ids (5, 70+), and retextures read and dropped since the package's handler throws.
const kitOpcode = KitLoader.prototype.handleOpcode
KitLoader.prototype.handleOpcode = function (def, op, d) {
    if (op === 5) def.models = Array.from({ length: d.readUint8() }, () => d.readInt32())
    else if (op >= 70 && op < 80) d.readInt32()
    else if (op === 41) {
        const count = d.readUint8()
        for (let i = 0; i < count * 2; i++) d.readInt16()
    } else return kitOpcode.call(this, def, op, d)
}
// Spotanims: the model id became 4 bytes under opcode 3; without it every spotanim has no model.
const spotOpcode = SpotAnimLoader.prototype.handleOpcode
SpotAnimLoader.prototype.handleOpcode = function (def, op, d) {
    if (op === 3) def.modelId = d.readInt32()
    else return spotOpcode.call(this, def, op, d)
}
// Objects: 4-byte model ids under opcodes 6 (with shape types, like 1) and 7 (without, like 5).
const objectOpcode = ObjectLoader.prototype.handleOpcode
ObjectLoader.prototype.handleOpcode = function (def, op, d) {
    if (op === 6 || op === 7) {
        const count = d.readUint8()
        def.objectModels = []
        def.objectTypes = op === 6 ? [] : null
        for (let i = 0; i < count; i++) {
            def.objectModels.push(d.readInt32())
            if (op === 6) def.objectTypes.push(d.readUint8())
        }
    } else return objectOpcode.call(this, def, op, d)
}
// Reading one object reads them all, and some newer ones still use opcodes the package doesn't
// know. Those come out broken instead of stopping the export; the props named in the config are
// checked for a model below.
const objectLoad = ObjectLoader.prototype.load
ObjectLoader.prototype.load = function (bytes, id) {
    try {
        return objectLoad.call(this, bytes, id)
    } catch {
        return { id, broken: true }
    }
}
// NPCs likewise: reading one reads them all, and since rev 243 one (16576) uses an opcode the
// package misreads, which would otherwise stop every NPC from loading.
const npcLoad = NpcLoader.prototype.load
NpcLoader.prototype.load = function (bytes, id) {
    try {
        return npcLoad.call(this, bytes, id)
    } catch {
        return { id, broken: true }
    }
}

// --- Files (little-endian) ---

class Writer {
    bytes = []
    u8(value) {
        this.bytes.push(value & 0xff)
    }
    u16(value) {
        if (value < 0 || value > 0xffff) throw new Error(`u16 out of range: ${value}`)
        this.u8(value)
        this.u8(value >> 8)
    }
    i16(value) {
        if (value < -0x8000 || value > 0x7fff) throw new Error(`i16 out of range: ${value}`)
        this.u16(value & 0xffff)
    }
    buffer() {
        return Uint8Array.from(this.bytes)
    }
}

/**
 * u16 vertexCount, u16 faceCount, u8 flags (1: face alphas follow, 2: face alpha labels follow), u8 0,
 * i16 x, y, z per vertex (game space: y down, a tile is 128), u8 label per vertex,
 * u16 a, b, c per face, u16 HSL colour per face, [u8 alpha per face: 0 opaque, 255 hidden],
 * [u8 alpha label per face: the group a fading animation (skeleton type 5) changes it with, 255 none].
 */
function encodeModel(model) {
    const alphas = model.alphas.some((a) => a) ? model.alphas : null
    const alphaLabels = model.alphaLabels.some((l) => l !== NO_ALPHA_LABEL) ? model.alphaLabels : null
    const w = new Writer()
    w.u16(model.labels.length)
    w.u16(model.colors.length)
    w.u8((alphas ? 1 : 0) | (alphaLabels ? 2 : 0))
    w.u8(0)
    for (const p of model.positions) w.i16(p)
    for (const label of model.labels) w.u8(label)
    for (const f of model.faces) w.u16(f)
    for (const color of model.colors) w.u16(color)
    if (alphas) for (const a of alphas) w.u8(a)
    if (alphaLabels) for (const l of alphaLabels) w.u8(l)
    return w.buffer()
}

/** u16 count, u8 type per entry, then per entry u8 length and the u8 labels it moves. */
function encodeFramemap(framemap) {
    const w = new Writer()
    w.u16(framemap.types.length)
    for (const type of framemap.types) w.u8(type)
    for (const labels of framemap.frameMaps) {
        w.u8(labels.length)
        for (const label of labels) w.u8(label)
    }
    return w.buffer()
}

/**
 * u16 framemap id, u16 frame count, then per frame u16 length in client ticks (20 ms), u16
 * transform count, and per transform u16 framemap entry, i16 dx, dy, dz.
 */
function encodeAnimation(framemapId, frames, lengths) {
    const w = new Writer()
    w.u16(framemapId)
    w.u16(frames.length)
    frames.forEach((frame, i) => {
        w.u16(Math.min(lengths[i] ?? 1, 0xffff))
        w.u16(frame.indexFrameIds.length)
        for (let t = 0; t < frame.indexFrameIds.length; t++) {
            w.u16(frame.indexFrameIds[t])
            w.i16(frame.translator_x[t])
            w.i16(frame.translator_y[t])
            w.i16(frame.translator_z[t])
        }
    })
    return w.buffer()
}

/**
 * A skeletal (maya) model's skin: per vertex, u8 bone count, then per bone u8 bone index and u8
 * weight out of 255. A vertex with no bones stays where it is.
 */
function encodeSkin(skin) {
    const w = new Writer()
    for (const bones of skin) {
        w.u8(bones.length)
        for (const [bone, weight] of bones) {
            w.u8(bone)
            w.u8(weight)
        }
    }
    return w.buffer()
}

/** A skeletal animation's bone matrices are stored as i16: rotation (and scale) times this... */
const SKELETAL_ROTATION = 16384
/** ...and translation, in game units, times this. */
const SKELETAL_TRANSLATION = 16

/**
 * A skeletal (maya) animation baked to its bones' skinning matrices: u16 bone count, u16 frame
 * count, u8 client ticks per frame, u8 0, then per frame per bone the 3x4 matrix column by column
 * (m0 m1 m2, m4 m5 m6, m8 m9 m10 times SKELETAL_ROTATION, m12 m13 m14 times
 * SKELETAL_TRANSLATION), each i16. The matrices work on (x, -y, z) of a vertex in game space and
 * give (x, -y, z) back, the way the client poses these models.
 */
function encodeSkeletal(frames, boneCount, step) {
    const w = new Writer()
    w.u16(boneCount)
    w.u16(frames.length)
    w.u8(step)
    w.u8(0)
    const quantize = (value, by) => Math.round(value * by)
    for (const matrices of frames) {
        for (const m of matrices) {
            for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) w.i16(quantize(m[k], SKELETAL_ROTATION))
            for (const k of [12, 13, 14]) w.i16(quantize(m[k], SKELETAL_TRANSLATION))
        }
    }
    return w.buffer()
}

// --- Models ---

// A face from a part without fade groups: no fading animation touches it.
const NO_ALPHA_LABEL = 255

const emptyModel = () => ({ positions: [], labels: [], faces: [], colors: [], alphas: [], alphaLabels: [] })

const recolorOf = (def) => ({
    find: (def.recolorToFind ?? []).map((c) => c & 0xffff),
    replace: (def.recolorToReplace ?? []).map((c) => c & 0xffff),
})

/** Appends a cache model to `into`, recoloured, and moved down by `offset` (an item's wear offset). */
async function addPart(into, modelId, recolor, offset = 0) {
    const def = (await cache.getFile(IndexType.MODELS, modelId)).def
    const base = into.labels.length
    const labels = new Uint8Array(def.vertexCount)
    def.vertexGroups?.forEach((group, label) => {
        for (const vertex of group ?? []) labels[vertex] = label
    })
    const alphaLabels = new Uint8Array(def.faceCount).fill(NO_ALPHA_LABEL)
    def.faceLabelsAlpha?.forEach((group, label) => {
        for (const face of group ?? []) alphaLabels[face] = label
    })
    for (let v = 0; v < def.vertexCount; v++) {
        into.positions.push(def.vertexPositionsX[v], def.vertexPositionsY[v] + offset, def.vertexPositionsZ[v])
        into.labels.push(labels[v])
    }
    for (let f = 0; f < def.faceCount; f++) {
        into.faces.push(
            def.faceVertexIndices1[f] + base,
            def.faceVertexIndices2[f] + base,
            def.faceVertexIndices3[f] + base,
        )
        const color = def.faceColors[f] & 0xffff
        const swap = recolor.find.indexOf(color)
        into.colors.push(swap >= 0 ? recolor.replace[swap] : color)
        into.alphas.push((def.faceAlphas?.[f] ?? 0) & 0xff)
        into.alphaLabels.push(alphaLabels[f])
    }
}

// --- Dressing a player (ported from tea-hub's tools/members/export.mjs) ---

// Where each body part (hair, jaw, torso, arms, hands, legs, feet) sits among the equipment slots:
// an item worn in or hiding that slot replaces the body part.
const KIT_SLOT = [8, 11, 4, 6, 9, 7, 10]
const WEAPON_SLOT = 3
const SHIELD_SLOT = 5
// The look a new account starts with; -1 is no part (women have no jaw).
const DEFAULT_KITS = {
    male: [0, 10, 18, 26, 33, 36, 42],
    female: [45, -1, 56, 61, 67, 70, 79],
}

// The client's body colours (OpenOSRS class292): for each of hair, torso, legs, boots and skin, the
// colour every player model is drawn in, then the colour each choice swaps it for. A second table
// shades hair and torso. Signed shorts as the client has them, masked where used.
const BODY_FIND = [6798, 8741, 25238, 4626, 4550]
const BODY_REPLACE = [
    [6798, 107, 10283, 16, 4797, 7744, 5799, 4634, -31839, 22433, 2983, -11343, 8, 5281, 10438, 3650, -27322, -21845, 200, 571, 908, 21830, 28946, -15701, -14010],
    [8741, 12, -1506, -22374, 7735, 8404, 1701, -27106, 24094, 10153, -8915, 4783, 1341, 16578, -30533, 25239, 8, 5281, 10438, 3650, -27322, -21845, 200, 571, 908, 21830, 28946, -15701, -14010],
    [25238, 8742, 12, -1506, -22374, 7735, 8404, 1701, -27106, 24094, 10153, -8915, 4783, 1341, 16578, -30533, 8, 5281, 10438, 3650, -27322, -21845, 200, 571, 908, 21830, 28946, -15701, -14010],
    [4626, 11146, 6439, 12, 4758, 10270],
    [4550, 4537, 5681, 5673, 5790, 6806, 8076, 4574, 17050, 0, 127, -31821, -17991],
]
const SHADE_FIND = [-10304, 9104, -1, -1, -1]
const SHADE_REPLACE = [
    [6554, 115, 10304, 28, 5702, 7756, 5681, 4510, -31835, 22437, 2859, -11339, 16, 5157, 10446, 3658, -27314, -21965, 472, 580, 784, 21966, 28950, -15697, -14002],
    [9104, 10275, 7595, 3610, 7975, 8526, 918, -26734, 24466, 10145, -6882, 5027, 1457, 16565, -30545, 25486, 24, 5392, 10429, 3673, -27335, -21957, 192, 687, 412, 21821, 28835, -15460, -14019],
    [], [], [],
]
// Hair colours added after that client: Fashionscape's preview of each (RGB), matched to the
// nearest game colour. Close, not exact.
const NEWER_HAIR = { 25: [36, 37, 67], 26: [155, 13, 5], 27: [248, 203, 18], 28: [56, 2, 74], 29: [31, 155, 127] }

/** The game colour (16-bit HSL) that src/characters/color.ts draws closest to `rgb`. */
function nearestHsl(rgb) {
    let best = 0
    let bestDistance = Infinity
    for (let hsl = 0; hsl < 0x10000; hsl++) {
        const hue = ((hsl >> 10) & 63) / 64 + 0.5 / 64
        const saturation = ((hsl >> 7) & 7) / 8 + 0.5 / 8
        const lightness = (hsl & 127) / 128
        const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
        const x = chroma * (1 - Math.abs(((hue * 6) % 2) - 1))
        const m = lightness - chroma / 2
        const [r, g, b] = [[chroma, x, 0], [x, chroma, 0], [0, chroma, x], [0, x, chroma], [x, 0, chroma], [chroma, 0, x]][
            Math.min(5, Math.floor(hue * 6))
        ]
        const shown = [r, g, b].map((c) => Math.min(1, Math.max(0, c + m)) ** 0.6 * 255)
        const distance = shown.reduce((sum, c, i) => sum + (c - rgb[i]) ** 2, 0)
        if (distance < bestDistance) {
            bestDistance = distance
            best = hsl
        }
    }
    return best
}

function recolorBody(model, colors) {
    const swap = (from, to) => {
        from &= 0xffff
        to &= 0xffff
        for (let f = 0; f < model.colors.length; f++) if (model.colors[f] === from) model.colors[f] = to
    }
    colors.forEach((choice, part) => {
        if (choice < BODY_REPLACE[part].length) swap(BODY_FIND[part], BODY_REPLACE[part][choice])
        else if (part === 0 && NEWER_HAIR[choice]) swap(BODY_FIND[0], nearestHsl(NEWER_HAIR[choice]))
        if (choice < SHADE_REPLACE[part].length) swap(SHADE_FIND[part], SHADE_REPLACE[part][choice])
        else if (part === 0 && NEWER_HAIR[choice])
            swap(SHADE_FIND[0], nearestHsl(NEWER_HAIR[choice].map((c) => c * 0.85)))
    })
}

/** A member's look from their hub entry: a Fashionscape loadout, or `gender` and item names. */
function lookOf(member) {
    const loadout = member.loadout
    let partKits = Object.values(loadout?.kits ?? {})
        .map((id) => kits.get(id))
        .filter(Boolean)
    const female = member.gender ? member.gender === 'female' : partKits.length > 0 && partKits[0].bodyPartId >= 7
    if (!female) {
        partKits = partKits.flatMap((kit) => {
            if (kit.bodyPartId < 7) return [kit]
            const male = MALE_KIT[kit.id]
            if (male === undefined) console.warn(`  ! ${member.name}: no men's version of kit ${kit.id}, using the default`)
            return male === undefined ? [] : [kits.get(male)]
        })
    }
    const bodyKits = [...DEFAULT_KITS[female ? 'female' : 'male']]
    for (const kit of partKits) bodyKits[kit.bodyPartId % 7] = kit.id

    if (!loadout) {
        const worn = member.items.map((name) => wornItem(name, female))
        const colors = ['HAIR', 'TORSO', 'LEGS', 'BOOTS', 'SKIN'].map((type) => member.colors?.[type] ?? 0)
        return { female, kits: bodyKits, colors, worn }
    }
    const worn = Object.values(loadout.items ?? {})
        .filter((id) => id >= 0)
        .map((id) => {
            const item = itemsById.get(id)
            if (!item || (female ? item.femaleModel0 : item.maleModel0) < 0)
                throw new Error(`${member.name}: item ${id} can't be worn`)
            return item
        })
    const colors = ['HAIR', 'TORSO', 'LEGS', 'BOOTS', 'SKIN'].map((type) => loadout.colors?.[type] ?? 0)
    return { female, kits: bodyKits, colors, worn }
}

/** The first item with this name (any case) that can be worn. */
function wornItem(name, female) {
    const found = items.find(
        (i) =>
            i.name?.toLowerCase() === name.toLowerCase() &&
            i.wearPos1 >= 0 &&
            (female ? i.femaleModel0 : i.maleModel0) >= 0,
    )
    if (!found) throw new Error(`No wearable item called "${name}"`)
    return found
}

/** One model of the member: body parts not hidden by the worn items, then the items, recoloured. */
async function dress({ female, worn, kits: bodyKits, colors }) {
    const model = emptyModel()
    const covered = new Set(worn.flatMap((i) => [i.wearPos1, i.wearPos2, i.wearPos3]))
    for (const [part, kitId] of bodyKits.entries()) {
        const kit = kits.get(kitId)
        if (!kit || covered.has(KIT_SLOT[part])) continue
        for (const id of kit.models) await addPart(model, id, recolorOf(kit))
    }
    for (const item of worn) {
        const ids = female
            ? [item.femaleModel0, item.femaleModel1, item.femaleModel2]
            : [item.maleModel0, item.maleModel1, item.maleModel2]
        const offset = (female ? item.femaleOffset : item.maleOffset) ?? 0
        for (const id of ids) if (id >= 0) await addPart(model, id, recolorOf(item), offset)
    }
    recolorBody(model, colors)
    return model
}

// --- Export ---

const cache = await openCache()
const items = (await cache.getAllDefs(IndexType.CONFIGS, ConfigType.ITEM)).filter(Boolean)
const itemsById = new Map(items.map((i) => [i.id, i]))
const kits = new Map((await cache.getAllDefs(IndexType.CONFIGS, ConfigType.IDENTKIT)).filter(Boolean).map((k) => [k.id, k]))

rmSync(out, { recursive: true, force: true })
for (const dir of ['models', 'framemaps', 'anims']) mkdirSync(path.join(out, dir), { recursive: true })

const kb = (bytes) => `${(bytes.length / 1024).toFixed(1)} KB`

const framemapsWritten = new Set()
const animationsWritten = new Map()

/** Writes an animation and its skeleton once; returns its id, skeleton and length in client ticks. */
async function exportAnimation(id) {
    if (animationsWritten.has(id)) return animationsWritten.get(id)
    const skeleton = await framemapOf(cache, id)
    if (typeof skeleton !== 'number') throw new Error(`animation ${id}: no frames we can read (${skeleton})`)
    const seq = await cache.getDef(IndexType.CONFIGS, ConfigType.SEQUENCE, id)
    const frames = await Promise.all(
        seq.frameIDs.map((frameId) => cache.getDef(IndexType.FRAMES, frameId >> 16, frameId & 0xffff)),
    )
    if (!framemapsWritten.has(skeleton)) {
        writeFileSync(path.join(out, 'framemaps', `${skeleton}.bin`), encodeFramemap(frames[0].framemap))
        framemapsWritten.add(skeleton)
    }
    const bytes = encodeAnimation(skeleton, frames, seq.frameLengths)
    writeFileSync(path.join(out, 'anims', `${id}.bin`), bytes)
    const entry = { id, framemap: skeleton, ticks: seq.frameLengths.reduce((sum, length) => sum + length, 0) }
    animationsWritten.set(id, entry)
    console.log(`animation ${id} (skeleton ${skeleton}): ${kb(bytes)}`)
    return entry
}

const index = { characters: {}, animations: {}, effects: {} }

// Animations that put something in a hand for their length, like a teacup while drinking: the
// slot (weapon or shield) and what goes in it, an item or nothing.
const handOverrides = new Map()
for (const [key, id] of Object.entries(config.animations)) {
    const animation = await exportAnimation(id)
    if (animation.framemap !== 0) throw new Error(`${key} (${id}) doesn't move the player skeleton`)
    index.animations[key] = animation
    const seq = await cache.getDef(IndexType.CONFIGS, ConfigType.SEQUENCE, id)
    const hands = [
        [WEAPON_SLOT, seq.rightHandItem],
        [SHIELD_SLOT, seq.leftHandItem],
    ].filter(([, value]) => value >= 0)
    if (hands.length) handOverrides.set(key, hands)
}

/** The item a sequence puts in a hand: appearance values from 512 are items, lower ones empty it. */
function handItem(value) {
    if (value < 512) return null
    const item = itemsById.get(value - 512)
    if (!item) throw new Error(`no item ${value - 512} to hold`)
    return item
}

/** `hat: "santa"`: Earl Grey's Santa hat (santa-hat.mjs), fitted to their head. */
function withHat(model, hat) {
    if (!hat) return model
    if (hat !== 'santa') throw new Error(`no hat called "${hat}"`)
    const part = santaHat(headOf(model.positions, model.labels))
    const base = model.labels.length
    model.positions.push(...part.positions)
    model.labels.push(...part.labels)
    model.faces.push(...part.faces.map((v) => v + base))
    model.colors.push(...part.colors)
    model.alphas.push(...part.colors.map(() => 0))
    model.alphaLabels.push(...part.colors.map(() => NO_ALPHA_LABEL))
    return model
}

/** A sprite as a PNG: its pixels are 24-bit colours, 0 for transparent. */
function encodePng(sprite) {
    const { width, height, pixels } = sprite
    const rows = Buffer.alloc((width * 4 + 1) * height)
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const c = pixels[y * width + x]
            const at = y * (width * 4 + 1) + 1 + x * 4
            rows.writeUInt32BE(c === 0 ? 0 : (((c & 0xffffff) << 8) | 0xff) >>> 0, at)
        }
    }
    const chunk = (type, data) => {
        const length = Buffer.alloc(4)
        length.writeUInt32BE(data.length)
        const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
        const crc = Buffer.alloc(4)
        crc.writeUInt32BE(crc32(body))
        return Buffer.concat([length, body, crc])
    }
    const header = Buffer.alloc(13)
    header.writeUInt32BE(width, 0)
    header.writeUInt32BE(height, 4)
    header.writeUInt8(8, 8) // 8 bits a channel
    header.writeUInt8(6, 9) // RGBA
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(rows)),
        chunk('IEND', Buffer.alloc(0)),
    ])
}

const replaceSlot = (worn, slot, item) => [...worn.filter((i) => i.wearPos1 !== slot), ...(item ? [item] : [])]

// The look a new account starts with, for a character who isn't anyone in particular.
const DEFAULT_LOOK = { name: 'Deckhand', female: false, kits: DEFAULT_KITS.male, colors: [0, 0, 0, 0, 0], worn: [] }

for (const [slug, character] of Object.entries(config.characters)) {
    let member = DEFAULT_LOOK
    let look = { ...DEFAULT_LOOK }
    if (character.member) {
        member = hubMembers.find((m) => m.name.toLowerCase() === character.member.toLowerCase())
        if (!member) throw new Error(`${character.member} isn't in tea-hub's members.json`)
        look = lookOf(member)
    } else if (character.look) {
        // Someone made up for an attack, dressed like a hub entry without a loadout: a gender,
        // what they wear by item name, and body colours.
        member = { name: character.name ?? slug, ...character.look }
        look = lookOf(member)
    }
    // `bare`: just their body (their kits and colours), nothing worn or held.
    if (character.bare) look.worn = []
    // `kits`: body parts (kit ids) in place of theirs, like hair the hub never saw under a hat.
    for (const id of character.kits ?? []) {
        const kit = kits.get(id)
        if (!kit) throw new Error(`${slug}: no kit ${id}`)
        look.kits[kit.bodyPartId % 7] = id
    }
    // `colors`: body colours in place of theirs, by part (HAIR, TORSO, LEGS, BOOTS, SKIN).
    const PARTS = ['HAIR', 'TORSO', 'LEGS', 'BOOTS', 'SKIN']
    for (const [part, choice] of Object.entries(character.colors ?? {})) {
        if (!PARTS.includes(part)) throw new Error(`${slug}: no body colour ${part}`)
        look.colors[PARTS.indexOf(part)] = choice
    }
    // What they hold or wear here on top of their hub look, each replacing whatever was in its slot.
    for (const name of character.wield ?? []) {
        const item = wornItem(name, look.female)
        look.worn = replaceSlot(look.worn, item.wearPos1, item)
    }
    const bytes = encodeModel(withHat(await dress(look), character.hat))
    writeFileSync(path.join(out, 'models', `${slug}.bin`), bytes)
    const entry = { name: member.name, model: slug }
    console.log(`${member.name}: wearing ${look.worn.map((i) => i.name).join(', ') || 'nothing'}, ${kb(bytes)}`)

    // A second model for each animation they play that changes what's in their hands: the ones
    // `variants` names, or every one without it.
    const variants = [...handOverrides].filter(([key]) => character.variants?.includes(key) ?? true)
    for (const [key, hands] of variants) {
        let worn = look.worn
        for (const [slot, value] of hands) worn = replaceSlot(worn, slot, handItem(value))
        // Nothing changes in their hands (they hold nothing, and it puts nothing there): no second model.
        if (worn.length === look.worn.length && worn.every((item) => look.worn.includes(item))) continue
        const variant = `${slug}.${key}`
        const variantBytes = encodeModel(withHat(await dress({ ...look, worn }), character.hat))
        writeFileSync(path.join(out, 'models', `${variant}.bin`), variantBytes)
        entry.variants = { ...entry.variants, [key]: variant }
        console.log(`  ${key}: holding ${worn.map((i) => i.name).join(', ')}, ${kb(variantBytes)}`)
    }
    index.characters[slug] = entry
}

// Every member tea-hub has a look for, as they are, by name: the cannon's gunner is one of the
// firing team. A look that can't be built is left out, so that member falls back to a deckhand.
index.members = {}
if (config.members) {
    mkdirSync(path.join(out, 'models', 'members'), { recursive: true })
    for (const member of hubMembers) {
        const file = member.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        try {
            const bytes = encodeModel(await dress(lookOf(member)))
            writeFileSync(path.join(out, 'models', 'members', `${file}.bin`), bytes)
            index.members[member.name] = `members/${file}`
            console.log(`member ${member.name}: ${kb(bytes)}`)
        } catch (err) {
            console.warn(`  ! ${member.name}: left out (${err.message})`)
        }
    }
}

// Items are worn items on their own, as a man wears them, by name: Earl Grey's sled, ridden by
// drawing it over him in the same pose (he's an NPC, not a member to dress).
index.items = {}
for (const [key, name] of Object.entries(config.items ?? {})) {
    const item = wornItem(name, false)
    const bytes = encodeModel(await dress({ female: false, worn: [item], kits: [], colors: [0, 0, 0, 0, 0] }))
    writeFileSync(path.join(out, 'models', `item-${key}.bin`), bytes)
    index.items[key] = { model: `item-${key}` }
    console.log(`item ${key} (${item.name}, item ${item.id}): ${kb(bytes)}`)
}

// Props are objects from the game world (locs), like the parts of a dwarf multicannon. Animations
// that move a prop are exported with them, on the prop's own skeleton.
index.props = {}
for (const [key, id] of Object.entries(config.props ?? {})) {
    const def = await cache.getDef(IndexType.CONFIGS, ConfigType.OBJECT, id)
    if (!def?.objectModels?.length) throw new Error(`${key}: object ${id} has no model`)
    const model = emptyModel()
    for (const modelId of def.objectModels) await addPart(model, modelId, recolorOf(def))
    const modelName = `loc-${id}`
    const bytes = encodeModel(model)
    writeFileSync(path.join(out, 'models', `${modelName}.bin`), bytes)
    index.props[key] = { model: modelName }
    console.log(`${key} (object ${id} "${def.name}", models ${def.objectModels.join(', ')}): ${kb(bytes)}`)
}
// NPCs are the game's creatures (the Kraken, its whirlpool): their models merged and recoloured
// like a prop's, with the size the game draws them at. Animations that move them go in
// propAnimations too, on their own skeletons. An NPC is its id, or { id, parts, skeletal }:
// `parts` keeps only those of its models (by position in its list), to leave out the see-through
// shadows newer NPCs carry, and `skeletal` names the newer skeletal (maya) animations that move it
// (the Doom of Mokhaiotl), which export with a skin for the model (see skeletal below).
index.npcs = {}
const skeletalNpcs = []
for (const [key, entry] of Object.entries(config.npcs ?? {})) {
    const id = typeof entry === 'number' ? entry : entry.id
    const def = await cache.getDef(IndexType.CONFIGS, ConfigType.NPC, id)
    if (!def?.models?.length) throw new Error(`${key}: NPC ${id} has no model`)
    const parts = entry.parts ? entry.parts.map((i) => def.models[i]) : def.models
    if (parts.some((modelId) => modelId === undefined)) throw new Error(`${key}: NPC ${id} has no part ${entry.parts}`)
    const model = emptyModel()
    for (const modelId of parts) await addPart(model, modelId, recolorOf(def))
    const modelName = `npc-${id}`
    const bytes = encodeModel(model)
    writeFileSync(path.join(out, 'models', `${modelName}.bin`), bytes)
    // The client scales an NPC's model: x and z by widthScale/128, y by heightScale/128.
    index.npcs[key] = { model: modelName, scale: [def.widthScale ?? 128, def.heightScale ?? 128] }
    console.log(`${key} (NPC ${id} "${def.name}", models ${parts.join(', ')}): ${kb(bytes)}`)
    if (entry.skeletal) skeletalNpcs.push({ key, modelName, parts, animations: entry.skeletal })
}

// Skeletal (maya) animations move a model's vertices by bones, each vertex by a weighted mix of a
// few, rather than by the groups a classic skeleton moves. They're baked here to each bone's
// skinning matrix per frame, as osrscachereader's loadMayaAnimation works them out, and the
// browser blends them per vertex (src/characters/skin.ts). Every other client tick is kept, and
// the browser blends between them. Each also lists the sounds the game plays on its frames.
const SKELETAL_STEP = 2
index.skeletal = {}
mkdirSync(path.join(out, 'skeletal'), { recursive: true })
for (const npc of skeletalNpcs) {
    const skin = []
    for (const modelId of npc.parts) {
        const def = (await cache.getFile(IndexType.MODELS, modelId)).def
        for (let v = 0; v < def.vertexCount; v++) {
            const bones = def.animayaGroups?.[v] ?? []
            skin.push(bones.map((bone, i) => [bone, def.animayaScales[v][i]]))
        }
    }
    const skinBytes = encodeSkin(skin)
    writeFileSync(path.join(out, 'models', `${npc.modelName}.skin.bin`), skinBytes)
    index.npcs[npc.key].skin = npc.modelName
    console.log(`${npc.key} skin: ${kb(skinBytes)}`)

    for (const [key, id] of Object.entries(npc.animations)) {
        const seq = (await cache.getFile(IndexType.CONFIGS.id, ConfigType.SEQUENCE.id, id)).def
        if (!(seq.animMayaID > 0)) throw new Error(`${key} (${id}) isn't a skeletal animation`)
        const keyframes = (await cache.getAllFiles(IndexType.KEYFRAMES.id, seq.animMayaID >> 16, { isAnimaya: true }))[0].def
        const bones = keyframes.framemap.animayaSkeleton.getAllBones()
        const used = Math.max(...skin.flat().map(([bone]) => bone))
        if (used >= bones.length) throw new Error(`${key} (${id}) has ${bones.length} bones; the skin uses ${used}`)
        const length = seq.animMayaEnd
        const frames = []
        for (let at = 0; at < length; at += SKELETAL_STEP) {
            // The last frame is kept as it is, so an animation ends where the game's does.
            const frame = Math.min(at, length - 1)
            bones.forEach((bone, i) => keyframes.method727(frame, bone, i, keyframes.field1257))
            frames.push(bones.map((bone) => [...bone.method687(keyframes.field1257).matrixVals]))
        }
        const bytes = encodeSkeletal(frames, bones.length, SKELETAL_STEP)
        writeFileSync(path.join(out, 'skeletal', `${id}.bin`), bytes)
        // The sounds on its frames, by client tick, as the game plays them.
        const sounds = (seq.frameSounds ?? []).flatMap((sound, tick) => (sound ? [[tick, sound.id]] : []))
        index.skeletal[key] = { id, ticks: length, sounds }
        console.log(`${key} (skeletal ${id}, ${bones.length} bones, ${frames.length} frames): ${kb(bytes)}`)
    }
}
for (const [key, id] of Object.entries(config.propAnimations ?? {})) {
    index.animations[key] = await exportAnimation(id)
}

const spotanims = (await cache.getAllFiles(IndexType.CONFIGS.id, ConfigType.SPOTANIM.id)) ?? []
// A spotanim is its id, or { id, recolor: { "<game colour>": <colour> } } to change some of its
// colours (16-bit HSL) on top of the game's own recolour: a teleport's swirl, say, which the game
// draws textured and which reads too pale as flat colour.
for (const [key, entry] of Object.entries(config.spotanims)) {
    const id = typeof entry === 'number' ? entry : entry.id
    const ours = typeof entry === 'number' ? {} : (entry.recolor ?? {})
    const file = spotanims[id]
    if (!file) throw new Error(`${key}: no spotanim ${id}`)
    const def = new SpotAnimLoader().load(file.content, id)
    if (def.modelId === undefined) throw new Error(`${key}: spotanim ${id} has no model`)
    const model = emptyModel()
    await addPart(model, def.modelId, recolorOf(def))
    const swaps = Object.entries(ours).map(([from, to]) => [Number(from), to])
    for (const [from, to] of swaps) {
        if (!model.colors.includes(from)) throw new Error(`${key}: spotanim ${id} has no colour ${from}`)
        model.colors = model.colors.map((c) => (c === from ? to : c))
    }
    const modelName = swaps.length ? `spot-${id}-${key}` : `spot-${id}`
    const bytes = encodeModel(model)
    writeFileSync(path.join(out, 'models', `${modelName}.bin`), bytes)
    index.effects[key] = {
        model: modelName,
        animation: def.animationId >= 0 ? await exportAnimation(def.animationId) : null,
        // The client scales a spotanim after posing it: x and z by resizeX/128, y by resizeY/128.
        scale: [def.resizeX ?? 128, def.resizeY ?? 128],
    }
    console.log(`${key} (spotanim ${id}, model ${def.modelId}): ${kb(bytes)}`)
}

// Sprites are the game's interface images, like the hit splat a player takes damage under. Each is
// written as a PNG at the game's own size, the first frame of its sprite group.
mkdirSync(path.join(out, 'sprites'), { recursive: true })
for (const [key, id] of Object.entries(config.sprites ?? {})) {
    const sprite = (await cache.getDef(IndexType.SPRITES, id))?.sprites?.[0]
    if (!sprite?.width) throw new Error(`${key}: no sprite ${id}`)
    const bytes = encodePng(sprite)
    writeFileSync(path.join(out, 'sprites', `${key}.png`), bytes)
    console.log(`${key} (sprite ${id}, ${sprite.width}x${sprite.height}): ${kb(bytes)}`)
}

writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 2) + '\n')
console.log(`wrote ${path.relative(repoRoot, out)}`)
process.exit(0)
