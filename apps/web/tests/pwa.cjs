const fs=require('fs'),vm=require('vm'),{JSDOM}=require('jsdom'),assert=require('node:assert/strict'),test=require('node:test')
const html=fs.readFileSync('public/index.html','utf8'),tick=(ms=20)=>new Promise(r=>setTimeout(r,ms))
// Same setup as browser.cjs, with a chosen URL and hooks that run before the app scripts.
function app(t,url='https://app.test/',before=()=>{}){
 const w=new JSDOM(html,{url,pretendToBeVisual:true,runScripts:'dangerously'}).window
 t.after(()=>w.close())
 w.scrollTo=()=>{};w.confirm=()=>true
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
 w.HTMLDialogElement.prototype.close=function(){this.open=false}
 w.HTMLElement.prototype.scrollIntoView=()=>{}
 w.URL.createObjectURL=()=>'blob:test';w.URL.revokeObjectURL=()=>{}
 w.AbortController=AbortController;w.File=File;w.Blob=Blob;w.structuredClone=structuredClone
 Object.defineProperty(w.crypto,'subtle',{value:crypto.subtle})
 w.downloads=[];w.HTMLAnchorElement.prototype.click=function(){w.downloads.push({name:this.download,href:this.href})}
 before(w)
 for(const [,name] of html.matchAll(/src="([^"?]+)/g)){const el=w.document.createElement('script');el.textContent=fs.readFileSync('public/'+name,'utf8');w.document.body.append(el)}
 w.files=new Map()
 w.eval('mediaStore=async(id,b)=>b===undefined?files.get(id):files.set(id,b)')
 return w
}
function recorder(w){
 w.mics=0
 Object.defineProperty(w.navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{w.mics++;return {getTracks:()=>[{stop(){}}]}}}})
 w.MediaRecorder=class{constructor(){this.state='inactive';this.mimeType='audio/webm;codecs=opus'}start(){this.state='recording'}pause(){this.state='paused'}resume(){this.state='recording'}stop(){this.state='inactive';this.ondataavailable({data:new Blob(['voice'],{type:this.mimeType})});this.onstop()}}
}
const share=(w,ok)=>{w.shared=[];Object.defineProperty(w.navigator,'canShare',{configurable:true,value:ok?()=>true:undefined});Object.defineProperty(w.navigator,'share',{configurable:true,value:ok?async d=>{w.shared.push(d)}:undefined})}
function seed(w,meetings){w.eval('writeDb({...db,meetings:'+JSON.stringify(meetings)+'});go("Meetings")')}

