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
 w.makeTask()
 assert(!w.document.getElementById("title"))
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
test('priority is escaped and malformed records are normalized, failed relay shows and retries',async t=>{
 const w=setup(t)
 w.eval("db.tasks.push({id:uid(),title:'x',status:'To do',priority:'<img src=x onerror=alert(1)>'})")
 w.go('Tasks')
 assert(!w.document.querySelector('#main img'))
 const id=w.eval('uid()'),bad={id,title:'Bad',status:'Nope',priority:'<b>x</b>',owner:7,date:'tomorrow',checks:[{title:'ok',done:1},'x',{title:2}],history:['a',3],related:['nope']}
 const row={group:'tasks',data:bad}
 assert(w.validRow(id,row))
 assert.deepEqual(JSON.parse(JSON.stringify(row.data)),{...bad,status:'To do',priority:'Normal',owner:'7',date:'',checks:[{title:'ok',done:false}],history:['a'],related:[]})
 const mid=w.eval('uid()'),failed={group:'meetings',data:{id:mid,title:'Relay',text:'Neha will send it.',date:'2026-12-16',relay:'failed',relayError:'timeout',relayAttempts:3,relayNext:1}}
 assert(w.validRow(mid,failed))
 assert.equal(failed.data.relay,'failed')
 const odd={group:'meetings',data:{id:mid,title:'Relay',text:'',relay:'bogus',analysis:{tasks:'no'}}}
 assert(w.validRow(mid,odd));assert.equal(odd.data.relay,undefined);assert.equal(odd.data.analysis,undefined)
 w.eval('db.meetings.push('+JSON.stringify(failed.data)+')')
 w.go('Meetings')
 assert.match(w.document.getElementById('main').textContent,/Analysis failed · Codex timed out/)
 w.meeting(mid)
 assert.match(w.document.getElementById('pop').textContent,/Analysis failed/)
 w.retryRelay(mid)
 assert.equal(w.eval('meet("'+mid+'").relay'),'pending')
 assert.equal(w.eval('"relayError" in meet("'+mid+'")||"relayAttempts" in meet("'+mid+'")||"relayNext" in meet("'+mid+'")'),false)
})
test('only one tab drains, recovery leaves another tab in-flight job alone (Web Locks)',async t=>{
 const held=new Set(),locks={async request(name,opt,cb){if(held.has(name))return cb(null);held.add(name);try{return await cb({name})}finally{held.delete(name)}},async query(){return {held:[...held].map(name=>({name}))}}}
 const a=setup(t),b=setup(t)
 for(const w of [a,b])Object.defineProperty(w.navigator,'locks',{value:locks,configurable:true})
 let release,calls=0
 a.fetch=()=>{calls++;return new Promise(r=>release=()=>r({ok:true,json:async()=>({text:'Riya will book a hotel tomorrow.'})}))}
 b.fetch=async()=>{calls++;throw Error('second tab must not transcribe')}
 a.files.set('m1',new Blob(['a'],{type:'audio/webm'}))
 a.eval("db.meetings.push({id:'m1',title:'A',date:day(),language:'hi',media:true,job:'audio'});drain()")
 for(let i=0;i<50&&a.eval("meet('m1').job")!=='sending';i++)await new Promise(r=>setTimeout(r,5))
 b.eval("db.meetings.push({id:'m1',title:'A',date:day(),media:true,job:'sending'},{id:'m2',title:'B',date:day(),text:'Neha will call HR today.',job:'text'})")
 b.recoverWork();await new Promise(r=>setTimeout(r,20))
 assert.equal(b.eval("meet('m1').job"),'sending')
 await b.drain()
 assert.equal(b.eval("meet('m2').job"),'text')
 release();await idle(a)
 assert.equal(calls,1)
 assert.equal(a.eval("meet('m1').job"),'')
 await b.drain();await idle(b)
 assert.equal(b.eval("meet('m2').processed"),true)
})
test('lease fallback blocks a second drainer, storage events reload the workspace',async t=>{
 const w=setup(t)
 w.localStorage.karyaDrain=JSON.stringify({tab:'other',until:Date.now()+30000})
 w.eval("db.meetings.push({id:'s',title:'S',date:day(),media:true,job:'sending'})");w.recoverWork()
 assert.equal(w.eval("meet('s').job"),'sending')
 w.eval("enqueue({id:'q',title:'Q',date:day(),text:'Riya will book a hotel tomorrow.'},'text')");await idle(w)
 assert.equal(w.eval("meet('q').job"),'text')
 w.localStorage.removeItem('karyaDrain')
 await w.drain();await idle(w)
 assert.equal(w.eval("meet('q').processed"),true)
 const other=JSON.stringify({tasks:[{id:w.eval('uid()'),title:'From tab two',status:'To do',priority:'Normal'}],meetings:[],ideas:[]})
 w.localStorage.karya=other
 w.dispatchEvent(new w.StorageEvent('storage',{key:'karya',newValue:other,storageArea:w.localStorage}))
 assert.equal(w.eval('db.tasks[0].title'),'From tab two')
 const d=setup(t,true),before=d.eval('db.tasks.length')
 d.dispatchEvent(new d.StorageEvent('storage',{key:'karya',newValue:other,storageArea:d.localStorage}))
 assert.equal(d.eval('db.tasks.length'),before)
})
test('received transcript is kept even if the job changed meanwhile, no second paid call',async t=>{
 const w=setup(t);let calls=0
 w.fetch=async()=>{calls++;w.eval("meet('x').job='failed'");return {ok:true,json:async()=>({text:'Riya will book a hotel tomorrow.'})}}
 w.files.set('x',new Blob(['a'],{type:'audio/webm'}))
 w.eval("storage.voiceTerms='yes';db.meetings.push({id:'x',title:'X',date:day(),language:'hi',media:true,job:'audio'})")
 await w.drain();await idle(w);w.recoverWork();await idle(w)
 assert.equal(calls,1)
 assert.match(w.eval("meet('x').text"),/hotel/)
 assert.notEqual(w.eval("meet('x').job"),'failed')
})
test('making a brain dump private or deleting it removes its meeting and tasks',async t=>{
 const w=setup(t)
 for(const finish of ['private','delete']){
  w.idea();w.document.getElementById('thought').value='Riya will book a hotel tomorrow.'
  w.storeIdea();await idle(w)
  assert.equal(w.eval('db.meetings.length'),1);assert.equal(w.eval('db.tasks.length'),1)
  const id=w.eval('db.ideas[0].id')
  w.idea(id)
  if(finish==='private'){w.document.getElementById('kind').value='Private note';w.storeIdea()}else w.delIdea()
  await idle(w)
  assert.equal(w.eval('db.meetings.length+db.tasks.length'),0)
  if(finish==='private'){assert.equal(w.eval('db.ideas[0].meetingId'),undefined);w.eval('db.ideas=[]')}
 }
 assert.equal(w.eval('db.ideas.length'),0)
})
test('save keeps analysis unless the transcript changed, audio-only meetings save title',async t=>{
 const w=setup(t);let calls=0
 w.fetch=async()=>{calls++;throw Error()}
 await w.batchFiles([new File(['Riya will book a hotel tomorrow.'],'Trip.txt')],'2026-12-16');await idle(w)
 const id=w.eval('db.meetings[0].id'),minutes=w.eval('db.meetings[0].minutes')
 w.eval("db.tasks[0].owner='Custom'")
 w.meeting(id);w.document.getElementById('title').value='Renamed'
 await w.storeMeeting('auto');await idle(w)
 assert.equal(w.eval('db.meetings[0].title'),'Renamed');assert(!w.eval('db.meetings[0].job'))
 assert.equal(w.eval('db.meetings[0].minutes'),minutes);assert.equal(w.eval('db.tasks[0].owner'),'Custom')
 w.meeting(id);w.document.getElementById('trans').value='Riya will book a hotel tomorrow.\nNeha will call HR today.'
 await w.storeMeeting('auto');await idle(w)
 assert.equal(w.eval('db.tasks.length'),2)
 w.eval("db.meetings.push({id:'audio',title:'Voice',date:day(),media:true,text:''})")
 w.meeting('audio');w.document.getElementById('title').value='Voice renamed'
 await w.storeMeeting('auto')
 assert.equal(w.eval("meet('audio').title"),'Voice renamed');assert.equal(w.eval("meet('audio').job"),undefined)
 assert.equal(calls,0)
})
test('sync restores local hash for every meeting, new cloud rows come first, 413 stops retries',async t=>{
 const w=setup(t)
 const local=w.eval('uid()'),remote=w.eval('uid()')
 w.eval("db.meetings.push({id:'"+local+"',title:'Imported',text:'Notes',date:'2026-12-15',hash:'abc',processed:true});storage.syncEnabled='yes'")
 const records={[remote]:{group:'meetings',data:{id:remote,title:'From phone',text:'Hi',date:'2026-12-16'}}}
 w.fetch=async(url,opt)=>{const d=JSON.parse(opt.body);return d.read?{ok:true,status:200,json:async()=>({records,version:'1'})}:{ok:true,status:200,json:async()=>({version:'2'})}}
 await w.syncNow()
 assert.match(w.eval('syncMessage'),/^Synced/)
 assert.deepEqual(JSON.parse(w.eval('JSON.stringify(db.meetings.map(m=>m.id))')),[remote,local])
 assert.equal(w.eval("meet('"+local+"').hash"),'abc')
 w.fetch=async()=>({ok:false,status:413,json:async()=>({error:'Workspace too large'})})
 await w.syncNow()
 assert.match(w.eval('syncMessage'),/Workspace too large/)
 let n=0;w.fetch=async()=>{n++;throw Error()}
 await w.syncNow();assert.equal(n,0)
})
test('sync base is one hash per record (old full-copy base migrated); a meeting in progress is not re-sent; storage meter',async t=>{
 const w=setup(t)
 const a=w.eval('uid()'),b=w.eval('uid()')
 w.eval("db.meetings.push({id:'"+a+"',title:'Weekly',text:'Neha kal deck bhejegi. '.repeat(2000),date:'2026-12-15',processed:true},{id:'"+b+"',title:'Voice',text:'Old',date:'2026-12-15',processed:true});storage.karya=JSON.stringify(db);storage.syncEnabled='yes'")
 const rows=w.snapshot()
 // Base written by the previous version: full records.
 w.localStorage.syncBase=JSON.stringify(rows)
 let cloud={records:JSON.parse(JSON.stringify(rows)),version:'1'},writes=0
 w.fetch=async(url,opt)=>{const d=JSON.parse(opt.body);if(!d.read){writes++;cloud={records:d.records,version:String(Number(cloud.version)+1)}}return {ok:true,status:200,json:async()=>d.read?{records:JSON.parse(JSON.stringify(cloud.records)),version:cloud.version}:{version:cloud.version}}}
 await w.syncNow()
 assert.match(w.eval('syncMessage'),/^Synced/);assert.equal(writes,0,'unchanged data is not re-sent after the base format changes')
 const base=JSON.parse(w.localStorage.syncBase)
 assert.deepEqual(Object.keys(base).sort(),Object.keys(rows).sort())
 assert(Object.values(base).every(v=>typeof v==='string'&&v.length<20))
 assert(w.localStorage.syncBase.length<200,'base is tiny compared with the workspace')
 // A local edit is sent; a remote edit is received.
 w.eval("db.meetings.find(m=>m.id==='"+a+"').title='Weekly sync';storage.karya=JSON.stringify(db)")
 await w.syncNow();assert.equal(writes,1);assert.equal(cloud.records[a].data.title,'Weekly sync')
 cloud.records[b].data.title='Renamed on phone';cloud.version='9'
 await w.syncNow();assert.equal(w.eval("meet('"+b+"').title"),'Renamed on phone');assert.equal(writes,1)
 // Meeting b is being re-transcribed here (local edit in flight) while the phone deletes it: the delete wins in the cloud, nothing is re-sent.
 w.eval("Object.assign(meet('"+b+"'),{job:'pcWait',title:'Half done'});storage.karya=JSON.stringify(db)")
 delete cloud.records[b];cloud.version='10'
 await w.syncNow()
 assert.equal(cloud.records[b],undefined);assert.equal(writes,1)
 assert.equal(w.eval("meet('"+b+"').title"),'Half done','the local meeting in progress is kept')
 // Storage meter in Browser sync.
 w.syncView()
 assert.match(w.document.getElementById('storageUse').textContent,/^Device storage: 0\.\d of about 5\.2 million characters \(\d+%\)\.$/)
 w.localStorage.filler='x'.repeat(4300000)
 w.syncView();assert.match(w.document.getElementById('storageUse').textContent,/Almost full: export a backup/)
})
test('unassigned owner button lists only tasks without an owner',t=>{
 const w=setup(t)
 w.eval("db.tasks.push({id:uid(),title:'Owned',owner:'Neha',status:'To do',priority:'Normal'},{id:uid(),title:'Loose',owner:'',status:'To do',priority:'Normal'})")
 w.go('Home')
 const button=[...w.document.querySelectorAll('.owner')].find(b=>b.textContent.includes('Unassigned'))
 button.click()
 const list=w.document.getElementById('list').textContent
 assert(list.includes('Loose'));assert(!list.includes('Owned'))
})
test('browser model accepts up to six trimmed steps',async t=>{
 const w=setup(t)
 w.LanguageModel={availability:async()=>'available',create:async()=>({prompt:async()=>JSON.stringify([{line:1,title:'Prepare script',steps:[' a ','b','c','d','e','f','g','']}]),destroy(){}})}
 await w.batchFiles([new File(['Neha, prepare the script today.'],'Campaign.txt')],'2026-12-16');await idle(w)
 assert.deepEqual(JSON.parse(w.eval('JSON.stringify(db.tasks[0].checks.map(c=>c.title))')),['a','b','c','d','e','f'])
})
test('rules engine leaves a ji-ko recipient for review',async t=>{
 const w=setup(t)
 await w.batchFiles([new File(['Amit ji ko report bhej dena.'],'R.txt')],'2026-12-16');await idle(w)
 assert.equal(w.eval('db.tasks.filter(t=>t.owner==="Amit").length'),0)
})
test('team roster syncs between browsers, newest edit wins, invalid roster rejected',async t=>{
 const cloud={records:{},version:0}
 const api=async(url,opt)=>{const d=JSON.parse(opt.body);if(!d.read){cloud.records=d.records;cloud.version++}return {ok:true,status:200,json:async()=>d.read?{records:JSON.parse(JSON.stringify(cloud.records)),version:String(cloud.version)}:{version:String(cloud.version)}}}
 const a=setup(t),b=setup(t)
 for(const w of [a,b]){w.fetch=api;w.localStorage.syncEnabled='yes'}
 a.localStorage.teamList='Akshit=अक्षित';a.localStorage.teamListAt='100'
 await a.syncNow()
 assert.deepEqual(cloud.records.roster,{group:'settings',data:{id:'roster',teamList:'Akshit=अक्षित',updated:100}})
 await b.syncNow()
 assert.equal(b.localStorage.teamList,'Akshit=अक्षित');assert.equal(b.localStorage.teamListAt,'100')
 b.captureSettings();b.document.getElementById('names').value='Akshit=अक्षित, HR=एचआर';b.applyCapture()
 await b.syncNow()
 // A concurrent but older edit in the first browser loses to the newer one.
 a.localStorage.teamList='Stale=old';a.localStorage.teamListAt='150'
 await a.syncNow()
 assert.match(a.eval('syncMessage'),/^Synced/)
 assert.equal(a.localStorage.teamList,'Akshit=अक्षित, HR=एचआर')
 assert.equal(cloud.records.roster.data.teamList,'Akshit=अक्षित, HR=एचआर')
 assert.equal(a.validRow('roster',{group:'settings',data:{id:'roster',teamList:5}}),false)
 assert.equal(a.validRow('roster',{group:'tasks',data:{id:'roster',title:'x',teamList:''}}),false)
 assert.equal(a.validRow(a.eval('uid()'),{group:'settings',data:{id:'roster',teamList:''}}),false)
 cloud.records.roster.data.teamList='x'.repeat(4001)
 await a.syncNow()
 assert.match(a.eval('syncMessage'),/Invalid cloud record/)
 assert.equal(a.localStorage.teamList,'Akshit=अक्षित, HR=एचआर')
})
test('edit form opened before another tab saved: notice shown, save merges only changed fields',t=>{
 const w=setup(t),id=w.eval('uid()'),mid=w.eval('uid()')
 w.eval("db.tasks.push({id:'"+id+"',title:'Draft deck',owner:'',status:'To do',priority:'Normal',notes:'',checks:[{title:'Outline',done:false},{title:'Slides',done:false}]});db.meetings.push({id:'"+mid+"',title:'Weekly',date:'2026-12-16',text:'Old notes',processed:true});save()")
 const otherTab=change=>{const next=JSON.parse(w.localStorage.karya);change(next);const raw=JSON.stringify(next);w.localStorage.karya=raw;w.dispatchEvent(new w.StorageEvent('storage',{key:'karya',newValue:raw,storageArea:w.localStorage}))}
 w.edit(id)
 w.document.getElementById('owner').value='Riya'
 w.document.getElementById('sub1').checked=true
 assert(!w.document.getElementById('staleNote'))
 otherTab(d=>{Object.assign(d.tasks[0],{title:'Final deck',notes:'From tab two',priority:'High'});d.tasks[0].checks[0].done=true})
 assert.match(w.document.getElementById('staleNote').textContent,/Changed in another tab/)
 w.commitTask()
 const x=JSON.parse(w.localStorage.karya).tasks.find(t=>t.id===id)
 assert.deepEqual([x.title,x.owner,x.notes,x.priority,x.checks.map(c=>c.done)],['Final deck','Riya','From tab two','High',[true,true]])
 w.edit(id)
 otherTab(d=>{d.tasks.find(t=>t.id===id).status='Blocked'})
 w.reloadEditor()
 assert.equal(w.document.getElementById('status').value,'Blocked');assert(!w.document.getElementById('staleNote'))
 w.eval('closePop()')
 w.meeting(mid)
 w.document.getElementById('title').value='Weekly sync'
 otherTab(d=>{d.meetings.find(m=>m.id===mid).text='New notes from tab two'})
 assert(w.document.getElementById('staleNote'))
 w.storeMeeting('auto')
 const m=JSON.parse(w.localStorage.karya).meetings.find(m=>m.id===mid)
 assert.deepEqual([m.title,m.text,m.job],['Weekly sync','New notes from tab two',undefined])
})
test('meeting summary and per-person task messages for WhatsApp',t=>{
 const w=setup(t),m=w.eval('uid()')
 const minutes=['Meeting · 2026-12-18','','Key points','• Noida branch signage is not final.','• Panchakarma starts with a 7-day detox.','','Decisions','• Rent stays under 45,000.','','Action items','• ignored here','','Open questions','• When is the launch?'].join('\n')
 w.eval("db.meetings.push({id:'"+m+"',title:'Noida branch',date:'2026-12-18',text:'x',processed:true,minutes:"+JSON.stringify(minutes)+"})")
 w.eval("db.tasks.push({id:uid(),source:'"+m+"',title:'Design three signage options',owner:'Rahul',date:'2026-12-25',status:'To do',priority:'Normal',notes:'Green and white, name Jeevan Ayurveda in large letters.',checks:[{title:'Draft three layouts',done:false},{title:'Share with Aman',done:false},{title:'Old step',done:true}]},{id:uid(),source:'"+m+"',title:'Send agreement draft to landlord',owner:'Sunita',date:'2026-12-19',status:'To do',priority:'Normal'},{id:uid(),source:'"+m+"',title:'Book venue',owner:'Rahul',status:'Done',priority:'Normal'},{id:uid(),source:'"+m+"',title:'Needs owner',owner:'',review:true,status:'To do',priority:'Normal'})")
 w.meeting(m)
 const share=[...w.document.querySelectorAll('#pop button')].find(b=>b.textContent.includes('Share on WhatsApp'));assert(share)
 share.click()
 const text=w.document.getElementById('draft').value
 assert.match(text,/^\*Noida branch\* · /)
 assert.match(text,/\*Key points\*\n• Noida branch signage is not final\.\n• Panchakarma starts/)
 assert.match(text,/\*Decisions\*\n• Rent stays under 45,000\./)
 assert.match(text,/\*Action items\*\n1\. Design three signage options — Rahul · due .+\n2\. Send agreement draft to landlord — Sunita · due /)
 assert.match(text,/Done: Book venue/);assert.match(text,/\*Open questions\*\n• When is the launch\?/)
 assert(!text.includes('ignored here')&&!text.includes('Needs owner'),'tasks waiting for review are left out')
 const people=[...w.document.querySelectorAll('#pop .chip')].map(b=>b.textContent)
 assert.deepEqual(people,['Rahul · 1','Sunita · 1','Whole meeting'])
 w.personDraft(0)
 const rahul=w.document.getElementById('draft').value
 assert.match(rahul,/^Hi Rahul, your action items from \*Noida branch\*/)
 assert.match(rahul,/1\. \*Design three signage options\* · due .+\nGreen and white, name Jeevan Ayurveda in large letters\.\n   - Draft three layouts\n   - Share with Aman\n/)
 assert(!rahul.includes('Old step')&&!rahul.includes('Book venue'))
 let opened='';w.open=u=>{opened=u}
 w.shareDraft();assert(opened.startsWith('https://wa.me/?text='));assert.equal(decodeURIComponent(opened.split('text=')[1]),rahul)
 w.meetingDraft();assert.equal(w.document.getElementById('draft').value,text)
})
test('calendar link carries the task details and source quote',t=>{
 const w=setup(t),id=w.eval('uid()')
 w.eval("db.tasks.push({id:'"+id+"',title:'Send agreement draft',owner:'Sunita',date:'2026-12-19',status:'To do',priority:'Normal',notes:'Rent must stay under 45,000.',quote:'Aman: Sunita kal tak draft bhejo.'})")
 w.edit(id);let opened='';w.open=u=>{opened=u}
 w.calendar()
 const u=new URL(opened)
 assert.equal(u.searchParams.get('text'),'Send agreement draft');assert.equal(u.searchParams.get('dates'),'20261219/20261220')
 assert.equal(u.searchParams.get('details'),'Rent must stay under 45,000.\n\nSource: Aman: Sunita kal tak draft bhejo.')
})
