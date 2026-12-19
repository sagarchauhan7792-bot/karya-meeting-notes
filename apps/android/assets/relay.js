const relayOn=()=>localStorage.codexRelay==='on'
const relayRows=()=>db.meetings.filter(m=>m.relay==='pending'&&!m.sample&&!m.private)
const relayFailed=()=>db.meetings.filter(m=>m.relay==='failed')
const relayTask=t=>{
 if(typeof t.title!=='string'||!t.title.trim()||!states.includes(t.status)||t.owner!=null&&typeof t.owner!=='string')return null
 const checks=Array.isArray(t.checks)?t.checks.filter(c=>typeof c?.title==='string'&&typeof c.done==='boolean').map(c=>({title:c.title,done:c.done})):undefined
 return {...t,owner:t.owner||'',date:typeof t.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(t.date)?t.date:'',priority:['Normal','High','Low'].includes(t.priority)?t.priority:'Normal',checks}
}
// The synced team roster (group 'settings', id 'roster'). A newer copy replaces local aliases; it passes through uploads unchanged.
function applyRoster(r){
 const d=r?.group==='settings'&&r.data
 if(!d||d.id!=='roster'||typeof d.teamList!=='string'||d.teamList.length>4000||!Number.isSafeInteger(d.updated)||d.updated<=(Number(localStorage.teamListAt)||0))return
 localStorage.teamList=d.teamList;localStorage.teamListAt=String(d.updated)
}
let relayBusy=false,relayMsg='',relayPending
function relayButton(){return btn('Phone & PC · '+relayRows().length+' waiting','relayPanel()','btn wide')}
function relayPanel(){
 modal('Phone & PC','<p>By default Karya saves notes and tasks on this phone. Optional Codex mode sends new transcripts, meeting titles and dates to your private Karya workspace. A connected computer processes them with OpenAI. Keep the app open for sync. Original audio stays on the phone apart from your selected transcription service.</p><p>On the computer use the same account and choose Phone & PC → Process on this PC. Related context follows that computer’s settings.</p><p id="relayStatus" role="status">'+esc(relayMsg||relayRows().length+' waiting')+'</p>'+wrap(btn(relayOn()?'Use this phone for new tasks':'Enable Codex sync','toggleRelay()','primary')+(relayOn()?btn('Sync now','syncRelay()','btn')+btn('Reconnect','connectSite()','btn'):'')+btn('Done','closePop()','btn'))+relayRows().map(m=>'<div class="item"><div class="grow">'+esc(m.title)+'<small>'+(m.delivered?'Sent · Waiting for Codex':'Saved on phone')+'</small></div>'+(!m.delivered?btn('Use phone',"localInstead('"+m.id+"')",'accent'):'')+'</div>').join('')+relayFailed().map(m=>'<div class="item"><div class="grow">'+esc(m.title)+'<small>Codex failed · '+esc(m.relayError||'Process on phone instead')+'</small></div>'+btn('Use phone',"localInstead('"+m.id+"')",'accent')+'</div>').join('')+'<small>Switching off pauses result downloads. Jobs already shared may still finish. Enable again to collect results.</small>')
}
async function toggleRelay(){
 if(active||relayBusy)return
 if(relayOn()){localStorage.codexRelay='off';relayMsg='Sync paused';relayPanel();render();return}
 try{
   if(!localStorage.karyaConnected)await signIn()
   localStorage.codexRelay='on';relayMsg='Ready';render();relayPanel();await syncRelay()
 }catch(e){notify(e.message)}
}
function localInstead(id){
 const m=meet(id)
 if(!m||m.delivered&&m.relay!=='failed'||relayBusy||active)return
 const result=processMeeting({...m,relay:undefined,relayError:undefined,delivered:undefined,engine:'Basic'})
 render();showResult(result.saved)
}
function queueForCodex(m,text){
 const saved={...m,text,needsSpeech:false,transcribed:true,processed:false,relay:'pending',engine:'Codex pending'}
 const next={...db,meetings:[saved,...db.meetings.filter(x=>x.id!==m.id)]}
 localStorage.karya=JSON.stringify(next);db=next
 setTimeout(syncRelay,250)
 return {saved,added:[]}
}
function relayRequest(data){
 return new Promise((resolve,reject)=>{
   const id=uid()
   if(!Device.relay(id,JSON.stringify(data)))return reject(Error('Sync unavailable. Check workspace size and retry.'))
   relayPending={id,resolve,reject}
 })
}
window.relayResult=(id,status,encoded)=>{
 const q=relayPending
 if(q?.id!==id)return
 relayPending=null
 if(status!==200)return q.reject(Error(({401:'Sign in again with Reconnect.',409:'Workspace changed. Retrying shortly.',413:'Sync limit reached (4 MB). Export a backup.'})[status]||'Sync paused. Check connection.'))
 try{q.resolve(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))))}
 catch{q.reject(Error('Invalid sync response.'))}
}
async function syncRelay(){
 if(relayBusy||!relayOn()||active||importing||document.hidden||!relayRows().length)return
 relayBusy=true
 try{
   const {records,version}=await relayRequest({read:true})
   if(!relayOn()||active||importing)return
   applyRoster(records.roster)
   let changed=false
   const ids=new Set()
   for(const m of relayRows()){
     if(!transferId.test(m.id))continue
     const old=records[m.id]
     if(!old&&!m.delivered){
       records[m.id]={group:'meetings',data:{id:m.id,text:m.text,title:m.title,date:m.date,processed:false,relay:'pending'}}
       changed=true
     }
     if(records[m.id]?.group==='meetings'&&records[m.id].data.text===m.text)ids.add(m.id)
   }
   if(changed)await relayRequest({version,records})
   if(!relayOn()||active||importing)return
   const tasks=db.tasks.slice(),known=new Set(tasks.map(t=>t.id))
   let done=0,failed=0
   const meetings=db.meetings.map(m=>{
     if(m.relay!=='pending'||!ids.has(m.id))return m
     const r=records[m.id].data
     if(r.text!==m.text)return m
     if(r.relay==='failed'){failed++;return {...m,delivered:true,relay:'failed',relayError:typeof r.relayError==='string'?r.relayError.slice(0,80):''}}
     if(!r.processed||r.relay||typeof r.minutes!=='string')return {...m,delivered:true}
     const related=Array.isArray(r.related)?r.related.filter(id=>transferId.test(id)):[]
     for(const [id,row] of Object.entries(records)){
       const t=row.group==='tasks'&&row.data&&typeof row.data==='object'&&relayTask(row.data)
       if(!t||!transferId.test(id)||t.id!==id||known.has(id)||t.source!==m.id&&!related.includes(id))continue
       if(t.source&&!transferId.test(t.source))continue
       tasks.unshift(t);known.add(id)
     }
     done++
     return {...m,processed:true,relay:undefined,engine:'Codex CLI',minutes:r.minutes,related,analysisVersion:8}
   })
   const next={...db,meetings,tasks}
   localStorage.karya=JSON.stringify(next);db=next
   relayMsg=done||failed?[done&&done+' results received',failed&&failed+' failed in Codex'].filter(Boolean).join(' · '):relayRows().some(m=>!m.delivered)?'Review unsent items.':'Waiting for Codex · '+relayRows().length
   render()
   if(done||failed)notify(relayMsg)
 }catch(e){relayMsg=e.message}
 finally{relayBusy=false;if(p.open&&$('relayStatus'))relayPanel()}
}
setInterval(syncRelay,30000)
window.addEventListener('load',syncRelay)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncRelay()})
