// Node 24. Runs the production React bundle in an isolated DOM. No HTTP server,
// real browser profile, service worker or user data is accessed by this test.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { JSDOM, VirtualConsole } = require('jsdom')
const { IDBFactory } = require('fake-indexeddb')
const dist = path.resolve(__dirname, process.env.POCKET_TEST_DIST || '../dist')
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
// jsdom's outside-only eval cannot fetch ES modules. Link the actual Vite
// output in memory for these simulations. Browsers test the original chunks.
const entry = html.match(/src="[^"]*\/(assets\/[^"]+\.js)"/)[1]
const { createRequire } = require('node:module')
const esbuild = createRequire(require.resolve('vite/package.json'))('esbuild')
const bundle = esbuild.buildSync({
  entryPoints: [path.join(dist, entry)], write: false, bundle: true, format: 'iife',
  define: { 'import.meta.url': JSON.stringify('https://pocket.test/' + entry) },
}).outputFiles[0].text

async function openApp(t, factory = new IDBFactory(), draft = {}, setup = () => {}, media = {}) {
  const errors = [],
    dialogs = []
  const vc = new VirtualConsole()
  vc.on('jsdomError', (error) => errors.push(error.cause || error))
  vc.on('error', (...msg) => errors.push(msg.join(' ')))
  const { window: w } = new JSDOM(html, {
    url: 'https://pocket.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
  })
  Object.assign(w, {
    indexedDB: factory,
    // Vite's preload polyfill requests the same already linked JS via fetch.
    async fetch(url) {
      const target = new URL(url, w.location.href)
      assert.equal(target.origin, w.location.origin)
      assert.match(target.pathname, /^\/assets\/[a-zA-Z0-9_.-]+\.js$/)
      return new Response(fs.readFileSync(path.join(dist, target.pathname)))
    },
    scrollTo() {},
    structuredClone,
    confirm(msg) {
      dialogs.push(msg)
      return true
    },
  })
  for (const [k, v] of Object.entries(draft)) w.localStorage.setItem(k, v)
  const all = (css) => [...w.document.querySelectorAll(css)].filter((el) => !el.closest('[hidden]'))
  const one = (css, i = 0) => {
    const el = all(css)[i]
    assert.ok(el, 'Missing ' + css + ' on ' + all('main')[0]?.textContent)
    return el
  }
  const text = () => one('main').textContent
  const btn = (label) => {
    const el = all('button').find((b) =>
      label instanceof RegExp
        ? label.test(b.textContent)
        : b.textContent.trim() === label || b.getAttribute('aria-label') === label,
    )
    assert.ok(el, 'Missing ' + label + ' on ' + text())
    return el
  }
  async function tick() {
    await delay(30)
    for (let i = 0; i < 50 && all('[data-loading-page]').length; i++) await delay(10)
    if (errors.length) throw errors[0]
    assert.equal(all('.fail').length, 0, 'IndexedDB transaction failed')
  }
  async function click(label) {
    const el = typeof label === 'object' && label.nodeType ? label : btn(label)
    assert.ok(!el.disabled, 'Disabled control ' + el.textContent)
    el.click()
    await tick()
    // React can render the new question before Web Locks or the fallback IDB
    // transaction completes. Wait for an interactive page or a recovery prompt.
    const pending = () => all('main[inert]').length ||
      (all('main [inert]').length && !all('main [role="alert"]').length)
    for (let i = 0; i < 100 && pending(); i++) await tick()
    assert.ok(!pending(), 'Timed out waiting for the save to finish')
  }
  async function input(css, value, index) {
    const el = one(css, index)
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set
    setter.call(el, String(value))
    el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    await tick()
  }
  async function data() {
    const request = (r) =>
      new Promise((resolve, reject) => {
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
    const db = await request(factory.open('pocket-log', 1))
    const snapshot = await request(db.transaction('ledger').objectStore('ledger').get('main'))
    db.close()
    return snapshot?.data || { sessions: [], templates: [] }
  }
  t.after(() => {
    w.close()
    assert.deepEqual(errors, [])
  })
  setup(w)
  const appearance = new w.EventTarget()
  appearance.matches = !!media.dark
  const motion = new w.EventTarget()
  motion.matches = !!media.reduce
  const compact = new w.EventTarget()
  compact.matches = !!media.compact
  w.matchMedia = (q) => q.includes('color-scheme') ? appearance : q.includes('reduced-motion') ? motion : compact
  const boot = w.document.querySelector('head script:not([src])')
  if (boot) w.eval(boot.textContent)
  const initialTheme = w.document.documentElement.dataset.theme
  w.eval(bundle)
  for (let i = 0; i < 100 && !all('.quick').length; i++) await tick()
  one('.quick')
  return { one, all, input, text, btn, click, data, dialogs, w, tick, appearance, initialTheme }
}

module.exports = { openApp, dist }
