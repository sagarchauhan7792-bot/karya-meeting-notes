import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/api.js'
const origin='https://example.org'
const env={ELEVENLABS_API_KEY:'fixture-only'}
const call=(path,body,headers={},config=env)=>worker.fetch(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','oai-authenticated-user-id':'a',...headers},body}),config,{})
const audio=(headers={},config=env)=>call('/api/scribe?ext=wav','test',{'content-type':'application/octet-stream','content-length':'4',...headers},config)
test('authentication and same-origin checks',async()=>{
 for(const path of ['/api/scribe','/api/sync','/api/document']){
  assert.equal((await call(path,'{}',{'oai-authenticated-user-id':''})).status,401)
  assert.equal((await call(path,'{}',{origin:'https://other.example'})).status,403)
 }
})
test('invalid uploads and missing server credentials',async()=>{
 assert.equal((await audio({'content-length':'98000000'})).status,413)
 assert.equal((await audio({},{})).status,503)
 assert.equal((await audio({'content-type':'text/plain'})).status,403)
 assert.equal((await call('/api/scribe?ext=txt','test',{'content-type':'application/octet-stream','content-length':'4'})).status,415)
})
test('bounded, authenticated Hindi speech forwarding, no key returned',async t=>{
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
   assert.equal(url,'https://api.elevenlabs.io/v1/speech-to-text')
   assert.equal(opts.headers['xi-api-key'],env.ELEVENLABS_API_KEY)
   const form=await new Response(opts.body,{headers:opts.headers}).formData()
   assert.equal(form.get('language_code'),'hin')
   assert.equal(form.get('diarize'),'true')
   assert.equal(await form.get('file').text(),'test')
   return Response.json({text:'ok'})
 })
 const r=await audio()
 assert.equal(r.status,200)
 assert.deepEqual(await r.json(),{text:'ok'})
 assert(r.headers.get('cache-control').includes('no-store'))
})
test('isolated sync storage, invalid records rejected, conflicting versions preserved',async()=>{
 const ids=[]
 const config={BUCKET:{async get(k){ids.push(k);return null},async put(k,b,opt){assert.equal(opt.onlyIf.etagMatches,'old');return null}}}
 for(const user of ['a','b'])await call('/api/sync','{"read":true}',{'oai-authenticated-user-id':user},config)
 assert.notEqual(ids[0],ids[1])
 assert.equal((await call('/api/sync','{"records":{"invalid":{}}}',{},config)).status,400)
 assert.equal((await call('/api/sync','{"records":{},"version":"old"}',{},config)).status,409)
})
test('sync size limit counts bytes and returns 413; relay accepts pending or failed',async()=>{
 const config={BUCKET:{async get(){return null},async put(){throw Object.assign(Error('Workspace too large'),{code:'too_large'})}}}
 const big=await call('/api/sync','{"records":{},"x":"'+'क'.repeat(1300000)+'"}',{},config)
 assert.equal(big.status,413);assert.deepEqual(await big.json(),{error:'Workspace too large'})
 assert.equal((await call('/api/sync','{}',{'content-length':'3800001'},config)).status,413)
 const row=relay=>JSON.stringify({records:{'00000000-0000-4000-8000-000000000000':{group:'meetings',data:{id:'00000000-0000-4000-8000-000000000000',title:'M',text:'t',relay}}}})
 assert.equal((await call('/api/sync',row('failed'),{},config)).status,413)
 assert.equal((await call('/api/sync',row('bogus'),{},config)).status,400)
})
test('speech uses a supported redirect mode and never follows redirects with the key',async t=>{
 let mode
 t.mock.method(globalThis,'fetch',async(url,options)=>{mode=options.redirect;return new Response(null,{status:307})})
 const r=await audio()
 assert.equal(mode,'manual')
 assert.equal(r.status,502)
 assert.equal((await r.json()).code,'redirect')
})
test('roster settings record is validated',async()=>{
 let saved=null
 const config={BUCKET:{async get(){return null},async put(k,b){saved=JSON.parse(b);return {etag:'v'}}}}
 const send=roster=>call('/api/sync',JSON.stringify({records:{roster}}),{},config)
 assert.equal((await send({group:'settings',data:{id:'roster',teamList:'Akshit=अक्षित',updated:5}})).status,200)
 assert.equal(saved.roster.data.teamList,'Akshit=अक्षित')
 for(const bad of [{group:'settings',data:{id:'roster',teamList:'x'.repeat(4001)}},{group:'settings',data:{id:'roster',teamList:7}},{group:'settings',data:{id:'other',teamList:''}},{group:'settings',data:{id:'roster',teamList:'',updated:-1}},{group:'settings',data:{id:'roster',teamList:'',text:'extra'}},{group:'tasks',data:{id:'roster',teamList:''}}])
  assert.equal((await send(bad)).status,400,JSON.stringify(bad).slice(0,80))
 const elsewhere=await call('/api/sync',JSON.stringify({records:{'00000000-0000-4000-8000-000000000000':{group:'settings',data:{id:'roster',teamList:''}}}}),{},config)
 assert.equal(elsewhere.status,400)
})
