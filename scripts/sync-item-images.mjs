// Scans the backend's task config for every task icon URL ("icon" in v2's
// challenges.json, "image" in v1's tasks), plus the wiki image of every item
// and pet a task's criterion names (shown in the task's hover card), and
// downloads any we don't already have locally into public/images/items/.
// Also mirrors the frontend's own item icons (FRONTEND_ICONS below).
// Re-run this whenever tasks change.
//
// The site looks an image up by the item's in-game name, but the wiki doesn't
// always keep the icon under that name: some are redirects (Brimstone key is
// "Brimstone key 1.png"), which /images/ URLs don't follow, and some pages are
// capitalised differently ("Blood Moon helm"). When the direct download fails
// we ask the wiki's API for the real file and save it under the name the site
// asks for, so those icons only work from this local mirror.
//
// It then lists every mirrored file in src/assets/itemImages.json, which the
// site uses to find an image whatever capitals its name comes with.
//
// Usage: node scripts/sync-item-images.mjs [--backend <path to tea-battleships-bingo-be>]
//        node scripts/sync-item-images.mjs --manifest-only   (just rewrite the list)

import { readdir, readFile, writeFile, mkdir, access } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const outDir = path.join(repoRoot, 'public', 'images', 'items')

function parseArgs(argv) {
    const args = { backend: path.resolve(repoRoot, '..', 'tea-battleships-bingo-be') }
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--backend' && argv[i + 1]) args.backend = path.resolve(argv[i + 1])
    }
    return args
}

async function findJsonFiles(dir) {
    let entries
    try {
        entries = await readdir(dir, { withFileTypes: true })
    } catch {
        return []
    }
    const files = []
    for (const entry of entries) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
            files.push(...(await findJsonFiles(full)))
        } else if (entry.isFile() && entry.name.endsWith('.json')) {
            files.push(full)
        }
    }
    return files
}

/** Recursively collect every string value found under a key named "icon" or "image". */
function collectImageUrls(node, out) {
    if (Array.isArray(node)) {
        for (const item of node) collectImageUrls(item, out)
    } else if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
            // Only URLs: game.json's ship "image" fields are file names of art shipped here.
            if ((key === 'icon' || key === 'image') && typeof value === 'string' && /^https?:\/\//.test(value)) {
                out.add(value)
            } else {
                collectImageUrls(value, out)
            }
        }
    }
}

/**
 * Wiki image URLs for the items and pets a criterion names. Mirrors the site's
 * wikiImageUrl(): the name with spaces as underscores. Some names have no wiki
 * file under that exact spelling; those just fail and the site hides them.
 */
function collectCriterionImages(node, out, inCriterion = false) {
    if (Array.isArray(node)) {
        for (const item of node) collectCriterionImages(item, out, inCriterion)
    } else if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
            const inside = inCriterion || key === 'criterion'
            if (inside && (key === 'items' || key === 'pets') && Array.isArray(value)) {
                for (const v of value) {
                    const name = typeof v === 'string' ? v : v && typeof v.name === 'string' ? v.name : null
                    if (name) out.add(wikiImageUrl(name))
                }
            }
            collectCriterionImages(value, out, inside)
        }
    }
}

function wikiImageUrl(name) {
    return `https://oldschool.runescape.wiki/images/${encodeURIComponent(name.trim().replace(/ /g, '_'))}.png`
}

// Icons the frontend picks itself, by wiki name: the Port Sarim items
// (ITEM_INFO in src/utils/portSarim.ts), the gold coins and the tour's cannon (TourProps.vue). Keep in step.
const FRONTEND_ICONS = [
    'Sextant',
    'Elemental shield',
    'Barrel',
    'Gunpowder',
    'Snow goggles & hat',
    'Pirate hat',
    'Pieces of eight',
    'Snow globe',
    'Rotten tomato',
    'Rope',
    'Ice Barrage',
    'Coins 10000',
    'Dwarf multicannon',
]

const WIKI_API = 'https://oldschool.runescape.wiki/api.php'
const USER_AGENT = 'tea-battleships-bingo-fe/1.0 (fan Discord bingo bot asset sync)'

async function wikiQuery(params) {
    const url = `${WIKI_API}?${new URLSearchParams({ action: 'query', format: 'json', redirects: '1', ...params })}`
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
    if (!res.ok) throw new Error(`wiki API HTTP ${res.status}`)
    return (await res.json()).query ?? {}
}

/** The URL of a wiki file, following file redirects, or null if there is none. */
async function fileUrl(title) {
    const query = await wikiQuery({ titles: `File:${title}`, prop: 'imageinfo', iiprop: 'url' })
    const page = Object.values(query.pages ?? {})[0]
    return page?.imageinfo?.[0]?.url ?? null
}