test('manifest is installable with a record shortcut and real icons',()=>{
 const m=JSON.parse(fs.readFileSync('public/manifest.webmanifest','utf8'))
 assert.equal(m.name,'Karya');assert.equal(m.short_name,'Karya')
 assert.equal(m.start_url,'/?source=app');assert.equal(m.display,'standalone')
 assert.match(m.theme_color,/^#[0-9a-f]{6}$/i);assert.match(m.background_color,/^#[0-9a-f]{6}$/i)
 assert.deepEqual(m.shortcuts.map(s=>[s.name,s.url]),[['Record meeting','/?action=record']])
 for(const size of [192,512]){
  const icon=m.icons.find(i=>i.sizes===size+'x'+size&&i.type==='image/png'&&i.purpose==='any')
  assert(icon&&m.icons.some(i=>i.src===icon.src&&i.purpose==='maskable'))
  const png=fs.readFileSync('public'+icon.src)
  assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size)
 }
 assert.match(fs.readFileSync('public/icon.svg','utf8'),/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
})
test('index links the manifest and every script shares one ?v= matching sw.js',()=>{
 assert.match(html,/<link rel=manifest href="\/manifest.webmanifest" crossorigin=use-credentials>/)
 assert.match(html,/<meta name=theme-color content="#[0-9a-f]{6}">/);assert.match(html,/<link rel=apple-touch-icon href="\/icon-192.png">/)
 const tags=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1])
 assert(tags.length>=10&&tags.every(s=>/^[\w-]+\.js\?v=\d+$/.test(s)&&fs.existsSync('public/'+s.split('?')[0])))
 const v=new Set(tags.map(s=>s.split('?v=')[1]))
 assert.equal(v.size,1)
 assert.match(fs.readFileSync('public/sw.js','utf8'),new RegExp("VERSION='"+[...v][0]+"'"))
})
test('?action=record starts the recorder, clears the flag, then offers Save and Share',async t=>{
 const w=app(t,'https://app.test/?action=record&source=app',w=>{w.localStorage.voiceTerms='yes';w.localStorage.captureMode='Save audio only';recorder(w);share(w,true)})
 await tick()
 assert.equal(w.mics,1)
 assert.equal(w.document.querySelector('#pop h2').textContent,'Recording')
 assert.equal(w.location.search,'?source=app')
 w.eval('rec.stop()')
 await tick()
 const toast=w.document.getElementById('toast')
 assert.match(toast.textContent,/Recording saved/)
 const [save,send]=toast.querySelectorAll('button')
 assert.equal(save.textContent,'Save audio');assert.equal(send.textContent,'Share audio')
 save.click();await tick()
 assert.match(w.downloads[0].name,/^Meeting · \d\d-\d\d( [ap]m)? \d{4}-\d\d-\d\d\.webm$/i)
 send.click();await tick()
 assert.equal(w.shared[0].files[0].type,'audio/webm')
})
test('?action=record without consent shows the existing permission step first',async t=>{
 const w=app(t,'https://app.test/?action=record',recorder)
 await tick()
 assert.equal(w.mics,0)
 assert.equal(w.document.querySelector('#pop h2').textContent,'Before you start')
 w.allowAudio();await tick()
 assert.equal(w.mics,1)
})
test('Save audio downloads "<title> <date>.<ext>" and escapes titles',async t=>{
 const w=app(t)
 share(w,false)
 w.files.set('a',new Blob(['x'],{type:'audio/mp4'}));w.files.set('b',new Blob(['x'],{type:'audio/ogg;codecs=opus'}))
 seed(w,[{id:'a',title:'Weekly: HR/plan',date:'2026-12-16',media:true,text:''},{id:'b',title:'<img src=x onerror=alert(1)>',date:'2026-12-17',media:true,text:''},{id:'c',title:'Notes only',date:'2026-12-17',text:'HR: Send shortlist'}])
 const main=w.document.getElementById('main')
 assert.equal(main.querySelector('img'),null)
 const saves=main.querySelectorAll('button[aria-label="Save audio"]')
 assert.equal(saves.length,2)
 assert.equal(main.querySelector('button[aria-label="Share audio"]'),null)
 saves[0].click();saves[1].click();await tick()
 assert.deepEqual(w.downloads.map(d=>d.name),['Weekly- HR-plan 2026-12-16.m4a','-img src=x onerror=alert(1)- 2026-12-17.ogg'])
 for(const [type,ext] of [['audio/webm;codecs=opus','webm'],['audio/mpeg','mp3'],['audio/wav','wav'],['video/mp4','mp4'],['','webm']])assert.equal(w.audioFile(new Blob(['x'],{type}),{title:'T',date:'2026-12-17'}).name,'T 2026-12-17.'+ext)
 assert.equal(w.audioFile(new File(['x'],'call.amr'),{title:'T',date:'2026-12-17'}).name,'T 2026-12-17.amr')
})
test('Share uses navigator.share with the file when canShare allows it, otherwise only Save shows',async t=>{
 const w=app(t)
 share(w,true)
 w.files.set('a',new Blob(['x'],{type:'audio/mp4'}))
 seed(w,[{id:'a',title:'Sales sync',date:'2026-12-16',media:true,text:''}])
 w.document.querySelector('button[aria-label="Share audio"]').click();await tick()
 const f=w.shared[0].files[0]
 assert.equal(f.name,'Sales sync 2026-12-16.m4a');assert.equal(f.type,'audio/mp4')
 w.meeting('a');await tick()
 const player=[...w.document.querySelectorAll('#player button')].map(b=>b.textContent)
 assert.deepEqual(player,['Save audio','Share'])
 share(w,false);w.meeting('a');await tick()
 assert.deepEqual([...w.document.querySelectorAll('#player button')].map(b=>b.textContent),['Save audio'])
 w.saveAudio();await tick()
 assert.equal(w.downloads.at(-1).name,'Sales sync 2026-12-16.m4a')
 w.go('Meetings')
 assert.equal(w.document.querySelector('button[aria-label="Share audio"]'),null)
})
test('service worker registers only on https, not on loopback or http',async t=>{
 const reg=url=>{const calls=[];app(t,url,w=>Object.defineProperty(w.navigator,'serviceWorker',{value:{register:async u=>{calls.push(u)},addEventListener(){}}}));return calls}
 assert.deepEqual(reg('https://karya.example/'),['/sw.js'])
 assert.deepEqual(reg('http://127.0.0.1:4173/'),[])
 assert.deepEqual(reg('https://localhost/'),[])
 assert.equal(app(t).eval('typeof navigator.serviceWorker'),'undefined')
})
test('service worker never caches /api/, login redirects or audio, and caches the versioned shell',async()=>{
 const src=fs.readFileSync('public/sw.js','utf8'),on={},puts=[],msgs=[],fetched=[],store=new Map()
 const res=(url,o={})=>({ok:true,status:200,type:'basic',redirected:false,url,clone(){return this},text:async()=>html,arrayBuffer:async()=>new TextEncoder().encode(html).buffer,headers:{},...o})
 let next=url=>res(url)
 const cache={match:async r=>store.get(typeof r==='string'?r:new URL(r.url).pathname+new URL(r.url).search),put:async(k,r)=>{const key=typeof k==='string'?k:new URL(k.url).pathname+new URL(k.url).search;puts.push(key);store.set(key,r)}}
 const self={addEventListener:(n,f)=>on[n]=f,skipWaiting(){},clients:{claim:async()=>{},matchAll:async()=>[{postMessage:m=>msgs.push(m)}]}}
 vm.runInNewContext(src,{self,URL,Response:class{constructor(b,i){Object.assign(this,{ok:true,type:'basic',redirected:false,status:i.status,headers:i.headers,url:''});this.body=b}clone(){return this}async text(){return new TextDecoder().decode(this.body)}async arrayBuffer(){return this.body}},location:new URL('https://app.test/sw.js'),fetch:async(r,o)=>{const u=typeof r==='string'?new URL(r,'https://app.test').href:r.url;fetched.push(u);return next(u)},caches:{open:async()=>cache,keys:async()=>['karya-v1','other'],delete:async()=>true}})
 const go=async(path,mode='no-cors',method='GET')=>{let p=null;const waits=[];on.fetch({request:{url:'https://app.test'+path,mode,method},respondWith:x=>p=x,waitUntil:x=>waits.push(x)});const out=p&&await p;await Promise.all(waits);return out}
 // Install while signed out: the shell redirects to /login, install fails (the running version keeps its cache), nothing is cached.
 next=url=>res('https://app.test/login',{redirected:true})
 let w=[];on.install({waitUntil:x=>w.push(x)});await assert.rejects(Promise.all(w))
 assert.deepEqual(puts,[])
 // One shell file missing (404) or offline: install fails as a whole, nothing partial is written.
 for(const bad of [url=>url.endsWith('/flow.js?v=10')?res(url,{ok:false,status:404}):res(url),url=>{if(url.includes('icon-512'))throw TypeError('offline');return res(url)}]){
  next=bad;w=[];on.install({waitUntil:x=>w.push(x)});await assert.rejects(Promise.all(w))
  assert.deepEqual(puts,[])
 }
 // Signed in: index, every versioned script, manifest and icons.
 next=url=>res(url);w=[];on.install({waitUntil:x=>w.push(x)});await Promise.all(w)
 const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>'/'+m[1])
 for(const k of ['/',...scripts,'/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png'])assert(puts.includes(k),k)
 puts.length=0;fetched.length=0
 for(const path of ['/api/sync','/api/scribe?ext=webm','/login','/logout','/sw.js','/Karya-CLI.zip','/meeting.webm'])assert.equal(await go(path),null,path)
 assert.equal(await go('/api/sync','cors','POST'),null)
 assert.equal(await go('/login','navigate'),null)
 assert.deepEqual(fetched,[]);assert.deepEqual(puts,[])
 // Cached shell answers navigations instantly; an expired session redirect is passed on, never cached, and the page is told to sign in.
 next=()=>({type:'opaqueredirect',ok:false,status:0,redirected:false,url:'',clone(){return this}})
 const cached=await go('/?action=record','navigate');assert.equal(cached.status,200);assert.match(await cached.text(),/<script src=/)
 assert.deepEqual(puts,[]);assert.equal(JSON.stringify(msgs),'[{"type":"signin"}]')
 store.clear()
 assert.equal((await go('/','navigate')).type,'opaqueredirect')
 assert.deepEqual(puts,[])
 // Uncached script comes from the network and is cached; a followed redirect is not.
 next=url=>res(url);await go('/app.js?v=10');assert.deepEqual(puts,['/app.js?v=10'])
 next=()=>res('https://app.test/login',{redirected:true});await go('/pc.js?v=10');assert.deepEqual(puts,['/app.js?v=10'])
})
test('typeless imported audio gets its MIME type from the extension; long or unsafe titles make a safe file name',t=>{
 const w=app(t)
 for(const [name,type] of [['a.m4a','audio/mp4'],['a.amr','audio/amr'],['a.mp3','audio/mpeg'],['a.wav','audio/wav'],['a.ogg','audio/ogg'],['a.webm','audio/webm'],['a.aac','audio/aac'],['a.opus','audio/ogg'],['a.3gp','audio/3gpp']]){
  const f=w.audioFile(new File(['x'],name),{title:'T',date:'2026-12-17'})
  assert.equal(f.type,type,name);assert.equal(f.name,'T 2026-12-17.'+name.split('.')[1])
 }
 assert.equal(w.audioFile(new File(['x'],'a.m4a',{type:'application/octet-stream'}),{title:'T',date:'2026-12-17'}).type,'audio/mp4')
 assert.equal(w.audioFile(new Blob(['x'],{type:'audio/ogg;codecs=opus'}),{title:'T',date:'2026-12-17'}).type,'audio/ogg')
 const f=w.audioFile(new Blob(['x'],{type:'audio/mp4'}),{title:'A\u0001b\\c/d:e*f?g"h<i>j|k\u007f '+'x'.repeat(200),date:'2026-12-17'})
 assert.match(f.name,/^A-b-c-d-e-f-g-h-i-j-k- x+ 2026-12-17\.m4a$/)
 assert.equal(f.name.length,80+' 2026-12-17.m4a'.length)
 assert.equal(w.audioFile(new Blob(['x']),{title:'???',date:'2026-12-17'}).name,'- 2026-12-17.webm')
})
test('a service worker update reloads the page once, but never during recording, processing or unsaved input',async t=>{
 const open=(controller=true)=>{
  const on={},w=app(t,'https://karya.example/',w=>Object.defineProperty(w.navigator,'serviceWorker',{value:{controller:controller?{}:null,register:async()=>{},addEventListener:(n,f)=>on[n]=f}}))
  w.reloads=0;w.eval('reloadApp=()=>{reloads++}');w.update=()=>on.controllerchange();return w
 }
 let w=open(false);w.update();assert.equal(w.reloads,0,'first install taking control is not an update')
 w=open();w.update();w.update();assert.equal(w.reloads,1,'reloads once')
 w=open();w.eval('active=true');w.update();assert.equal(w.reloads,0)
 const toast=w.document.getElementById('toast');assert.match(toast.textContent,/Update ready/)
 toast.querySelector('button').click();assert.equal(w.reloads,1,'Reload button')
 w=open();w.eval('running=true');w.update();assert.equal(w.reloads,0)
 w=open();w.edit();w.update();assert.equal(w.reloads,1,'an untouched form does not block')
 w=open();w.edit();w.document.getElementById('title').value='Call the venue';w.update()
 assert.equal(w.reloads,0);assert.match(w.document.getElementById('toast').textContent,/Update ready/)
 w=open();w.edit();w.document.getElementById('status').value='Done';w.update();assert.equal(w.reloads,0,'changed select')
})
// Web Share Target: WhatsApp voice notes, audio, chat exports and text shared into the installed app.
test('manifest declares a POST share target for audio and text',()=>{
 const m=JSON.parse(fs.readFileSync('public/manifest.webmanifest','utf8')),st=m.share_target
 assert.deepEqual([st.action,st.method,st.enctype],['/share','POST','multipart/form-data'])
 assert.deepEqual([st.params.title,st.params.text,st.params.url],['title','text','url'])
 const f=st.params.files[0];assert.equal(f.name,'audio')
 for(const a of ['audio/*','text/plain','.opus','.ogg','.m4a'])assert(f.accept.includes(a),a)
})
test('service worker keeps shared files and text in the inbox and opens the app; failures still open it',async()=>{
 const src=fs.readFileSync('public/sw.js','utf8'),on={},caches=new Map(),opened=[]
 const cacheOf=name=>{if(!caches.has(name))caches.set(name,new Map());const m=caches.get(name);return {keys:async()=>[...m.keys()].map(url=>({url:'https://app.test'+url})),delete:async k=>m.delete(new URL(k.url).pathname),put:async(k,r)=>m.set(k,r),match:async k=>m.get(k)}}
 class Res{constructor(body,init={}){this.body=body;this.headers=new Headers(init.headers);this.status=init.status||200}static redirect(url,status){return {redirect:url,status}}}
 vm.runInNewContext(src,{self:{addEventListener:(n,f)=>on[n]=f,skipWaiting(){},clients:{claim:async()=>{}}},URL,Headers,Response:Res,location:new URL('https://app.test/sw.js'),fetch:async()=>{throw Error('no network in this test')},caches:{open:async n=>{opened.push(n);return cacheOf(n)},keys:async()=>[...caches.keys()],delete:async n=>caches.delete(n)}})
 const post=async form=>{let p=null;on.fetch({request:{url:'https://app.test/share',method:'POST',mode:'navigate',formData:async()=>{if(form instanceof Error)throw form;return form}},respondWith:x=>p=x});return p&&await p}
 const form=new FormData()
 form.append('audio',new File(['voice'],'PTT-20261218-WA0003.opus',{type:'audio/ogg'}))
 form.append('audio',new File(['clip'],'AUD-20261218-WA0004.m4a',{type:'audio/mp4'}))
 form.append('text','Forwarded from the Noida group')
 // An old share still waiting is replaced.
 await cacheOf('share-inbox').put('/share/file/9',new Res('old'))
 const r=await post(form)
 assert.deepEqual(r,{redirect:'/?action=share',status:303})
 const box=caches.get('share-inbox')
 assert.deepEqual([...box.keys()].sort(),['/share/file/0','/share/file/1','/share/text'])
 assert.equal(decodeURIComponent(box.get('/share/file/0').headers.get('x-name')),'PTT-20261218-WA0003.opus');assert.equal(box.get('/share/file/0').headers.get('content-type'),'audio/ogg')
 assert.equal(box.get('/share/text').body,'Forwarded from the Noida group')
 assert(!opened.some(n=>n.startsWith('karya-')),'inbox is not a versioned shell cache')
 assert.deepEqual(await post(Error('bad form')),{redirect:'/?action=share&error=1',status:303})
 // GET /share and other POSTs are not intercepted.
 let p=null;on.fetch({request:{url:'https://app.test/api/sync',method:'POST',mode:'cors'},respondWith:x=>p=x});assert.equal(p,null)
})
function inbox(w,entries){
 const box=new Map(entries.map(([url,body,headers])=>[url,new w.Response(body,{headers})]))
 w.deleted=[]
 Object.defineProperty(w,'caches',{configurable:true,value:{open:async()=>({keys:async()=>[...box.keys()].map(u=>({url:'https://app.test'+u})),match:async k=>box.get(new URL(k.url).pathname)}),delete:async n=>{w.deleted.push(n);box.clear();return true}}})
}
test('?action=share imports shared WhatsApp audio as meetings with readable titles, then clears the inbox',async t=>{
 const w=app(t,'https://app.test/?action=share&source=x',w=>{w.Response=Response;w.localStorage.voiceTerms='yes';w.localStorage.captureMode='Save audio only';inbox(w,[['/share/file/0','voice',{'content-type':'audio/ogg','x-name':'PTT-20261218-WA0003.opus'}],['/share/file/1','clip',{'content-type':'audio/mp4','x-name':encodeURIComponent('Client call')}]])})
 for(let i=0;i<50&&w.eval('db.meetings.length')<2;i++)await tick()
 assert.equal(w.location.search,'?source=x')
 const titles=JSON.parse(w.eval('JSON.stringify(db.meetings.map(m=>m.title).sort())'))
 assert.deepEqual(titles,['Client call','WhatsApp voice note 2026-12-18 #3'])
 assert(w.eval('db.meetings.every(m=>m.media)'),'audio kept on the device');assert.deepEqual(w.deleted,['share-inbox'])
 assert.equal(w.sharedFile(new Blob(['x'],{type:'audio/ogg; codecs=opus'}),'voice').name,'voice.ogg')
 assert.equal(w.sharedFile(new Blob(['x'],{type:'audio/mpeg'}),'a/b:c').name,'a b c.mp3')
})
test('?action=share with only text saves it as a transcript; an empty or failed share explains itself',async t=>{
 const w=app(t,'https://app.test/?action=share',w=>{w.Response=Response;inbox(w,[['/share/text','Aman: Sunita kal tak landlord ko agreement ka draft bhejo.',{}]])})
 for(let i=0;i<50&&!w.eval('db.meetings.length');i++)await tick()
 assert.equal(w.eval('db.meetings.length'),1);assert.match(w.eval('db.meetings[0].text'),/agreement ka draft/);assert.match(w.eval('db.meetings[0].title'),/^Shared /)
 const f=app(t,'https://app.test/?action=share&error=1',w=>{w.Response=Response;inbox(w,[])})
 await tick(50)
 assert.match(f.document.getElementById('toast').textContent,/Open Karya once, then share again/);assert.equal(f.location.search,'')
 assert.equal(f.eval('db.meetings.length'),0)
})
// Phone reminders: the push handler shows due tasks from /api/reminder; a tap opens the briefing.
test('service worker push shows due, overdue and review counts with task titles; tap focuses Karya or opens the briefing',async()=>{
 const src=fs.readFileSync('public/sw.js','utf8'),on={},shown=[],posted=[],opened=[]
 let reply={ok:true,json:async()=>({due:[{title:'Send draft',owner:'Neha',date:'2000-01-01'},{title:'Book venue',owner:'',date:'2999-01-01'},{title:'Call Ravi',owner:'Amit',date:'2999-01-01'},{title:'Fourth',owner:'',date:'2999-01-01'}],count:5,review:2})}
 let clients=[]
 const self={addEventListener:(n,f)=>on[n]=f,skipWaiting(){},registration:{showNotification:async(t,o)=>shown.push({t,o})},clients:{claim:async()=>{},matchAll:async()=>clients,openWindow:async u=>opened.push(u)}}
 vm.runInNewContext(src,{self,URL,Headers,Response,location:new URL('https://app.test/sw.js'),fetch:async(u,o)=>{posted.push({u,body:JSON.parse(o.body)});if(reply instanceof Error)throw reply;return reply},caches:{}})
 const push=async()=>{const w=[];on.push({waitUntil:x=>w.push(x)});await Promise.all(w)}
 await push()
 assert.equal(posted[0].u,'/api/reminder');assert.match(posted[0].body.today,/^\d{4}-\d\d-\d\d$/);assert(Number.isInteger(posted[0].body.tzo))
 assert.equal(shown[0].t,'Karya · 4 due today · 1 overdue · 2 to review')
 assert.equal(shown[0].o.body,'• Send draft (Neha)\n• Book venue\n• Call Ravi (Amit)\n+2 more')
 assert.equal(shown[0].o.tag,'karya-brief');assert.equal(shown[0].o.data.url,'/?action=brief')
 // Offline or signed out: a generic notification is still shown (browsers require one per push).
 reply=Error('offline');await push();assert.equal(shown[1].t,'Karya · Daily briefing')
 reply={ok:false,status:401};await push();assert.equal(shown[2].o.body,'Open Karya to see what is due today.')
 const tap=async()=>{let closed=false;const w=[];on.notificationclick({notification:{close(){closed=true}},waitUntil:x=>w.push(x)});await Promise.all(w);return closed}
 assert(await tap());assert.deepEqual(opened,['/?action=brief'])
 const msgs=[];let focused=false;clients=[{url:'https://other.test/',postMessage(){}},{url:'https://app.test/?x',postMessage:m=>msgs.push(m),focus:async()=>{focused=true}}]
 await tap();assert.equal(JSON.stringify(msgs),'[{"type":"brief"}]');assert(focused);assert.equal(opened.length,1)
})
function pushEnv(w,{permission='granted',existing=null}={}){
 w.pushCalls=[];w.subscribed=[];w.unsubscribed=0
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/abc',toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'p',auth:'a'}}},unsubscribe:async()=>{w.unsubscribed++;return true}}
 let current=existing&&sub
 const reg={pushManager:{getSubscription:async()=>current,subscribe:async o=>{w.subscribed.push(o);current=sub;return sub}}}
 Object.defineProperty(w.navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve(reg),register:async()=>{},addEventListener(){}}})
 w.PushManager=function(){}
 w.Notification=function(){};w.Notification.permission=permission;w.Notification.requestPermission=async()=>w.Notification.permission
 const meta=w.document.createElement('meta');meta.name='karya-push';meta.content=Buffer.from([4,...Array(64).fill(7)]).toString('base64url');w.document.head.append(meta)
 w.fetch=async(u,o)=>{if(u==='/api/push'){w.pushCalls.push(JSON.parse(o.body));return {ok:true,status:200,json:async()=>({next:1})}}return {ok:true,status:200,json:async()=>({records:{},version:'1'})}}
}
test('reminder settings subscribe this phone for push at the chosen time, turn on sync, and turn off cleanly',async t=>{
 const w=app(t,'https://app.test/',w=>pushEnv(w))
 w.alertSettings()
 assert.match(w.document.getElementById('pop').textContent,/even when Karya is closed/)
 w.document.getElementById('dailyTime').value='08:30'
 await w.enableBrief();await tick()
 assert.equal(w.subscribed.length,1);assert.equal(w.subscribed[0].userVisibleOnly,true)
 assert.deepEqual([...w.subscribed[0].applicationServerKey].slice(0,3),[4,7,7])
 assert.equal(w.pushCalls.length,1)
 const call=w.pushCalls[0]
 assert.equal(call.subscription.endpoint,'https://fcm.googleapis.com/fcm/send/abc');assert.equal(call.time,'08:30');assert.equal(call.tzo,new Date().getTimezoneOffset())
 assert.equal(w.localStorage.pushOn,'yes');assert.equal(w.localStorage.syncEnabled,'yes');assert.equal(w.localStorage.dailyTime,'08:30')
 assert.match(w.document.getElementById('toast').textContent,/Phone reminder saved for 08:30/)
 // The in-tab reminder stays quiet while phone reminders are on.
 w.localStorage.lastBrief='';w.eval("db.tasks.push({id:uid(),title:'Due',owner:'Neha',date:day(),status:'To do',priority:'Normal'})");w.briefAlert()
 assert.equal(w.localStorage.lastBrief,'')
 w.alertSettings();await w.disableBrief();await tick()
 assert.deepEqual(w.pushCalls[1],{remove:true,endpoint:'https://fcm.googleapis.com/fcm/send/abc'});assert.equal(w.unsubscribed,1)
 assert.equal(w.localStorage.pushOn,undefined);assert.equal(w.localStorage.dailyTime,undefined)
})
test('reminder settings: notifications blocked keeps the in-tab reminder and says why; no push key shows the tab-only text',async t=>{
 const w=app(t,'https://app.test/',w=>pushEnv(w,{permission:'denied'}))
 w.alertSettings();w.document.getElementById('dailyTime').value='09:00'
 await w.enableBrief();await tick()
 assert.equal(w.subscribed.length,0);assert.equal(w.localStorage.pushOn,undefined);assert.equal(w.localStorage.dailyTime,'09:00')
 assert.match(w.document.getElementById('toast').textContent,/Phone reminder not set · Allow notifications/)
 const plain=app(t)
 plain.alertSettings();assert.match(plain.document.getElementById('pop').textContent,/Keep the Karya tab open/)
})
test('?action=brief from a reminder tap opens the daily briefing and clears the flag',async t=>{
 const w=app(t,'https://app.test/?action=brief')
 await tick()
 assert.equal(w.location.search,'');assert.match(w.document.querySelector('#pop h2').textContent,/brief/i)
})
