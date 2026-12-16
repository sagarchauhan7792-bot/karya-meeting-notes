const syncGroups=['meetings','tasks']
let syncing=false
let syncMessage='',syncLimit=Infinity
function snapshot(){
  const rows={}
  for(const group of syncGroups){
    for(const item of db[group]){
      if(item.sample)continue
      const {media,job,error,hash,...data}=item
      rows[item.id]={group,data}
    }
  }
  const roster=rosterRecord()
  if(roster)rows.roster=roster
  return rows
}
// Team aliases sync as one settings record so the server can map spoken aliases to canonical owners.
function rosterRecord(){
  if(demo||storage.teamList==null&&!storage.teamListAt)return null
  const data=cleanRecord('settings',{id:'roster',teamList:String(storage.teamList||''),updated:Number(storage.teamListAt)||0})
  return data&&{group:'settings',data}
}
function applyRoster(row){
  if(demo||!row||String(storage.teamList||'')===row.data.teamList&&(Number(storage.teamListAt)||0)===row.data.updated)return
  storage.teamList=row.data.teamList
  storage.teamListAt=String(row.data.updated)
}
async function sendSync(payload){
  if(demo)throw Error('Demo sync disabled')
  const response=await fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  if(response.status===413){syncLimit=JSON.stringify(snapshot()).length;throw Error('Workspace too large. Export a backup, then delete old meetings.')}
  const result=await response.json().catch(()=>({}))
  if(!response.ok)throw Error(result.message||'Sync unavailable')
  return result
}
function syncView(){
  if(demo)return notify('Sync is off in the demo.')
  const on=storage.syncEnabled==='yes'
  modal('Browser sync','<p>Sync meetings, transcripts and tasks between signed-in browsers. Recordings and private notes stay local. Non-private brain dumps sync as meetings. Use Transfer devices for the Android APK.</p><p>Edits and deletions sync while Karya is open. Simultaneous edits are saved as two copies for review. Turning sync off leaves existing cloud data in place.</p><small id="syncStatus">'+esc(syncMessage||storage.lastKaryaSync||'Waiting for first sync')+'</small>'+wrap(btn(on?'Turn off':'Enable sync','toggleSync()','primary')+(on?btn('Sync now','syncNow()','btn'):'')))
}
function toggleSync(){
  if(syncing)return notify('Wait for sync to finish.')
  storage.syncEnabled=storage.syncEnabled==='yes'?'no':'yes'
  if(storage.syncEnabled!=='yes')storage.relayRole=''
  syncView()
  if(storage.syncEnabled==='yes')syncNow()
}
function validRow(key,row){
  if(key==='roster'||row?.group==='settings')return key==='roster'&&row?.group==='settings'&&!!(row.data=cleanRecord('settings',row.data))
  if(!/^[a-f0-9-]{36}$/i.test(key)||!row||!syncGroups.includes(row.group))return false
  const item=row.data=cleanRecord(row.group,row.data)
  if(!item||item.media||item.job||item.error||item.hash)return false
  if(item.source&&!transferId.test(item.source)&&!/^m[0-2]$/.test(item.source))return false
  if(item.id!==key||typeof item.title!=='string')return false
  return row.group==='tasks'||typeof item.text==='string'
}
function mergeRecords(base,current,cloud){
  const merged={...cloud}
  for(const [key,row] of Object.entries(cloud))if(!validRow(key,row))throw Error('Invalid cloud record')
  for(const key of new Set([...Object.keys(base),...Object.keys(current)])){
    const before=JSON.stringify(base[key])
    const here=JSON.stringify(current[key])
    const there=JSON.stringify(cloud[key])
    if(here===there)continue
    if(here===before){
      if(!cloud[key]&&meet(key)?.media)merged[key]=current[key]
      continue
    }
    if(there!==before&&cloud[key]){
      if(current[key]){
        // Settings are last-writer-wins by edit time; ties keep this browser's copy.
        if(key==='roster'){merged[key]=cloud[key].data.updated>current[key].data.updated?cloud[key]:current[key];continue}
        const copy=structuredClone(cloud[key])
        copy.data.id=uid()
        copy.data.title+=' (review copy)'
        merged[copy.data.id]=copy
      }else continue
    }
    if(current[key])merged[key]=current[key]
    else delete merged[key]
  }
  return merged
}
function syncBusy(){
 return running||importingFiles||outstanding().some(m=>!['failed','pcWait','analysisError'].includes(m.job))
}
async function syncNow(){
  if(demo||syncBusy()||syncing||storage.syncEnabled!=='yes'||document.hidden||active||p.open&&!$('syncStatus'))return
  // After a 413, stay paused until local data shrinks instead of retrying every 30 seconds.
  if(JSON.stringify(snapshot()).length>=syncLimit){syncMessage='Sync paused. Workspace too large. Export a backup, then delete old meetings.';if($('syncStatus'))$('syncStatus').textContent=syncMessage;return}
  syncing=true
  try{
    const base=JSON.parse(storage.syncBase||'{}')
    const cloud=await sendSync({read:true})
    if(syncBusy())return
    if(p.open&&!$('syncStatus'))return
    const paused=new Map(outstanding().map(m=>[m.id,m]))
    const current=snapshot()
    // A failed local upload must not erase an earlier synced copy or block unrelated work.
    const untouched=JSON.stringify(current)
    for(const id of paused.keys()){
      if(base[id])current[id]=base[id]
      else delete current[id]
    }
    const merged=mergeRecords(base,current,cloud.records)
    const serialized=JSON.stringify(merged)
    if(serialized!==JSON.stringify(cloud.records))await sendSync({version:cloud.version,records:merged})
    if(syncBusy()||JSON.stringify(snapshot())!==untouched||active||p.open&&!$('syncStatus'))return
    const next={...db}
    for(const group of syncGroups){
      // Restore local-only fields for every local meeting, keep local order and put new cloud rows first (newest first).
      const local=new Map(db[group].map((x,i)=>[x.id,{x,i}]))
      const values=Object.values(merged).filter(r=>r.group===group&&!paused.has(r.data.id)).map(r=>{
        const old=group==='meetings'&&local.get(r.data.id)?.x,keep={}
        if(old)for(const k of ['media','hash'])if(old[k]!==undefined)keep[k]=old[k]
        return {...r.data,...keep}
      })
      next[group]=values.concat(db[group].filter(t=>t.sample||paused.has(t.id))).sort((a,b)=>(local.get(a.id)?.i??-1)-(local.get(b.id)?.i??-1)||(b.captured||0)-(a.captured||0))
    }
    if(JSON.stringify(current)!==serialized){
      storage.karya=JSON.stringify(next)
      db=next
      render()
    }
    applyRoster(merged.roster)
    storage.syncBase=serialized
    syncMessage=storage.lastKaryaSync='Synced '+new Date().toLocaleString()
  }catch(e){syncMessage='Sync paused. '+e.message}
  finally{syncing=false;if(page==='Home'&&relayWaiting().length&&!active)render();if($('syncStatus'))$('syncStatus').textContent=syncMessage}
  if(syncMessage.startsWith('Synced'))receiveRelay()
}
setInterval(syncNow,30000)
window.addEventListener('focus',syncNow)
window.addEventListener('load',syncNow)

