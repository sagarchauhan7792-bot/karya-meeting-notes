import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {store,nextJob} from '../services/queue.mjs'
test('VM queue survives restart, validates source and preserves concurrent changes',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'karya-test-'));t.after(()=>rmSync(dir,{recursive:true}))
 const db=store(dir),text='Neha कल intro भेजना'
 db.save(null,{one:{group:'meetings',data:{id:'one',title:'Weekly',date:'2026-12-16',text,relay:'pending'}}})
 assert.equal(db.save(null,{}),null)
 const out={summary:['Review'],decisions:[],tasks:[{title:'Send intro',owner:'Neha',quote:text,date:'2026-12-17'},{title:'Invented',quote:'absent'}]}
 assert(await nextJob(store(dir),async()=>out))
 assert.equal(await nextJob(db,async()=>out),false)
 const rows=Object.values(db.read().records);assert.equal(rows.length,2);assert.equal(rows[1].data.owner,'Neha')
 const x=db.read();x.records.one.data.relay='pending';db.save(x.version,x.records)
 assert.equal(await nextJob(db,async()=>{const y=db.read();y.records.one.data.text='Edited';db.save(y.version,y.records);return out}),false)
})
const id=n=>'0000000'+n+'-0000-4000-8000-000000000000'
const temp=t=>{const dir=mkdtempSync(join(tmpdir(),'karya-test-'));t.after(()=>rmSync(dir,{recursive:true}));return dir}
const meeting=(n,text)=>({group:'meetings',data:{id:id(n),title:'M'+n,date:'2026-12-16',text,relay:'pending'}})
test('permanent failures are marked failed, never re-analysed and do not block later meetings',async t=>{
 const db=store(temp(t))
 db.save(null,{[id(1)]:meeting(1,'x'.repeat(120001)),[id(2)]:meeting(2,'Rohit kal deck banao'),[id(3)]:meeting(3,'Neha kal report banao')})
 let calls=0
 const run=async({text})=>{calls++;return text.startsWith('Rohit')?{summary:[],decisions:[],tasks:[{title:'Deck',owner:'Rohit',quote:'invented',date:'',steps:[]}]}:{summary:['ok'],decisions:[],tasks:[]}}
 await assert.rejects(nextJob(db,run),e=>e.code==='too_long'&&e.failed&&e.meeting===id(1))
 assert.equal(calls,0)
 await assert.rejects(nextJob(db,run),e=>e.code==='invalid_source'&&e.failed)
 assert.equal(calls,1)
 assert(await nextJob(db,run));assert.equal(calls,2)
 assert.equal(await nextJob(db,run),false);assert.equal(calls,2)
 const r=db.read().records
 assert.deepEqual([r[id(1)].data.relay,r[id(1)].data.relayError,r[id(2)].data.relay,r[id(2)].data.relayError,r[id(3)].data.relay],['failed','too_long','failed','invalid_source',undefined])
})
test('transient failures back off, retry up to 3 times, then fail',async t=>{
 const db=store(temp(t))
 db.save(null,{[id(1)]:meeting(1,'Neha kal report banao')})
 let calls=0
 const run=async()=>{calls++;throw Error('timeout')}
 await assert.rejects(nextJob(db,run,0),e=>e.code==='timeout'&&!e.failed&&e.attempts===1)
 assert.equal(await nextJob(db,run,1000),false);assert.equal(calls,1)
 assert.equal(db.read().records[id(1)].data.relay,'pending')
 await assert.rejects(nextJob(db,run,1e9),e=>!e.failed&&e.attempts===2)
 await assert.rejects(nextJob(db,run,2e9),e=>e.failed&&e.attempts===3)
 assert.equal(await nextJob(db,run,3e9),false);assert.equal(calls,3)
 const d=db.read().records[id(1)].data
 assert.deepEqual([d.relay,d.relayError,d.relayAttempts],['failed','timeout',3])
})
test('recipient is not the owner; steps are clean strings',async t=>{
 const db=store(temp(t)),text='[00:12] Rohit: Neha को report भेज देना. Amit ji ko deck share karo. Priya kal intro bhejna'
 db.save(null,{[id(1)]:meeting(1,text)})
 const out={summary:[],decisions:[],tasks:[
  {title:'Send report',owner:'Neha',quote:'[00:12] Rohit: Neha को report भेज देना',date:'',steps:['a',5,'',null,'b'.repeat(200),'c','d','e','f','g']},
  {title:'Share deck',owner:'Amit',quote:'Amit ji ko deck share karo',date:'',steps:[]},
  {title:'Send intro',owner:'Priya',quote:'Priya kal intro bhejna',date:'',steps:[]}]}
 assert(await nextJob(db,async()=>out))
 const tasks=Object.values(db.read().records).filter(r=>r.group==='tasks').map(r=>r.data)
 assert.deepEqual(tasks.map(x=>[x.owner,x.review]),[['',true],['',true],['Priya',false]])
 assert.deepEqual(tasks[0].checks.map(x=>x.title),['a','b'.repeat(120),'c','d','e','f'])
})
test('store limit in bytes and backup fallback',async t=>{
 const dir=temp(t),db=store(dir)
 const v=db.save(null,{a:{t:'one'}})
 db.save(v,{a:{t:'two'}})
 assert.throws(()=>db.save(db.read().version,{a:'क'.repeat(1400000)}),e=>e.code==='too_large')
 writeFileSync(join(dir,'workspace.json'),'{broken')
 assert.equal(db.read().version,v)
})
test('server maps a spoken alias to the canonical owner via the synced roster; invalid roster is ignored',async t=>{
 const text='अक्षित कल intro भेजना. Neha kal deck banao'
 const out={summary:[],decisions:[],tasks:[{title:'Send intro',owner:'अक्षित',quote:'अक्षित कल intro भेजना',date:'2026-12-17'},{title:'Make deck',owner:'Neha',quote:'Neha kal deck banao',date:''}]}
 const run=async roster=>{
  const db=store(temp(t))
  db.save(null,{[id(1)]:meeting(1,text),roster})
  assert(await nextJob(db,async()=>out))
  return Object.values(db.read().records).filter(r=>r.group==='tasks'&&r.data.source).map(r=>r.data.owner)
 }
 assert.deepEqual(await run({group:'settings',data:{id:'roster',teamList:'Akshit=अक्षित\nNeha Sharma=Neha',updated:1}}),['Akshit','Neha Sharma'])
 assert.deepEqual(await run({group:'settings',data:{id:'roster',teamList:'Akshit=अक्षित'+' '.repeat(4000),updated:1}}),['अक्षित','Neha'])
 assert.deepEqual(await run({group:'tasks',data:{id:'roster',teamList:'Akshit=अक्षित'}}),['अक्षित','Neha'])
})
test('server links duplicates of open tasks instead of adding them again',async t=>{
 const db=store(temp(t)),text='Neha kal deck banao'
 db.save(null,{[id(1)]:meeting(1,text),[id(2)]:{group:'tasks',data:{id:id(2),title:'Make deck',owner:'Neha',date:'',status:'To do',priority:'Normal'}}})
 assert(await nextJob(db,async()=>({summary:[],decisions:[],tasks:[{title:'make deck',owner:'Neha',quote:text,date:''},{title:'Make deck',owner:'Neha',quote:text}]})))
 const r=db.read().records
 assert.equal(Object.values(r).filter(x=>x.group==='tasks').length,1)
 assert.deepEqual(r[id(1)].data.related,[id(2)])
})
test('accept.js loads in Node and applies the shared invariants',()=>{
 const A=createRequire(import.meta.url)('../apps/web/public/accept.js')
 const text='[01:02] Rohit: Neha को report भेज देना\nSpeaker 1: Priya kal intro bhejna'
 const {tasks,rejected}=A.acceptTasks({text,roster:'Priya Rao=Priya',existing:[{title:'Old',owner:'',date:'',status:'Done'}],rows:[
  {title:' Send report ',owner:'Neha',quote:'[01:02] Rohit: Neha को report भेज देना',date:'2026-02-31',steps:[' a ',3,'','b'.repeat(200),'c','d','e','f','g']},
  {title:'Send intro',owner:'Priya',quote:'Priya kal intro bhejna',date:'2026-12-17'},
  {title:'Send intro',owner:'Priya',quote:'Priya kal intro bhejna',date:'2026-12-17'},
  {title:'Ghost',owner:'Speaker 1',quote:'Speaker 1: Priya'},
  {title:'Invented',quote:'absent'},
  {title:'Old',owner:'',quote:'Priya kal intro bhejna',date:''}]})
 assert.deepEqual(tasks.map(x=>[x.title,x.owner,x.date,x.review]),[['Send report','','',true],['Send intro','Priya Rao','2026-12-17',false],['Ghost','','',true],['Old','','',true]])
 assert.deepEqual(tasks[0].checks.map(c=>c.title),['a','b'.repeat(120),'c','d','e','f'])
 assert.deepEqual(rejected.map(r=>r.reason),['duplicate','source'])
 assert(A.isRecipient('Amit ji ko deck share karo','Amit')&&!A.isRecipient('Amit deck share karo','Amit'))
 assert.equal(A.mapAlias('akshit','Akshit=अक्षित, HR=एचआर'),'Akshit');assert.equal(A.validDate('2026-12-17'),'2026-12-17');assert.equal(A.validDate('soon'),'')
})
test('speaker of a command is not its owner unless the line is first-person',()=>{
 const A=createRequire(import.meta.url)('../apps/web/public/accept.js')
 assert.equal(A.ownerFor('Rahul','Rahul: Aur Amit ko final report bhej dena Friday tak.'),'')
 assert.equal(A.ownerFor('Rahul','Rahul: Neha, tum kal tak draft bhej dena.'),'')
 assert.equal(A.ownerFor('Neha','Neha: Theek hai, main kal shaam tak bhej dungi.'),'Neha')
 assert.equal(A.ownerFor('Amit','[02:10] Amit: I will call the client on Monday.'),'Amit')
 assert.equal(A.ownerFor('Neha','Rahul: Neha, tum kal tak new pricing ka draft bana ke bhej dena.'),'Neha')
 // "mein" (Hindi "in") is not a first-person marker.
 assert.equal(A.ownerFor('Rahul','Rahul: Report meeting mein share karna.'),'')
})
test('spoken deadlines: "N din" counts only with mein/tak/baad/within, not as a duration',async()=>{
 const {readFileSync}=await import('node:fs')
 const src=readFileSync(new URL('../apps/web/public/actions.js',import.meta.url),'utf8').split('function extractMeeting')[0]
 const meetingDue=new Function(src+';return meetingDue')()
 const d='2026-12-17'
 assert.equal(meetingDue('Panchakarma package ka plan bhi bana lo, 7 din aur 14 din wala',d),'')
 assert.equal(meetingDue('3 din mein bhej dena',d),'2026-12-20')
 assert.equal(meetingDue('within 5 days please',d),'2026-12-22')
 assert.equal(meetingDue('2 दिन में',d),'2026-12-19')
 assert.equal(meetingDue('Friday tak bhejna',d),'2026-12-18')
 // Same weekday as the meeting (a Friday): next week, not the meeting day itself.
 assert.equal(meetingDue('Rahul tum Friday tak teen design options bana do','2026-12-18'),'2026-12-25')
 assert.equal(meetingDue('शुक्रवार तक भेजना','2026-12-18'),'2026-12-25')
 assert.equal(meetingDue('aaj Friday hai, aaj hi bhejna','2026-12-18'),'2026-12-18')
})
