// Karya service worker: cache-first app shell, network-only API and login. Never caches API responses, redirects or audio.
// Bump VERSION together with the ?v= on every script tag in index.html (scripts/embed.mjs checks this).
const VERSION='10',CACHE='karya-v'+VERSION,EXTRA=['/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png']
const shell=p=>p==='/'||p==='/index.html'||p!=='/sw.js'&&/^\/[\w.-]+\.(js|webmanifest|svg|png)$/.test(p)
const good=r=>!!r&&r.ok&&r.type==='basic'&&!r.redirected&&new URL(r.url||'https://x/').pathname!=='/login'
async function put(cache,key,res){if(good(res))await cache.put(key,res.clone());return res}
const signin=()=>self.clients.matchAll({type:'window'}).then(cs=>cs.forEach(c=>c.postMessage({type:'signin'})))
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil((async()=>{
  const cache=await caches.open(CACHE),home=await fetch('/',{cache:'no-store'}).catch(()=>null)
  if(!good(home))return
  const html=await home.clone().text()
  await cache.put('/',home)
  await Promise.all([...[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>'/'+m[1]),...EXTRA].map(u=>fetch(u).then(r=>put(cache,u,r)).catch(()=>{})))
})())})
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('karya-')&&k!==CACHE)await caches.delete(k)
  await self.clients.claim()
})()))
// Cached page opens instantly; the network copy refreshes the cache. A redirect means the session expired: tell the page, cache nothing.
async function page(e){
  const cache=await caches.open(CACHE),hit=await cache.match('/'),net=fetch(e.request).then(res=>{
    if(res.type==='opaqueredirect'||res.redirected){if(hit)signin();return res}
    return put(cache,'/',res)
  })
  if(!hit)return net
  e.waitUntil(net.catch(()=>{}))
  return hit
}
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url)
  if(r.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/')||/^\/(login|logout|connect)\b/.test(u.pathname)||!shell(u.pathname))return
  if(r.mode==='navigate')return u.pathname==='/'||u.pathname==='/index.html'?e.respondWith(page(e)):undefined
  e.respondWith(caches.open(CACHE).then(async c=>await c.match(r)||put(c,r,await fetch(r))))
})
