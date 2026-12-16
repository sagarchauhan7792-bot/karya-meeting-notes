const app=require('./browser.cjs'),assert=require('node:assert/strict'),test=require('node:test')
function setup(t,demo=false){
 const w=app(demo)
 t.after(()=>w.close())
 w.files=new Map()
 w.eval('mediaStore=async(id,b)=>b===undefined?files.get(id):files.set(id,b)')
 return w
}
async function idle(w){
 for(let i=0;i<300;i++){if(!w.eval('running'))return;await new Promise(r=>setTimeout(r,10))}
 throw Error('Queue stalled')
}
test('15 meetings, duplicate, negatives, owner counts, demo isolation',t=>{
 const w=setup(t,true)
 assert.equal(w.eval('db.meetings.length'),15)
 assert.equal(w.eval('db.tasks.length'),13)
 assert.equal(w.eval('waiting().length'),2)
 assert.equal(w.eval('db.tasks.filter(x=>x.owner).length'),11)
 assert.equal(w.eval('db.meetings.filter(x=>x.related.length).length'),1)
 assert.equal(w.eval("db.tasks.filter(t=>/invoice|cancelled|already/i.test(t.title)).length"),0)
 w.quickReview()
 w.document.querySelector('#own0').value='Neha'
 w.assignNow()
 assert.equal(w.eval('waiting().length'),1)
 assert.equal(w.localStorage.length,0)
})
test('15 audio jobs and duplicate file, one failure, retry, sequential processing',async t=>{
 const w=setup(t),rows=w.eval('samples')
 let count=0,inflight=0,high=0
 w.fetch=async(path,opts)=>{
   assert(path.startsWith('/api/scribe?ext=wav&lang=hi'))
   count++;high=Math.max(++inflight,high)
   await new Promise(r=>setTimeout(r,10))
   inflight--
   const i=parseInt(opts.body.name)
   if(i===3&&count<=15)return {ok:false,status:429}
   return {ok:true,json:async()=>({text:rows[i][1]})}
 }
 const files=Array.from(rows,([title],i)=>new File([title],i+'.wav',{type:'audio/wav'}))
 await w.batchFiles([...files,files[0]],'2026-12-16')
 await idle(w)
 assert.equal(count,15);assert.equal(high,1)
 assert.equal(w.eval('db.meetings.length'),15)
 assert.equal(w.eval('outstanding().length'),1)
 assert.equal(w.eval("db.meetings.filter(m=>m.processed).length"),14)
 assert.equal(w.files.size,15)
 w.retryJob(w.eval('outstanding()[0].id'))
 await idle(w)
 assert.equal(w.eval('outstanding().length'),0)
 assert.equal(count,16)
 assert.equal(w.eval('db.tasks.length'),13)
 assert.equal(w.eval('db.tasks.find(x=>x.owner==="Gaurav").date'),'2026-12-16')
 assert.equal(w.eval('db.tasks.find(x=>x.owner==="सुमन").date'),'2026-12-16')
 assert.equal(w.eval('db.tasks.find(x=>x.owner==="HR"&&x.title.includes("कल")).date'),'2026-12-17')
})
test('already transcribed text bypasses speech and stays idempotent',async t=>{
 const w=setup(t)
 let calls=0
 w.fetch=async()=>{calls++;throw Error()}
 await w.batchFiles([new File(['HR कल तक रिपोर्ट भेज देना।'],'Brief.txt')],'2026-12-16')
 await idle(w)
 w.eval("enqueue(db.meetings[0],'text')")
 await idle(w)
 assert.equal(calls,0);assert.equal(w.eval('db.tasks.length'),1)
 assert.equal(w.eval('db.tasks[0].owner'),'HR')
})
test('sync excludes recordings and private ideas, preserves concurrent edits',t=>{
 const w=setup(t,true)
 w.eval("db.ideas.push({id:uid(),text:'personal',private:true});db.meetings[0].media=true")
 const rows=w.snapshot()
 assert(!JSON.stringify(rows).includes('personal'))
 assert(!Object.values(rows).some(r=>r.data.media))
 const key=Object.keys(rows)[0],a=structuredClone(rows),b=structuredClone(rows)
 a[key].data.title='First';b[key].data.title='Second'
 assert.equal(Object.keys(w.mergeRecords(rows,a,b)).length,Object.keys(rows).length+1)
})
test('invalid formats and interrupted speech do not trigger a paid retry',async t=>{
 const w=setup(t)
 let calls=0;w.fetch=async()=>{calls++}
 w.eval("db.meetings.push({id:uid(),job:'sending',media:true,title:'test',date:day(),text:''});recoverWork()")
 await w.batchFiles([new File([],'empty.wav'),new File(['invalid'],'data.json')],'2026-12-16')
 await idle(w);assert.equal(calls,0);assert.equal(w.eval('db.meetings[0].job'),'failed')
})
test('all pages and daily report render',t=>{
 const w=setup(t,true)
 for(const section of ['Home','Meetings','Tasks','Ideas','More']){w.go(section);assert(w.document.getElementById('main').textContent.length>8)}
 w.report(1);assert(w.document.getElementById('pop').textContent.includes('15'))
})
test('browser model steps, fall back when model fails',async t=>{
 const w=setup(t)
 w.LanguageModel={availability:async()=>'available',create:async()=>({prompt:async()=>JSON.stringify([{line:1,title:'Prepare script',steps:['Draft','Review']}]),destroy(){}})}
 await w.batchFiles([new File(['Neha, prepare the script today.'],'Campaign.txt')],'2026-12-16')
 await idle(w)
 assert.equal(w.eval('db.tasks[0].checks.length'),2)
 w.edit(w.eval('db.tasks[0].id'))
 w.document.querySelector('#sub0').checked=true
 w.commitTask()
 assert.equal(w.eval('db.tasks[0].checks[0].done'),true)
 w.LanguageModel.create=async()=>{throw Error()}
 await w.batchFiles([new File(['Neha, send the new photos today.'],'Photos.txt')],'2026-12-16')
 await idle(w)
 assert.equal(w.eval('db.tasks.length'),2)
})
test('stale jobs stay local, private ideas stay out of search, demo cannot sync',async t=>{
 const w=setup(t,true)
 w.eval("db.ideas.push({private:true,text:'private fixture'});db.meetings[0].job='sending'")
 assert(!JSON.stringify(w.snapshot()).includes('sending'))
 assert(!JSON.stringify(w.meetingEvidence('private')).includes('private fixture'))
 await assert.rejects(w.sendSync({read:true}))
})
test('record, finish, auto save, review owner and retain source',async t=>{
 const w=setup(t)
 let stop=false,calls=0
 w.navigator.mediaDevices={getUserMedia:async()=>({getTracks:()=>[{stop:()=>stop=true}]})}
 w.MediaRecorder=class{start(){this.state='recording'}stop(){this.ondataavailable({data:new Blob(['test'])});return this.onstop()}}
 w.fetch=async()=>{calls++;return {ok:true,json:async()=>({text:'Please send the invite tomorrow.'})}}
 w.localStorage.voiceTerms='yes'
 await w.record()
 await w.eval('rec.stop()')
 await idle(w)
 assert(stop)
 assert.equal(calls,1)
 assert.equal(w.eval('waiting().length'),1)
 assert.equal(w.eval('db.meetings[0].id===db.tasks[0].source'),true)
 w.quickReview()
 w.document.querySelector('#own0').value='Riya'
 w.assignNow()
 assert.equal(w.eval('openTasks()[0].owner'),'Riya')
})
test('briefing and per-owner follow-ups show expected day without sending messages',t=>{
 const w=setup(t,true)
 w.dailyBrief()
 const text=w.document.querySelector('#pop').textContent
 assert(text.includes('15 meetings'))
 assert(text.includes('Decisions'))
 w.agenda()
 assert(w.document.querySelector('#pop').textContent.includes('Draft message'))
 w.draftFor(0)
 assert(w.document.getElementById('draft').value.includes('please share progress'))
})
test('reminders stay disabled by default, show only once per day when enabled',t=>{
 const w=setup(t)
 w.eval("db.tasks.push({id:uid(),title:'Today',date:day(),status:'To do'})")
 w.briefAlert()
 assert(!w.document.getElementById('pop').open)
 w.localStorage.dailyTime='00:00'
 w.briefAlert()
 assert(w.document.getElementById('pop').open)
 w.eval('closePop()');w.briefAlert()
 assert(!w.document.getElementById('pop').open)
})
test('scan previous transcripts twice, retain user edits without another upload',async t=>{
 const w=setup(t)
 let calls=0
 w.fetch=()=>{calls++;throw Error()}
 w.eval("db.meetings.push({id:uid(),title:'Last sync',text:'Riya will book a hotel tomorrow.',date:day(),processed:true})")
 w.scanPast();w.scanNow();await idle(w)
 w.eval("db.tasks[0].owner='Custom'")
 w.scanPast();w.scanNow();await idle(w)
 assert.equal(w.eval('db.tasks.length'),1)
 assert.equal(w.eval('db.tasks[0].owner'),'Custom')
 assert.equal(calls,0)
})
test('private brain dump never populates meetings or tasks',t=>{
 const w=setup(t)
 w.idea()
 w.document.getElementById('kind').value='Private note'
 w.document.getElementById('thought').value='Please send the proposal'
 w.ideaTasks()
 w.storeIdea()
 assert.equal(w.eval('db.tasks.length+db.meetings.length'),0)
 assert.equal(w.eval('db.ideas.length'),1)
})
test('audio is available after reopening IndexedDB, then deleted on request',async t=>{
 const w=app()
 t.after(()=>w.close())
 w.indexedDB=require('fake-indexeddb').indexedDB
 const id=w.eval('uid()')
 await w.mediaStore(id,new Blob(['test audio'],{type:'audio/webm'}))
 const b=await w.mediaStore(id)
 assert.equal(await b.text(),'test audio')
 await w.mediaStore(id,null)
 assert.equal(await w.mediaStore(id),undefined)
})
test('old failed WebM recovers once, saves notes and task, no manual panel',async t=>{
 const w=setup(t)
 let calls=0
 const result=process.env.SPEECH_RESULT?JSON.parse(require('fs').readFileSync(process.env.SPEECH_RESULT,'utf8')):{text:'Please send the marketing report tomorrow morning.'}
 w.fetch=async()=>{calls++;return {ok:true,json:async()=>result}}
 w.files.set('old',new Blob([new Uint8Array(95875)],{type:'audio/webm'}))
 w.eval("storage.voiceTerms='yes';db.meetings.push({id:'old',title:'Meeting',date:'2026-12-16',language:'hi',media:true,job:'failed',error:'ElevenLabs returned error 502.'})")
 w.recoverWork();await idle(w);w.recoverWork();await idle(w)
 assert.equal(calls,1)
 assert(w.eval('JSON.parse(storage.karya).meetings[0].minutes'))
 assert.equal(w.eval('db.tasks.length'),1)
 assert.equal(w.eval('db.tasks[0].date'),'2026-12-17')
 w.meeting('old')
 assert(!w.document.querySelector('#scribeStart'))
 assert.match(w.document.querySelector('#pop').textContent,/marketing report/i)
})
test('audio only and new transport failures do not cause automatic rebilling',async t=>{
 const w=setup(t);let calls=0
 w.fetch=async()=>{calls++;return {ok:false,status:502}}
 w.files.set('old',new Blob(['a'],{type:'audio/webm'}))
 w.eval("storage.voiceTerms='yes';storage.captureMode='Save audio only';db.meetings.push({id:'old',title:'Meeting',date:day(),language:'hi',media:true,job:''})")
 w.recoverWork();await idle(w);assert.equal(calls,0)
 w.eval("storage.captureMode='Hindi / Hinglish'")
 w.recoverWork();await idle(w);w.reopen('old');w.recoverWork();await idle(w)
 assert.equal(calls,1);assert.equal(w.eval("meet('old').job"),'failed')
})
test('ordinary idea save extracts tasks',async t=>{
 const w=setup(t);w.idea();w.document.getElementById('thought').value='Riya will book a hotel tomorrow.'
 w.storeIdea();await idle(w)
 assert.equal(w.eval('db.tasks[0].owner'),'Riya')
})
