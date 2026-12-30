// Offline simulation of the root Netlify site or a project Pages site.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const root = new URL('../app/dist/', import.meta.url)
const netlify = process.argv[2] === '--root'
const base = netlify ? '/' : '/' + (process.argv[2] ?? 'GTO-record-SL') + '/'
const origin = 'https://pages.test'
const scope = origin + base
const read = path => readFileSync(new URL(path, root), 'utf8')
const paths = readdirSync(root, { recursive: true })
  .filter(x => statSync(new URL(x, root)).isFile())
  .map(x => base + x)
const check = path => {
  const url = new URL(path, scope)
  assert.equal(url.origin, origin)
  assert.ok(paths.includes(url.pathname === base ? base + 'index.html' : url.pathname), path)
}
for (const page of ['index.html', 'Pocket-Depth-1.7.html']) {
  for (const [, link] of read(page).matchAll(/(?:src|href)="([^"]+)"/g)) check(link)
}
const manifest = JSON.parse(read('manifest.webmanifest'))
for (const key of ['scope', 'start_url']) assert.equal(new URL(manifest[key], scope).href, scope)
for (const icon of manifest.icons) check(icon.src)
const js = paths.filter(x => x.endsWith('.js') && !x.endsWith('/sw.js'))
  .map(path => read(path.slice(base.length))).join('\n')
// The brand and home chart are now inline SVGs. The favicon is linked from HTML.
assert.ok(read('index.html').includes('href="' + base + 'spade.svg"'))
for (const file of ['sw.js','flop.json','turn.json','Pocket-Depth-1.7.html',
  ...paths.filter(x => x.endsWith('.zip') && !x.endsWith('-1.3.zip')).map(x => x.slice(base.length))]) {
  assert.ok(js.includes('./' + file), file)
  check('./' + file)
}
assert.ok(paths.some(x => x.includes('/assets/treeWorker-') && js.includes(x)))

const handlers = {}, cached = new Map(), deleted = []
let skipCount = 0, missing = ''
const foreign = ['pocket-pages-other-previous', 'other-app']
if (!netlify) foreign.push('pocket-cache-previous')
const stale = netlify ? 'pocket-cache-old' : 'pocket-pages-' + encodeURIComponent(base) + '-old'
const cache = {
  put: async (path, response) => cached.set(path, response),
  match: async path => cached.get(path),
}
const self = {
  registration: { scope },
  addEventListener: (name, fn) => { handlers[name] = fn },
  skipWaiting() { skipCount++ }, clients: { claim() {} },
}
runInNewContext(read('sw.js'), {
  self, location: { origin }, URL, Response,
  caches: { open: async () => cache, keys: async () => [...foreign, stale], delete: async key => deleted.push(key) },
  fetch: async path => {
    assert.ok(paths.includes(path), path)
    if (path === missing) return new Response('Not found', { status: 404 })
    if (netlify && path === '/Pocket-Depth-1.7.html') {
      return { ok: true, redirected: true, url: origin + '/pocket-depth-1.7',
        headers: { get: () => 'text/html' }, blob: () => new Blob([read(path.slice(1))]) }
    }
    return { path, ok: true, headers: { get: () => path.endsWith('.html') ? 'text/html' : 'application/octet-stream' } }
  },
})
let pending
// A partial upgrade must not take control or retire any working version.
missing = paths.find(x => /\/Decision-.*\.js$/.test(x))
assert.ok(missing)
self.registration.active = {}
handlers.install({ waitUntil: value => { pending = value } })
await assert.rejects(pending, /cache unavailable/)
assert.deepEqual(deleted, [])
assert.equal(skipCount, 0)
missing = ''
handlers.install({ waitUntil: value => { pending = value } })
await pending
assert.equal(skipCount, 0)
delete self.registration.active
for (const phase of ['install', 'activate']) {
  handlers[phase]({ waitUntil: value => { pending = value } })
  await pending
}
assert.equal(skipCount, 1)
assert.deepEqual(deleted, [stale])
assert.deepEqual([...cached.keys()].sort(), paths.filter(x => !x.endsWith('.zip') && x !== base + 'sw.js').sort())
const request = url => {
  let answer
  handlers.fetch({ request: { url, method: 'GET' }, respondWith: result => { answer = result } })
  return answer
}
assert.equal((await request(scope + '#depth')).path, base + 'index.html')
for (const [path, response] of cached) assert.equal(await request(origin + path), response)
if (netlify) {
  const report = await request(origin + '/pocket-depth-1.7')
  assert.equal(report.redirected, false)
  assert.equal(await report.text(), read('Pocket-Depth-1.7.html'))
} else {
  assert.equal(request(origin + '/'), undefined)
  assert.equal(request(origin + '/flop.json'), undefined)
}
for (const url of [scope + 'Pocket-Solver-1.7.zip', 'https://other.test' + base]) {
  assert.equal(request(url), undefined)
}
console.log(netlify ? 'Netlify OK' : 'Pages OK', base, cached.size, 'pre-cached files, scoped navigation and cache cleanup')
