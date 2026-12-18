// Karya service worker: cache-first app shell, network-only API and login. Never caches API responses, redirects or audio.
// VERSION and the ?v= tags in index.html must match in source; the deployed build replaces both with a content hash (scripts/embed.mjs).
const VERSION='10',CACHE='karya-v'+VERSION,EXTRA=['/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png']
const shell=p=>p==='/'||p==='/index.html'||p!=='/sw.js'&&/^\/[\w.-]+\.(js|webmanifest|svg|png)$/.test(p)
const good=r=>!!r&&r.ok&&r.type==='basic'&&!r.redirected&&new URL(r.url||'https://x/').pathname!=='/login'
async function put(cache,key,res){if(good(res))await cache.put(key,res.clone());return res}
const signin=()=>self.clients.matchAll({type:'window'}).then(cs=>cs.forEach(c=>c.postMessage({type:'signin'})))
// All or nothing: if the page or any shell file cannot be fetched, installation fails and the running version keeps its complete cache
// (activate would otherwise delete it and leave a broken offline start). The browser retries the update later.
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil((async()=>{
  // Read every body as soon as it arrives: holding many unread responses stalled the install forever (it never left "installing").
  const load=async(u,init)=>{const r=await fetch(u,init);if(!good(r))throw Error('Shell file unavailable: '+u);return [u,new Response(await r.arrayBuffer(),{status:r.status,headers:r.headers})]}
  const home=await load('/',{cache:'no-store'})
  const html=await home[1].clone().text()
  const got=[home]
  for(const u of [...[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>'/'+m[1]),...EXTRA])got.push(await load(u,{cache:'no-cache'}))
  const cache=await caches.open(CACHE)
  for(const [u,r] of got)await cache.put(u,r)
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
// Web Share Target (manifest share_target): WhatsApp and other apps POST audio, chat exports or text to /share.
// The files wait in the INBOX cache (not named karya-*, so activate never deletes it) until the page imports them.
const INBOX='share-inbox'
async function shared(e){
  const form=await e.request.formData(),box=await caches.open(INBOX)
  for(const k of await box.keys())await box.delete(k)
  let n=0
  for(const f of form.getAll('audio'))if(f&&typeof f==='object'&&f.size)await box.put('/share/file/'+(n++),new Response(f,{headers:{'content-type':f.type||'application/octet-stream','x-name':encodeURIComponent(f.name||'shared')}}))
  const text=['title','text','url'].map(k=>form.get(k)).filter(x=>typeof x==='string'&&x.trim()).join('\n')
  if(text)await box.put('/share/text',new Response(text,{headers:{'content-type':'text/plain;charset=utf-8'}}))
  return Response.redirect('/?action=share',303)
}
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url)
  if(r.method==='POST'&&u.origin===location.origin&&u.pathname==='/share')return e.respondWith(shared(e).catch(()=>Response.redirect('/?action=share&error=1',303)))
  if(r.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/')||/^\/(login|logout|connect)\b/.test(u.pathname)||!shell(u.pathname))return
  if(r.mode==='navigate')return u.pathname==='/'||u.pathname==='/index.html'?e.respondWith(page(e)):undefined
  e.respondWith(caches.open(CACHE).then(async c=>await c.match(r)||put(c,r,await fetch(r))))
})