/**
 * Where the wiki really keeps the image for this file name: the file itself
 * behind a redirect, or else the icon named after the item page the name
 * redirects to (in-game "Blood moon helm" is the wiki's "Blood Moon helm").
 */
async function resolveOnWiki(filename) {
    const direct = await fileUrl(filename)
    if (direct) return direct
    const name = filename.replace(/\.png$/i, '').replace(/_/g, ' ')
    const query = await wikiQuery({ titles: name })
    const page = Object.values(query.pages ?? {})[0]
    if (!page || page.missing !== undefined) return null
    if (page.title !== name) {
        const renamed = await fileUrl(`${page.title}.png`)
        if (renamed) return renamed
    }
    return variantUrl(page.title)
}

/**
 * Some pets only have pictures of their forms ("Ikkle Hydra (serpentine)"),
 * which share the plain one's look closely enough for an icon.
 */
async function variantUrl(title) {
    const query = await wikiQuery({ list: 'allimages', aiprefix: `${title.replace(/ /g, '_')}_(`, ailimit: '10' })
    const image = (query.allimages ?? []).find((i) => !/detail|chathead|follower/i.test(i.name))
    return image?.url ?? null
}

async function download(url) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
}

function targetFilename(url) {
    const withoutQuery = url.split('?')[0]
    const encoded = withoutQuery.split('/').pop()
    return decodeURIComponent(encoded)
}

async function fileExists(p) {
    try {
        await access(p)
        return true
    } catch {
        return false
    }
}

/**
 * Lists every mirrored file in src/assets/itemImages.json, so the site can
 * find one whatever capitals a name comes with (src/utils/itemImage.ts).
 */
async function writeManifest() {
    const files = (await readdir(outDir)).filter((f) => !f.startsWith('.')).sort()
    const manifest = path.join(repoRoot, 'src', 'assets', 'itemImages.json')
    await writeFile(manifest, JSON.stringify(files, null, 4) + '\n')
    console.log(`Listed ${files.length} mirrored images in ${path.relative(repoRoot, manifest)}`)
}

if (process.argv.includes('--manifest-only')) {
    await mkdir(outDir, { recursive: true })
    await writeManifest()
    process.exit(0)
}

async function main() {
    const { backend } = parseArgs(process.argv.slice(2))
    const configDir = path.join(backend, 'config')

    if (!(await fileExists(configDir))) {
        console.error(`Can't find a config/ directory at ${configDir}`)
        console.error('Pass --backend <path to the backend repo> if it lives somewhere else.')
        process.exit(1)
    }

    const jsonFiles = await findJsonFiles(configDir)
    const urls = new Set()
    for (const file of jsonFiles) {
        try {
            const parsed = JSON.parse(await readFile(file, 'utf-8'))
            collectImageUrls(parsed, urls)
            collectCriterionImages(parsed, urls)
        } catch (err) {
            console.warn(`Skipping ${file}: ${err.message}`)
        }
    }

    for (const name of FRONTEND_ICONS) urls.add(wikiImageUrl(name))

    console.log(`Scanned ${jsonFiles.length} task config files under ${configDir}`)
    console.log(`Found ${urls.size} unique image URLs`)

    await mkdir(outDir, { recursive: true })

    const byFilename = new Map()
    for (const url of urls) {
        const name = targetFilename(url)
        if (!byFilename.has(name)) byFilename.set(name, url)
    }

    let downloaded = 0
    let alreadyHad = 0
    const failed = []

    for (const [name, url] of byFilename) {
        const dest = path.join(outDir, name)
        if (await fileExists(dest)) {
            alreadyHad++
            continue
        }
        try {
            let buf
            let from = ''
            try {
                buf = await download(url)
            } catch (err) {
                // Only the wiki can tell us where else to look.
                const resolved = url.includes('oldschool.runescape.wiki/images/') ? await resolveOnWiki(name) : null
                if (!resolved) throw err
                buf = await download(resolved)
                from = ` from ${targetFilename(resolved)}`
            }
            await writeFile(dest, buf)
            downloaded++
            console.log(`downloaded ${name}${from} (${buf.length} bytes)`)
        } catch (err) {
            failed.push(`${name}: ${err.message}`)
        }
        await new Promise((r) => setTimeout(r, 150))
    }

    await writeManifest()

    console.log(`\nDone: ${downloaded} downloaded, ${alreadyHad} already had, ${failed.length} failed`)
    if (failed.length) {
        // These show no icon on the site: fix the name in the backend's config,
        // or add the image here by hand under this file name.
        console.log('Failed (no icon on the site):')
        for (const f of failed) console.log(' -', f)
        process.exitCode = 1
    }
}

main()
