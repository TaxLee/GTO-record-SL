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
const base=new URL(self.registration.scope).pathname
const prefix=base==='/'?'pocket-cache-':'pocket-pages-'+encodeURIComponent(base)+'-'
const name=prefix+'${version.digest('hex').slice(0, 12)}'
const files=${JSON.stringify(paths)}.map(path=>base+path.slice(1))
// Netlify may redirect the two HTML documents to canonical URLs.
const aliases = {
 '/':'/index.html',
 '/pocket-depth-1.7':'/Pocket-Depth-1.7.html',
 '/pocket-depth-1.7/':'/Pocket-Depth-1.7.html',
 '/pocket-depth-1.7.html':'/Pocket-Depth-1.7.html'
}
const canonical=path=>base==='/' ? aliases[path.toLowerCase()]||path
  : path===base ? base+'index.html' : path
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(name)
 await Promise.all(files.map(async path=>{
 const r=await fetch(path,{cache:'reload'})
 const html=path.endsWith('.html')
 const type=r.headers.get('content-type')||''
 if(!r.ok||html!==type.toLowerCase().includes('text/html'))throw new Error('cache unavailable')
 if(r.redirected){
   const url=new URL(r.url)
   if(!html||url.origin!==location.origin||url.search||canonical(url.pathname)!==path)throw new Error('unexpected cache redirect')
   return c.put(path,new Response(await r.blob(),{headers:{'Content-Type':type}}))
 }
 await c.put(path,r)
 }))
 // Keep the previous worker serving its own lazy chunks until its last tab closes.
 if(!self.registration.active) await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==name) await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==location.origin)return
 const path=canonical(u.pathname)
 if(files.includes(path))e.respondWith(caches.open(name).then(c=>c.match(path)).then(hit=>hit||fetch(e.request)))
})
`,
)
