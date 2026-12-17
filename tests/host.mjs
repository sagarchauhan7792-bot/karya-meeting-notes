import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
test('private cloud host protects routes and supports workspace sync',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'karya-host-'))
 const origin='https://demo.invalid',gateway=crypto.randomUUID()
 const child=spawn(process.execPath,['services/server.mjs'],{env:{...process.env,KARYA_DATA:dir,KARYA_ORIGIN:origin,KARYA_GATEWAY:gateway,PORT:'24173',KARYA_CODEX:'1'}})
 t.after(()=>{child.kill();rmSync(dir,{recursive:true,force:true})})
 await once(child.stdout,'data')
 const http=await import('node:http')
 const call=(url,body,secret=gateway)=>new Promise((resolve,reject)=>{
  const req=http.request({port:24173,host:'127.0.0.1',path:url,method:body?'POST':'GET',headers:{Host:'demo.invalid',origin,'X-Karya-Gateway':secret,'content-type':'application/json',...(body?{'content-length':Buffer.byteLength(body)}:{})}},r=>{
   let text='';r.on('data',c=>text+=c);r.on('end',()=>resolve({text,status:r.statusCode}))
  });req.on('error',reject);req.end(body)
 })
 assert.equal((await call('/',null,'wrong')).status,403)
 // Every script, injected hosted.js included, carries the same content-hash ?v= as the service worker VERSION.
 const page=(await call('/')).text,build=page.match(/<script src="accept\.js\?v=([0-9a-f]{12})"><\/script><script src="pc\.js/)?.[1]
 assert(build,'hashed ?v= on scripts')
 assert.match(page,new RegExp('<script src="hosted\\.js\\?v='+build+'"></script><script src="flow\\.js\\?v='+build+'">'))
 assert.equal(new Set([...page.matchAll(/\?v=(\w+)"/g)].map(m=>m[1])).size,1)
 assert.match((await call('/sw.js')).text,new RegExp("VERSION='"+build+"'"))
 assert.match((await call('/accept.js')).text,/KaryaAccept/)
 assert.equal((await call('/api/sync',JSON.stringify({records:{},version:null}))).status,200)
 assert(JSON.parse((await call('/api/sync','{"read":true}')).text).version)
 const twin=spawn(process.execPath,['services/server.mjs'],{env:{...process.env,KARYA_DATA:dir,PORT:'24173',KARYA_ORIGIN:'',KARYA_GATEWAY:''}})
 let err='';twin.stderr.on('data',c=>err+=c)
 const [code]=await once(twin,'exit')
 assert.equal(code,1);assert.equal(err.trim(),'Port 24173 is already used by another program (maybe another Karya window). Close it or set PORT in .env.')
})
