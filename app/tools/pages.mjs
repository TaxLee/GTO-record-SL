// Produce a project site from the same sources as npm run build. Run after handoff/check.mjs web.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const repo = process.argv[2] ?? 'GTO-record-SL'
assert.match(repo, /^[A-Za-z0-9][A-Za-z0-9_.-]*$/)
await build({ base: '/' + repo + '/' })

// Keep the delivered report, manifest and historical ZIPs byte-identical in public/.
const manifest = 'dist/manifest.webmanifest'
const data = JSON.parse(readFileSync(manifest, 'utf8'))
data.scope = data.start_url = './'
for (const icon of data.icons) icon.src = icon.src.replace(/^\//, './')
writeFileSync(manifest, JSON.stringify(data))

const report = 'dist/Pocket-Depth-1.7.html'
writeFileSync(report, readFileSync(report, 'utf8').replaceAll('href="/', 'href="./'))
// Hash the final files including the rewritten links.
await import('../sw.mjs')
