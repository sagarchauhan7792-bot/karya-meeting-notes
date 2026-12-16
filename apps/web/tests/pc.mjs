import {bridge} from '../../../tools/codex-pc/worker.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import app from './browser.cjs'
import {once} from 'node:events'
const origin='https://karya.example.invalid'
const key='a'.repeat(64)
async function setup(t,run){
 const server=bridge(key,run).listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>{server.closeAllConnections();server.close()})
 return server.address().port
}
test('PC bridge rejects wrong origin, token, media and malformed data',async t=>{
 const port=await setup(t,()=>assert.fail())
 const call=(headers,body='{}',method='POST')=>fetch('http://127.0.0.1:'+port+'/analyze',{headers:{origin,'X-Karya':key,'Content-Type':'application/json',...headers},body,method})
 assert.equal((await call({origin:'https://unrelated.test'})).status,403)
 assert.equal((await call({'X-Karya':'not-the-token'})).status,403)
 assert.equal((await call({'Content-Type':'audio/webm'})).status,403)
 assert.equal((await call({})).status,400)
 assert.equal((await call({},'','OPTIONS')).status,204)
})
test('CLI queue resumes without rules, accepts supported owner, rejects inventions and invalid dates',async t=>{
 const w=app();t.after(()=>w.close())
 const quote='अक्षित कल intro revise कर देना'
 const q2='Send new video'
 let calls=0
 const port=await setup(t,async doc=>{
   calls++
   assert.equal(doc.text,quote+'। '+q2)
   return {summary:['New intro'],decisions:[],tasks:[{quote,owner:'अक्षित',date:'2026-12-17',title:'Revise intro',steps:['Check timing']},{quote:q2,title:'Send video',owner:'Sam',date:'2026-02-31'},{quote:'fake',title:'Fake'}]}
 })
 const idle=async()=>{for(let i=0;i<200&&w.eval('running');i++)await new Promise(r=>setTimeout(r,10));assert(!w.eval('running'))}
 w.fetch=(url,opt)=>fetch(url,{...opt,headers:{...opt.headers,origin}})
 w.eval("storage.waitForCodex='yes';storage.teamList='Akshit=अक्षित';storage.karyaEngine='codex'")
 w.enqueue({id:'item',title:'Test',date:'2026-12-16',text:quote+'। '+q2},'text')
 await idle()
 assert.equal(w.eval('db.meetings[0].job'),'pcWait')
 assert.equal(w.eval('db.tasks.length'),0)
 w.sessionStorage.karyaPC=port+'-'+key
 w.resumePC();await idle()
 assert.equal(calls,1)
 const db=JSON.parse(w.localStorage.karya)
 assert.equal(db.meetings[0].engine,'Codex CLI')
 assert.equal(db.tasks.length,2)
 assert.equal(db.tasks[0].owner,'Akshit')
 assert.equal(db.tasks[0].title,'Revise intro')
 assert.equal(db.tasks[1].owner,'')
 assert.equal(db.tasks[1].date,'')
 assert(db.tasks[1].review)
 assert(!w.localStorage.karya.includes(key))
 w.scanPast();w.scanNow();await idle()
 assert.equal(w.eval('db.tasks.length'),2)
})
test('sample gates opt-in without persisting sample tasks or exposing CLI output',async t=>{
 const w=app();t.after(()=>w.close())
 let valid=false
 const port=await setup(t,async doc=>{
  if(!valid)throw Error('read-only file system private data')
  return {summary:['Intro'],decisions:[],tasks:[{title:'Revise intro',quote:doc.text.split('।')[0],date:'2026-12-17',owner:'Neha'}]}
 })
 w.fetch=(url,opt)=>fetch(url,{...opt,headers:{...opt.headers,origin}})
 w.sessionStorage.karyaPC=port+'-'+key
 w.pcMenu()
 await w.setPC(true)
 assert(!w.pcEnabled())
 assert.match(w.document.querySelector('#pcState').textContent,/disk space/)
 assert(!w.document.querySelector('#pcState').textContent.includes('private data'))
 valid=true
 await w.setPC(true)
 assert(w.pcEnabled())
 assert.equal(w.eval('db.meetings.length + db.tasks.length'),0)
})
test('phone queues transcript, PC catches up once, results return with local audio retained',async t=>{
 const phone=app(),pc=app()
 t.after(()=>{phone.close();pc.close()})
 let calls=0,version=0,records={}
 const port=await setup(t,async d=>{
   calls++
   return {summary:['Review'],decisions:[],tasks:[{title:'Review launch video',quote:d.text,date:'2026-12-17',owner:'Neha'}]}
 })
 for(const w of [phone,pc]){
   w.localStorage.syncEnabled='yes'
   w.fetch=async(url,opt)=>{
    if(url!=='/api/sync')return fetch(url,{...opt,headers:{...opt.headers,origin}})
    const d=JSON.parse(opt.body)
    if(d.read)return Response.json({records,version})
    if(d.version!==version)return Response.json({}, {status:409})
    records=d.records;version++
    return Response.json({version})
   }
 }
 const wait=async w=>{for(let i=0;i<100&&w.eval('running||syncing');i++)await new Promise(r=>setTimeout(r,10));assert(!w.eval('running||syncing'))}
 phone.localStorage.relayRole='send'
 phone.eval("db.meetings.push({id:uid(),job:'failed',media:true,text:'',title:'Failed upload',date:'2026-12-15'})")
 const id=phone.crypto.randomUUID()
 phone.enqueue({id,media:true,title:'Launch',date:'2026-12-16',text:'Neha कल launch video review कर देना'},'text')
 await wait(phone)
 assert.equal(records[id].data.relay,'pending')
 assert.equal(records[id].data.media,undefined)
 assert.equal(phone.eval('db.tasks.length'),0)
 phone.recoverWork();await wait(phone)
 pc.localStorage.relayRole='receive'
 pc.localStorage.karyaEngine='codex'
 await pc.syncNow();assert.equal(calls,0)
 pc.sessionStorage.karyaPC=port+'-'+key
 await pc.syncNow();await wait(pc);await pc.syncNow();await wait(pc)
 await phone.syncNow();await wait(phone)
 assert.equal(calls,1)
 assert.equal(phone.eval('db.tasks.length'),1)
 assert.equal(phone.eval('db.tasks[0].owner'),'Neha')
 assert.equal(phone.eval('db.meetings[0].media'),true)
 assert.equal(phone.eval('outstanding()[0].job'),'failed')
 assert.equal(Object.keys(records).length,2)
 assert.equal(phone.eval('relayWaiting().length'),0)
})
test('meeting context is opt-in and excludes private, unrelated and future records',t=>{
 const w=app();t.after(()=>w.close())
 const event={id:'today',date:'2026-12-16',title:'Launch',text:'Check video edit intro'}
 w.eval("db.meetings=['past','private','future','other','dump'].map(id=>({id,title:id==='dump'?'Brain dump':id,processed:true,private:id==='private',date:id==='future'?'2026-12-17':'2026-12-14'}));db.tasks=db.meetings.map(m=>({title:m.id==='other'?'Book room':'Launch video',source:m.id}))")
 assert.equal(w.meetingContext(event).length,0)
 w.localStorage.pcMemory='yes'
 assert.equal(w.meetingContext(event).length,1)
 assert.match(w.meetingContext(event)[0],/past/)
})
test('a fresh or stale tab reconnects to the live launcher without re-running any task',async t=>{
 let analyses=0
 const port=await setup(t,()=>{analyses++;return {}})
 const tabs=[app(),app()]
 for(const w of tabs){
  w.BroadcastChannel=BroadcastChannel
  w.setupPCBus()
  w.fetch=(url,opt)=>fetch(url,{...opt,headers:{...opt.headers,origin}})
  t.after(()=>{w.eval('pcBus.close()');w.close()})
 }
 const [first,second]=tabs
 first.sessionStorage.karyaPC=port+'-'+key
 for(const old of ['',port+'-'+'b'.repeat(64)]){
  second.sessionStorage.karyaPC=old
  await second.pcCall('ready')
  assert.equal(second.sessionStorage.karyaPC,first.sessionStorage.karyaPC)
  assert(!JSON.stringify(second.localStorage).includes(key))
 }
 assert.equal(analyses,0)
})
test('blocked network permission gives the right next step and does not send text',async t=>{
 const w=app();t.after(()=>w.close())
 w.sessionStorage.karyaPC='12345-'+key
 w.navigator.permissions={query:async()=>({state:'denied'})}
 const paths=[]
 w.fetch=async url=>{paths.push(url);throw Error('denied')}
 await assert.rejects(w.pcReport({text:'example'}),/Local network access blocked/)
 assert.deepEqual(paths,['http://127.0.0.1:12345/ready'])
})
test('launcher unavailable recovers saved transcript without sending audio or duplicating work',async t=>{
 const w=app();t.after(()=>w.close())
 let called=0
 w.fetch=async()=>{called++;throw Error('unexpected network')}
 w.eval("storage.karyaEngine='codex'; db.meetings.push({id:uid(),title:'WhatsApp Audio',date:day(),text:'Neha will send the draft tomorrow.',media:true,job:'pcWait'})")
 w.recoverWork()
 for(let i=0;i<100&&w.eval('running');i++)await new Promise(r=>setTimeout(r,10))
 w.recoverWork()
 assert.equal(called,0)
 assert.equal(w.eval('db.tasks.length'),1)
 assert.equal(w.eval('db.meetings[0].engine'),'Rules · Codex offline')
 assert(w.eval('db.meetings[0].minutes'))
})
test('launcher HTTP errors give a clear reason instead of a ReferenceError',async t=>{
 const w=app();t.after(()=>w.close())
 w.sessionStorage.karyaPC='12345-'+key
 let status
 w.fetch=async url=>url.endsWith('/ready')?{status:204,ok:true}:{status,ok:false,json:async()=>({})}
 for(const [code,message] of [[400,/rejected the request/],[401,/key rejected/],[403,/key rejected/],[404,/out of date/],[500,/Launcher error 500/],[418,/Launcher error 418/]]){
  status=code
  await assert.rejects(w.pcReport({id:'m',title:'T',text:'example',date:'2026-12-16'}),e=>message.test(e.message)&&e.name!=='ReferenceError')
 }
})
test('Codex recipient is not the owner, steps are capped at six and trimmed, unowned tasks go to review',async t=>{
 const w=app();t.after(()=>w.close())
 const lines=['Rohit ko invoice bhej dena','[00:12] Sagar: Neha ji को report भेज देना','Neha, deck share kar dena']
 w.sessionStorage.karyaPC='12345-'+key
 w.fetch=async url=>url.endsWith('/ready')?{status:204,ok:true}:{status:200,ok:true,json:async()=>({summary:[],decisions:[],tasks:[
  {quote:lines[0],owner:'Rohit',title:'Send invoice',steps:[' one ','2','3','4','5','6','7','x'.repeat(200)]},
  {quote:lines[1],owner:'Neha',title:'Send report'},
  {quote:lines[2],owner:'Neha',title:'Share deck'}]})}
 const report=await w.pcReport({id:'m',title:'T',text:lines.join('\n'),date:'2026-12-16'})
 assert.deepEqual([...report.tasks].map(x=>x.owner),['','','Neha'])
 assert.deepEqual([...report.tasks].map(x=>x.review),[true,true,false])
 assert.deepEqual([...report.tasks[0].checks].map(c=>c.title),['one','2','3','4','5','6'])
})
