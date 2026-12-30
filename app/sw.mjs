import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const paths = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== 'sw.js' && !f.name.endsWith('.zip'))
  .map((f) => (f.parentPath + '/' + f.name).slice(4))
  .sort()
const version = createHash('sha256')
for (const url of paths) version.update(url).update(readFileSync('dist' + url))
writeFileSync(
  'dist/sw.js',
  `
const name='pocket-cache-${version.digest('hex').slice(0, 12)}', files=${JSON.stringify(paths)}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(name)
 await Promise.all(files.map(async path=>{
 const r=await fetch(path,{cache:'reload'})
 if(!r.ok||r.redirected||(!path.endsWith('.html')&&r.headers.get('content-type')?.includes('text/html')))throw new Error('cache unavailable')
 await c.put(path,r)
 }))
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('pocket-cache-')&&key!==name) await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==location.origin)return
 const path=u.pathname==='/'?'/index.html':u.pathname
 if(files.includes(path))e.respondWith(caches.open(name).then(c=>c.match(path)).then(hit=>hit||fetch(e.request)))
})
`,
)
