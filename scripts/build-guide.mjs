// Builds Earl Grey, the tour's guide, into public/guide/: Tweetea's guide (the NPC Sir Pear Visor)
// in a Santa hat, plus the animations the tour plays. Needs no game cache: it reads the model parts
// and animations tea-tweetea-fe's export hosts (tools/characters there), whose files use the same
// layouts as scripts/export-characters.mjs, and merges the parts the way the client does.
//
// It writes its own folder because export-characters.mjs replaces public/characters/ wholesale.
//
// Usage: node scripts/build-guide.mjs [--assets <base URL>]
//
//   index.json             { model, variants: { key: model }, animations: { key: { id, framemap, ticks } } }
//   earl-grey.bin          the merged model (see src/characters/files.ts, decodeModel)
//   earl-grey.sip.bin      him holding a cup of tea, for his sip (the game's drinking emote)
//   framemaps/0.bin        the player skeleton
//   anims/<id>.bin         one per animation

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '..', 'public', 'guide')
const argAt = process.argv.indexOf('--assets')
const ASSETS = (argAt > 0 ? process.argv[argAt + 1] : 'https://api.tea-osrs.com/osrs').replace(/\/$/, '')

/** Sir Pear Visor, as in Tweetea. */
const NPC = 12122
import { headOf, santaHat } from './santa-hat.mjs'

/** The tour's gestures (OSRS emotes) and his idle, walk and run. */
const ANIMATIONS = {
    idle: 808,
    walk: 819,
    run: 824,
    wave: 863,
    beckon: 864,
    think: 857,
    nod: 855,
    clap: 865,
    bow: 858,
    cheer: 862,
    laugh: 861,
}

/**
 * His sip: the game's drinking emote, which the host doesn't have, so it comes from the site's own
 * export (public/characters, scripts/export-characters.mjs, as "tea-sip").
 */
const SIP = 3703
/** The cup of tea the emote puts in his right hand: the Porcelain cup (item 7732), as the game colours it. */
const CUP = { model: 12853, recolor: [6701, 82, 6589, 99] }

async function get(file) {
    const res = await fetch(`${ASSETS}/${file}`)
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
    return new Uint8Array(await res.arrayBuffer())
}

/** A model part in the hosted layout: the same as a merged model, without alpha groups. */
function readPart(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let at = 0
    const u8 = () => v.getUint8(at++)
    const u16 = () => ((at += 2), v.getUint16(at - 2, true))
    const i16 = () => ((at += 2), v.getInt16(at - 2, true))
    const vertexCount = u16()
    const faceCount = u16()
    const flags = u8()
    u8()
    const positions = Array.from({ length: vertexCount * 3 }, i16)
    const labels = Array.from({ length: vertexCount }, u8)
    const faces = Array.from({ length: faceCount * 3 }, u16)
    const colors = Array.from({ length: faceCount }, u16)
    const alphas = flags & 1 ? Array.from({ length: faceCount }, u8) : null
    return { vertexCount, faceCount, positions, labels, faces, colors, alphas }
}

/** Parts merged into one model, each part's colours swapped by its own `recolor` pairs. */
function merge(parts) {
    const vertexCount = parts.reduce((n, p) => n + p.model.vertexCount, 0)
    const faceCount = parts.reduce((n, p) => n + p.model.faceCount, 0)
    const withAlpha = parts.some((p) => p.model.alphas)
    const bytes = new DataView(new ArrayBuffer(6 + vertexCount * 7 + faceCount * (8 + (withAlpha ? 1 : 0))))
    let at = 0
    const u8 = (x) => bytes.setUint8(at++, x)
    const u16 = (x) => (bytes.setUint16(at, x, true), (at += 2))
    const i16 = (x) => (bytes.setInt16(at, x, true), (at += 2))
    u16(vertexCount)
    u16(faceCount)
    u8(withAlpha ? 1 : 0)
    u8(0)
    for (const p of parts) p.model.positions.forEach(i16)
    for (const p of parts) p.model.labels.forEach(u8)
    let offset = 0
    for (const p of parts) {
        for (const index of p.model.faces) u16(index + offset)
        offset += p.model.vertexCount
    }
    for (const { model, recolor } of parts) {
        for (const color of model.colors) {
            const swap = recolor.findIndex((from, i) => i % 2 === 0 && from === color)
            u16(swap >= 0 ? recolor[swap + 1] : color)
        }
    }
    if (withAlpha) for (const p of parts) for (let f = 0; f < p.model.faceCount; f++) u8(p.model.alphas?.[f] ?? 0)
    return new Uint8Array(bytes.buffer)
}

/** An animation's skeleton and length, read from its header and frames. */
function describe(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const framemap = v.getUint16(0, true)
    let at = 4
    let ticks = 0
    for (let frames = v.getUint16(2, true); frames > 0; frames--) {
        ticks += v.getUint16(at, true)
        at += 4 + v.getUint16(at + 2, true) * 8
    }
    return { framemap, ticks }
}

const index = JSON.parse(new TextDecoder().decode(await get('index.json')))
const npc = index.npcs.find((n) => n.id === NPC)
if (!npc) throw new Error(`NPC ${NPC} is not in ${ASSETS}/index.json`)

const parts = await Promise.all([
    ...npc.models.map(async (id) => ({ model: readPart(await get(`models/${id}.bin`)), recolor: npc.recolor ?? [] })),
    Promise.resolve({ model: santaHat(), recolor: [] }),
])

rmSync(out, { recursive: true, force: true })
mkdirSync(path.join(out, 'anims'), { recursive: true })
mkdirSync(path.join(out, 'framemaps'), { recursive: true })
writeFileSync(path.join(out, 'earl-grey.bin'), merge(parts))
const cup = { model: readPart(await get(`models/${CUP.model}.bin`)), recolor: CUP.recolor }
writeFileSync(path.join(out, 'earl-grey.sip.bin'), merge([...parts, cup]))

const animations = {}
const skeletons = new Set()
for (const [key, id] of Object.entries(ANIMATIONS)) {
    const bytes = await get(`anims/${id}.bin`)
    writeFileSync(path.join(out, 'anims', `${id}.bin`), bytes)
    animations[key] = { id, ...describe(bytes) }
    skeletons.add(animations[key].framemap)
}
const sip = readFileSync(path.resolve(here, '..', 'public', 'characters', 'anims', `${SIP}.bin`))
writeFileSync(path.join(out, 'anims', `${SIP}.bin`), sip)
animations.sip = { id: SIP, ...describe(new Uint8Array(sip)) }
skeletons.add(animations.sip.framemap)
for (const id of skeletons) writeFileSync(path.join(out, 'framemaps', `${id}.bin`), await get(`framemaps/${id}.bin`))

writeFileSync(
    path.join(out, 'index.json'),
    JSON.stringify({ revision: index.revision, model: 'earl-grey', variants: { sip: 'earl-grey.sip' }, animations }, null, 2) + '\n',
)
console.log(`public/guide: Earl Grey (${parts.length} parts), ${Object.keys(animations).length} animations`)
