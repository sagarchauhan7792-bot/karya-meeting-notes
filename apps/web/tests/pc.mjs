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
// Cloud AI (Workers AI): only when the worker marks index.html, validated by accept.js, Rules fallback without paid speech.
const cloudText=['Amit: Weekend pe match dekha? Kya game tha yaar.','Neha: Main kal draft bhej dungi.','Amit: Rohit ko invoice bhejna hai.','Amit: Who will approve the budget?'].join('\n')
const cloudReply={kind:'discussion',overview:'Amit and Neha plan the draft <b>after</b> cricket chat.',topics:[{heading:'Draft plan',points:['Neha sends the draft tomorrow.']},{heading:'',points:['dropped']}],takeaways:['Praise in public, correct in private.'],suggestions:['Read a chapter together next month.'],models:['qwen/qwen4-35b-a3b'],summary:['Cricket chat before the meeting','Draft timeline'],decisions:['Ship on Friday'],questions:['Who approves the budget?'],blockers:['Waiting for client logo'],tasks:[
 {title:'Send the draft',owner:'Neha',date:'2026-12-17',quote:'Neha: Main kal draft bhej dungi.',steps:['Finish edits','Email it']},
 {title:'Send the invoice',owner:'Rohit',date:'',quote:'Amit: Rohit ko invoice bhejna hai.',steps:[]},
 {title:'Book the venue',owner:'Sagar',date:'2026-12-18',quote:'Sagar will book the venue',steps:[]}]}
