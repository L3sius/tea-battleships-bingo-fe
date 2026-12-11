// Writes docs/earl-grey-script.md from src/tour/script.ts: Earl Grey's lines for recording his
// voice (ElevenLabs), one paragraph per chatbox line, in the order the tour plays them.
// Usage: node scripts/write-tour-script.mjs
import { buildSync } from 'esbuild'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { outputFiles } = buildSync({
    entryPoints: [path.join(root, 'src/tour/script.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    alias: { '@': path.join(root, 'src') },
})
const { TOUR } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))

const lines = TOUR.flatMap((c) => c.lines.map((l, i) => ({ id: `${c.id}-${i + 1}`, chapter: c.title, text: l.text })))
const words = lines.reduce((n, l) => n + l.text.split(/\s+/).length, 0)

const out = [
    '# Earl Grey’s script',
    '',
    'The voice of the tour (“How to play”). Generated from `src/tour/script.ts` by',
    '`node scripts/write-tour-script.mjs`: change the lines there, never here.',
    '',
    `${lines.length} lines, ${words} words: about ${Math.round(words / 150)} minutes spoken.`,
    '',
    '## Voice',
    '',
    '- An old English gentleman: warm, grand and a little theatrical, like a jolly lord of the manor',
    '  telling a winter tale by the fire. Smiling, never rushed.',
    '- A short pause between lines: each line is its own chatbox, and the recording is cut at the pauses.',
    '- Read everything exactly as written, punctuation included, so each clip matches its chatbox.',
    '',
    '## Paste into ElevenLabs',
    '',
    'One take of the whole script, in order:',
    '',
    '```text',
    lines.map((l) => l.text).join('\n\n'),
    '```',
    '',
    '## Line by line',
    '',
    'For re-recording one line. The id is the clip\'s name.',
    '',
    ...TOUR.flatMap((c) => [
        `### ${c.title}`,
        '',
        ...c.lines.map((l, i) => `${i + 1}. \`${c.id}-${i + 1}\`: ${l.text}`),
        '',
    ]),
]
writeFileSync(path.join(root, 'docs/earl-grey-script.md'), out.join('\n'))
console.log(`docs/earl-grey-script.md: ${lines.length} lines, ${words} words`)