function relayWaiting(){return db.meetings.filter(m=>m.relay==='pending'&&!m.sample)}
function relayFailure(m){return 'Analysis failed · '+(relayCodes[m.relayError]||relayCodes.unknown)}
function retryRelay(id){
 const m=meet(id)
 if(!m||m.relay!=='failed')return
 const {relayError,relayAttempts,relayNext,...rest}=m
 try{writeDb({...db,meetings:db.meetings.map(x=>x.id===id?{...rest,relay:'pending'}:x)})}catch{return notify('Storage full. Export your backup before continuing.')}
 closePop();redraw();void syncNow()
}
function relayView(){
 if(demo)return exitDemo()
 const role=storage.relayRole
 modal('Phone & PC', '<p>Use the same Karya account in both browsers. Enable one PC and one phone. Keep both tabs open for sync. Your PC can catch up later.</p>'+
 '<p>Both options enable browser sync for all meetings, transcripts, tasks and changes, including deletions. Audio stays on the recording device. Queued text goes to OpenAI via the PC using your Codex plan.</p>'+
 '<small id=syncStatus>'+esc(syncMessage||storage.lastKaryaSync||'Waiting for sync')+'</small>'+
 wrap(btn(role==='send'?'Phone enabled · Sync now':'Send from this phone',"enableRelay('send')",'primary')+btn(role==='receive'?'PC enabled · Sync now':'Process on this PC',"enableRelay('receive')",'btn')+
 (role?btn('Stop relay',"enableRelay('')",'btn'):'')+btn('Browser sync','syncView()','accent'))+
 '<p>Stopping the relay keeps sync enabled. Already shared requests remain queued. Disable browser sync separately to stop sharing changes.</p>')
}
async function enableRelay(role){
 if(demo||running||syncing)return notify('Wait for processing and sync to finish.')
 if(role==='receive'){
   if(!pcEnabled())return pcMenu()
   try{await pcCall('ready')}catch(e){return notify(e.message)}
 }
 if(role==='send'&&pcEnabled())return notify('Switch to browser in Codex settings before enabling phone mode.')
 storage.relayRole=role
 if(role)storage.syncEnabled='yes'
 relayView();render()
 if(role)await syncNow()
}
function receiveRelay(){
 if(demo||running||storage.syncEnabled!=='yes'||storage.relayRole!=='receive'||!pcEnabled()||!sessionStorage.karyaPC)return
 const batch=relayWaiting().filter(m=>!m.job&&m.text?.trim())
 if(!batch.length)return
 writeDb({...db,meetings:db.meetings.map(m=>batch.includes(m)?{...m,job:'text'}:m)})
 redraw();void drain()
}
function relayBanner(){
 if(demo)return ''
 const rows=relayWaiting(),failed=db.meetings.filter(m=>m.relay==='failed'&&!m.sample)
 const fail=failed.length?btn(failed.length+' · Analysis failed · Open to retry',"meeting('"+failed[0].id+"')",'notice wide'):''
 if(!rows.length)return fail
 let sent=false
 try{const base=JSON.parse(storage.syncBase||'{}');sent=rows.every(m=>base[m.id]?.data.relay==='pending')}catch{}
 const label=storage.syncEnabled!=='yes'?'Sync off':syncMessage.startsWith('Sync paused')?'Sync paused':sent?'Waiting for PC':'Waiting for sync'
 return fail+btn(rows.length+' · '+label+' · Phone & PC','relayView()','notice wide')
}