function cloudApp(t,flag=true){
 const w=app();t.after(()=>w.close())
 if(flag){const meta=w.document.createElement('meta');meta.name='karya-ai';meta.content='nvidia';w.document.head.append(meta)}
 w.calls=[]
 w.eval('mediaStore=async()=>null')
 return w
}
const idle=async w=>{for(let i=0;i<300&&w.eval('running');i++)await new Promise(r=>setTimeout(r,10));assert(!w.eval('running'))}
test('Cloud AI is the default on the cloud worker; result goes through accept.js; minutes include discussion',async t=>{
 const w=cloudApp(t)
 w.fetch=async(url,opt)=>{w.calls.push([url,JSON.parse(opt.body)]);return {ok:true,status:200,json:async()=>cloudReply}}
 w.enqueue({id:'00000000-0000-4000-8000-000000000001',title:'Weekly',date:'2026-12-16',text:cloudText},'text')
 await idle(w)
 assert.equal(w.calls.length,1)
 assert.equal(w.calls[0][0],'/api/analyze');assert.deepEqual(w.calls[0][1],{text:cloudText,date:'2026-12-16'})
 const db=JSON.parse(w.localStorage.karya),m=db.meetings[0]
 assert.equal(m.engine,'Cloud AI');assert(!m.error)
 assert.equal(db.tasks.length,2,'invented quote rejected')
 const draft=db.tasks.find(x=>x.title==='Send the draft'),invoice=db.tasks.find(x=>x.title==='Send the invoice')
 assert.equal(draft.owner,'Neha');assert.equal(draft.date,'2026-12-17');assert.equal(draft.review,false)
 assert.deepEqual(draft.checks.map(c=>c.title),['Finish edits','Email it'])
 assert.equal(invoice.owner,'','recipient is not the owner');assert.equal(invoice.review,true)
 for(const s of ['Overview','• Amit and Neha plan the draft','Notes · Draft plan','• Neha sends the draft tomorrow.','Takeaways','• Praise in public, correct in private.','Ideas to consider','• Read a chapter together next month.','Key points','Cricket chat before the meeting','Decisions','Ship on Friday','Action items','Send the draft · Neha · 2026-12-17','Waiting on','Open questions','Who approves the budget?'])assert(m.minutes.includes(s),s)
 assert(!m.minutes.includes('dropped'),'topic without a heading is dropped');assert.equal(m.aiModel,'Qwen 4')
 assert(m.minutes.indexOf('Overview')<m.minutes.indexOf('Key points')&&m.minutes.indexOf('Takeaways')<m.minutes.indexOf('Action items'))
 // Meeting details: the model is named and notes render as headings and lists (escaped).
 w.meeting(m.id)
 const html=w.document.body.innerHTML
 assert.match(html,/Task detection · Cloud AI · Qwen 4/);assert.match(html,/<h4>Draft plan<\/h4><ul class="notes"><li>Neha sends the draft tomorrow\.<\/li><\/ul>/)
 assert.match(html,/<h4>Overview<\/h4><p>Amit and Neha plan the draft &lt;b&gt;after&lt;\/b&gt; cricket chat\.<\/p>/)
 // WhatsApp summary carries the overview, takeaways and ideas.
 const wa=w.eval(`summaryText(meet('${m.id}'))`)
 assert.match(wa,/\n\nAmit and Neha plan the draft <b>after<\/b> cricket chat\.\n/);assert.match(wa,/\*Takeaways\*\n• Praise in public/);assert.match(wa,/\*Ideas to consider\*\n• Read a chapter/)
 w.closeModal?.()
 // Re-analysis (scan) uses Cloud AI again without duplicating tasks.
 w.scanPast();w.scanNow();await idle(w)
 assert.equal(w.calls.length,2);assert.equal(w.eval('db.tasks.length'),2)
})
test('no Cloud AI without the worker flag or when switched off',async t=>{
 for(const [flag,off] of [[false,false],[true,true]]){
  const w=cloudApp(t,flag)
  if(off)w.eval("storage.cloudAI='off'")
  w.fetch=async url=>{w.calls.push(url);throw Error('unexpected fetch')}
  w.enqueue({id:'00000000-0000-4000-8000-000000000002',title:'Weekly',date:'2026-12-16',text:'Neha, kal tak deck share kar dena.'},'text')
  await idle(w)
  assert.equal(w.calls.length,0)
  assert.equal(w.eval('db.meetings[0].engine'),'Rules')
  w.captureSettings()
  assert.equal(w.document.body.textContent.includes('Cloud AI · Off'),flag)
  if(flag){w.toggleCloudAI();assert(w.eval('cloudAI()'));assert(w.document.body.textContent.includes('Cloud AI · On'))}
 }
})
test('Cloud AI failure falls back to Rules with a visible note, no speech retry; Retry upgrades the Rules task',async t=>{
 const w=cloudApp(t)
 const text='Neha: Neha will send the draft tomorrow.'
 let reply=()=>({ok:false,status:429,json:async()=>({reason:'limit'})})
 w.fetch=async(url,opt)=>{w.calls.push(url);return reply()}
 const id='00000000-0000-4000-8000-000000000003'
 w.enqueue({id,title:'Standup',date:'2026-12-16',text,media:true},'text')
 await idle(w)
 let db=JSON.parse(w.localStorage.karya)
 assert.deepEqual(w.calls,['/api/analyze'],'no ElevenLabs call')
 assert.equal(db.meetings[0].engine,'Rules');assert.equal(db.meetings[0].job,'');assert(db.meetings[0].processed)
 assert.match(db.meetings[0].error,/busy or rate-limited.*Rules notes saved/)
 assert.equal(db.tasks.length,1);assert.equal(db.tasks[0].title,'Neha will send the draft tomorrow')
 // Network failure also falls back.
 reply=()=>{throw Error('offline')}
 w.retryJob(id);await idle(w)
 assert.match(w.eval('db.meetings[0].error'),/unreachable/)
 reply=()=>({ok:true,status:200,json:async()=>({summary:['Draft status'],decisions:[],questions:[],blockers:[],tasks:[{title:'Send the draft',owner:'Neha',date:'2026-12-17',quote:text,steps:['Proofread']}]})})
 w.retryJob(id);await idle(w)
 db=JSON.parse(w.localStorage.karya)
 assert.deepEqual(w.calls,['/api/analyze','/api/analyze','/api/analyze'])
 assert.equal(db.meetings[0].engine,'Cloud AI');assert(!db.meetings[0].error)
 assert.equal(db.tasks.length,1,'Rules task upgraded, not duplicated')
 assert.equal(db.tasks[0].title,'Send the draft');assert.equal(db.tasks[0].owner,'Neha');assert.equal(db.tasks[0].date,'2026-12-17')
})
test('Cloud AI details become task notes; re-analysis replaces untouched vague tasks but keeps edited ones',async t=>{
 const w=cloudApp(t),id='00000000-0000-4000-8000-000000000009'
 const text='Rahul: Neha, logo bana do Ayurveda naam ke saath.\nRahul: Aur pages bhi bana dena.'
 let reply={summary:['Logo discussed'],decisions:[],questions:[],blockers:[],tasks:[
  {title:'Change logo',details:'',owner:'',date:'',quote:'Rahul: Neha, logo bana do Ayurveda naam ke saath.',steps:[]},
  {title:'Create pages',details:'',owner:'',date:'',quote:'Rahul: Aur pages bhi bana dena.',steps:[]}]}
 w.fetch=async(url,opt)=>{w.calls.push([url]);return {ok:true,status:200,json:async()=>reply}}
 w.enqueue({id,title:'Voice note',date:'2026-12-16',text},'text')
 await idle(w)
 assert.deepEqual(JSON.parse(w.eval('JSON.stringify(db.tasks.map(t=>t.title).sort())')),['Change logo','Create pages'])
 // The user edits one task (adds history); the other stays untouched.
 w.eval("(()=>{const t=db.tasks.find(t=>t.title==='Create pages');t.history=['edited'];t.owner='Neha';save()})()")
 reply={...reply,tasks:[{title:'Design Ayurveda clinic logo with the brand name',details:'Create a new logo that shows the name "Ayurveda". Not specified in the meeting: colours.',owner:'Neha',date:'',quote:'Rahul: Neha, logo bana do Ayurveda naam ke saath.',steps:['Collect references','Draft 3 options','Share for approval']}]}
 w.scanPast();w.scanNow();await idle(w)
 const titles=JSON.parse(w.eval('JSON.stringify(db.tasks.map(t=>t.title).sort())'))
 assert.deepEqual(titles,['Create pages','Design Ayurveda clinic logo with the brand name'],'vague untouched task replaced, edited task kept')
 const logo=JSON.parse(w.eval("JSON.stringify(db.tasks.find(t=>t.title.startsWith('Design')))"))
 assert.match(logo.notes,/shows the name "Ayurveda"/);assert.equal(logo.autoNotes,logo.notes);assert.equal(logo.checks.length,3)
 render=w.eval("taskList(db.tasks)")
 assert.match(render,/class="desc">Create a new logo/)
})
let render
// Review fixes: re-analysis never loses user work.
const L=['Rahul: Akshit kal logo design kar dena with new brand name.','Rahul: Logo ka colour blue rakhna.','Rahul: Someone should book the hall tomorrow.','Rahul: Neha report ready karo Friday tak.'],RT=L.join('\n')
const row=(title,quote,owner='',details='')=>({title,owner,date:'',quote,details,steps:[]})
const json=s=>JSON.parse(s)
test('quick-review assignment, links from other meetings and zero-match or partial Cloud replies never delete tasks; failed re-analysis keeps Cloud notes',async t=>{
 const w=cloudApp(t),id='00000000-0000-4000-8000-000000000021',other='00000000-0000-4000-8000-000000000022'
 let reply={summary:['Logo and hall'],decisions:[],questions:[],blockers:[],tasks:[row('Design logo',L[0]),row('Book the hall',L[2]),row('Prepare report',L[3],'Neha')]}
 w.fetch=async url=>{w.calls.push(url);return typeof reply==='function'?reply():{ok:true,status:200,json:async()=>reply}}
 w.enqueue({id,title:'Clinic',date:'2026-12-16',text:RT},'text');await idle(w)
 assert.equal(w.eval('db.tasks.length'),3)
 const ids=json(w.eval("JSON.stringify(Object.fromEntries(db.tasks.map(t=>[t.title,t.id])))"))
 // Item 1: assign the logo task from quick review (no edit history). Item 6: another meeting links the hall task.
 w.quickReview()
 const rows=[...w.document.querySelectorAll('#pop .assign strong')].map(s=>s.textContent),i=rows.indexOf('Design logo')
 w.document.getElementById('own'+i).value='Vikram';w.assignNow()
 assert.equal(w.eval(`get('${ids['Design logo']}').owner`),'Vikram')
 w.eval(`writeDb({...db,meetings:[...db.meetings,{id:'${other}',title:'Follow-up',date:'2026-12-17',text:'x',processed:true,related:['${ids['Book the hall']}','00000000-0000-4000-8000-0000000000ff']}]})`)
 // Item 2: every Cloud task fails the source check: an error, not an empty replacement. Item 5b: no Rules duplicates, Cloud notes kept.
 const before=w.eval('JSON.stringify(db.tasks)'),minutes=w.eval(`meet('${id}').minutes`)
 reply={summary:['x'],decisions:[],questions:[],blockers:[],tasks:[row('Design logo','NOT IN THE TRANSCRIPT','Akshit')]}
 w.reanalyse(id);await idle(w)
 assert.equal(w.eval('JSON.stringify(db.tasks)'),before,'tasks unchanged')
 let m=json(w.eval(`JSON.stringify(meet('${id}'))`))
 assert.equal(m.engine,'Cloud AI');assert.equal(m.minutes,minutes);assert.equal(m.job,'analysisError');assert.match(m.error,/did not match.*Previous notes kept/)
 // Cloud AI down while re-analysing: same, no Rules run.
 reply=()=>{throw Error('offline')}
 w.reanalyse(id);await idle(w)
 assert.equal(w.eval('JSON.stringify(db.tasks)'),before);assert.match(w.eval(`meet('${id}').error`),/unreachable.*Previous notes kept/)
 // Item 11: re-analysis from the paused state works. Partial result: kept and added, nothing replaced, visible note.
 reply={summary:['Logo'],decisions:[],questions:[],blockers:[],partial:2,tasks:[row('Design the clinic logo with the new brand name',L[0],'Akshit','Use the new name.')]}
 w.reanalyse(id);await idle(w)
 m=json(w.eval(`JSON.stringify(meet('${id}'))`))
 assert.equal(m.job,'');assert.match(m.error,/could not be analysed \(2 parts\) · Re-analyse/);assert.match(m.minutes,/could not be analysed \(2 parts\)/)
 for(const k of ['Design logo','Book the hall','Prepare report'])assert(w.eval(`!!get('${ids[k]}')`),k+' kept on a partial result')
 // Full result: only the untouched Neha task is replaced; the assigned and the linked tasks stay; no dangling links.
 reply={summary:['Logo'],decisions:[],questions:[],blockers:[],tasks:[row('Design clinic logo',L[0]),row('Book a hall for the launch',L[2]),row('Prepare the Friday report',L[3],'Neha','Numbers for Friday.')]}
 w.reanalyse(id);await idle(w)
 assert.equal(w.eval(`get('${ids['Design logo']}').owner`),'Vikram','quick-review assignment kept')
 assert(w.eval(`!!get('${ids['Book the hall']}')`),'linked from another meeting')
 assert(w.eval(`!get('${ids['Prepare report']}')`),'untouched task replaced')
 assert.equal(w.eval("db.tasks.filter(t=>t.title==='Prepare the Friday report').length"),1)
 assert.deepEqual(json(w.eval(`JSON.stringify(meet('${other}').related)`)),[ids['Book the hall']])
 assert(!w.eval(`meet('${id}').error`))
 const all=new Set(json(w.eval('JSON.stringify(db.tasks.map(t=>t.id))')))
 for(const x of json(w.eval('JSON.stringify(db.meetings)')))for(const r of x.related||[])assert(all.has(r),'no dangling related id')
})
test('edited tasks keep their edits on re-analysis; edited Cloud tasks are not duplicated when the quote grows; open editor saves are never lost',t=>{
 const w=cloudApp(t),id='00000000-0000-4000-8000-000000000031'
 const rep=(title,quote,owner='Akshit')=>`({tasks:[{title:${JSON.stringify(title)},owner:'${owner}',date:'',quote:${JSON.stringify(quote)},source:'${id}',project:'T',status:'To do',priority:'Normal',model:true,pc:true,notes:'cloud details',checks:[],review:${!owner}}],notes:[],decisions:[],questions:[],blockers:[],cloud:true,replace:true})`
 const rows=()=>json(w.eval('JSON.stringify(db.tasks.map(t=>[t.title,t.status,t.notes]))'))
 // 5a: a Cloud task the user touched; the next analysis quotes two lines and renames it.
 w.eval(`db=emptyDb();db.meetings=[{id:'${id}',title:'T',date:'2026-12-16',text:${JSON.stringify(RT)}}]`)
 w.eval(`processMeeting(meet('${id}'),undefined,${rep('Design clinic logo',L[0])})`)
 const cid=w.eval('db.tasks[0].id')
 w.toggle(cid);w.toggle(cid)
 assert.equal(w.eval(`get('${cid}').userEdited`),true,'toggling marks the task as touched')
 w.eval(`processMeeting(meet('${id}'),undefined,${rep('Design blue clinic logo',L[0]+'\n'+L[1])})`)
 assert.deepEqual(rows(),[['Design clinic logo','To do','cloud details']],'edited task kept, no duplicate')
 // 4: a Rules review task (owner left open) edited in the editor keeps title, notes, status and priority when a Cloud task matches its quote.
 w.eval(`db=emptyDb();processMeeting({id:'${id}',title:'T',date:'2026-12-16',text:${JSON.stringify(RT)}})`)
 const rid=w.eval(`db.tasks.find(t=>t.quote.includes('report')).id`),rtitle=w.eval(`get('${rid}').title`)
 assert.equal(w.eval(`get('${rid}').review`),true)
 w.edit(rid)
 w.document.getElementById('notes').value='Called venue, waiting for quote';w.document.getElementById('status').value='In progress';w.document.getElementById('priority').value='High'
 w.commitTask()
 w.eval(`processMeeting(meet('${id}'),undefined,${rep('Prepare the Friday report',L[3],'')})`)
 assert.deepEqual(json(w.eval(`JSON.stringify([get('${rid}').title,get('${rid}').notes,get('${rid}').status,get('${rid}').priority])`)),[rtitle,'Called venue, waiting for quote','In progress','High'])
 assert.equal(w.eval("db.tasks.filter(t=>/report/i.test(t.title)).length"),1)
 // 3: the editor is open while re-analysis runs: that task is not replaced, and the save lands.
 w.eval(`db=emptyDb();processMeeting({id:'${id}',title:'T',date:'2026-12-16',text:${JSON.stringify(RT)}})`)
 const eid=w.eval(`db.tasks.find(t=>t.quote.includes('logo design')).id`)
 w.edit(eid)
 w.eval(`processMeeting(meet('${id}'),undefined,${rep('Design clinic logo',L[0])})`)
 assert(w.eval(`!!get('${eid}')`),'open task not deleted')
 w.document.getElementById('notes').value='my important note';w.commitTask()
 assert.equal(w.eval(`get('${eid}').notes`),'my important note')
 // 3: the task vanished anyway (another tab or a delete): saving restores it with the edits instead of a silent loss.
 w.edit(eid)
 w.eval(`writeDb({...db,tasks:db.tasks.filter(t=>t.id!=='${eid}')})`)
 w.document.getElementById('status').value='Blocked';w.commitTask()
 assert.equal(w.eval(`get('${eid}').status`),'Blocked');assert.equal(w.eval(`get('${eid}').userEdited`),true)
 assert.match(w.document.getElementById('toast').textContent,/restored/)
 assert.equal(json(w.localStorage.karya).tasks.filter(x=>x.id===eid).length,1)
})
test('re-analyse: allowed from paused or failed states, refused only in flight with the real reason; Cloud AI consent is stated',async t=>{
 const w=cloudApp(t),id='00000000-0000-4000-8000-000000000041',asked=[]
 w.confirm=q=>{asked.push(q);return true}
 w.fetch=async url=>{w.calls.push(url);return {ok:true,status:200,json:async()=>({summary:[],decisions:[],questions:[],blockers:[],tasks:[row('Prepare report',L[3],'Neha')]})}}
 w.eval(`writeDb({...db,meetings:[{id:'${id}',title:'Clinic',date:'2026-12-16',text:${JSON.stringify(RT)},job:'failed',error:'Interrupted. Check usage before retrying.',media:true}]})`)
 for(const [job,msg] of [['sending',/being transcribed/],['text',/already queued/],['audio',/already queued/]]){
  w.eval(`patchMeeting('${id}',{job:'${job}'})`);w.reanalyse(id)
  assert.match(w.document.getElementById('toast').textContent,msg);assert.equal(w.calls.length,0)
 }
 for(const job of ['failed','analysisError','pcWait']){
  w.eval(`patchMeeting('${id}',{job:'${job}',error:'old'})`);w.reanalyse(id);await idle(w)
  assert.equal(w.eval(`meet('${id}').job`),'');assert(!w.eval(`meet('${id}').error`))
 }
 assert.deepEqual(w.calls,['/api/analyze','/api/analyze','/api/analyze'],'text only, never speech')
 assert(asked.length===3&&asked.every(q=>/Cloud AI \(NVIDIA\)/.test(q)&&/never audio/.test(q)),'re-analyse states where the transcript goes')
 w.scanPast();assert.match(w.document.getElementById('pop').textContent,/sent to Cloud AI \(NVIDIA\)/)
 w.captureSettings();assert.match(w.document.getElementById('pop').textContent,/Analysed with Cloud AI \(Cloudflare\)/)
 w.eval("storage.cloudAI='off'");w.captureSettings();assert.doesNotMatch(w.document.getElementById('pop').textContent,/Analysed with Cloud AI/)
})
test('Codex offline but Cloud AI succeeded: toast and engine say Cloud AI',async t=>{
 const w=cloudApp(t)
 w.eval("storage.karyaEngine='codex'")
 w.fetch=async url=>{w.calls.push(url);return {ok:true,status:200,json:async()=>({summary:[],decisions:[],questions:[],blockers:[],tasks:[row('Prepare report',L[3],'Neha')]})}}
 w.enqueue({id:'00000000-0000-4000-8000-000000000051',title:'Clinic',date:'2026-12-16',text:RT},'text');await idle(w)
 assert.equal(w.eval('db.meetings[0].engine'),'Cloud AI')
 assert.match(w.document.getElementById('toast').textContent,/^Codex offline · Cloud AI notes · 1 new tasks/)
})
