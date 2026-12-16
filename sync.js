const syncGroups=['meetings','tasks']
let syncing=false
let syncMessage=''
function snapshot(){
  const rows={}
  for(const group of syncGroups){
    for(const item of db[group]){
      if(item.sample)continue
      const {media,job,error,hash,...data}=item
      rows[item.id]={group,data}
    }
  }
  return rows
}
async function sendSync(payload){
  if(demo)throw Error('Demo sync disabled')
  const response=await fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  const result=await response.json()
  if(!response.ok)throw Error(result.message||'Sync unavailable')
  return result
}
function syncView(){
  if(demo)return notify('Sync is off in the demo.')
  const on=storage.syncEnabled==='yes'
  modal('Browser sync','<p>Sync meetings, transcripts and tasks between signed-in browsers. Recordings and ideas stay local. Use Transfer devices for the Android APK.</p><p>Edits and deletions sync while Karya is open. Simultaneous edits are saved as two copies for review. Turning sync off leaves existing cloud data in place.</p><small id="syncStatus">'+esc(syncMessage||storage.lastKaryaSync||'Waiting for first sync')+'</small>'+wrap(btn(on?'Turn off':'Enable sync','toggleSync()','primary')+(on?btn('Sync now','syncNow()','btn'):'')))
}
function toggleSync(){
  if(syncing)return notify('Wait for sync to finish.')
  storage.syncEnabled=storage.syncEnabled==='yes'?'no':'yes'
  if(storage.syncEnabled!=='yes')storage.relayRole=''
  syncView()
  if(storage.syncEnabled==='yes')syncNow()
}
function validRow(key,row){
  if(!/^[a-f0-9-]{36}$/i.test(key)||!syncGroups.includes(row.group))return false
  const item=row.data
  if(!item||item.media||item.job||item.error||item.hash)return false
  if(item.relay&&item.relay!=='pending')return false
  if(item.date&&!/^\d{4}-\d\d-\d\d$/.test(item.date))return false
  if(item.source&&!transferId.test(item.source)&&!/^m[0-2]$/.test(item.source))return false
  if(item.related&&(!Array.isArray(item.related)||item.related.some(x=>!transferId.test(x))))return false
  if(item.id!==key||typeof item.title!=='string')return false
  if(row.group==='tasks')return states.includes(item.status)&&['Low','High','Normal'].includes(item.priority)
  return typeof item.text==='string'&&(!item.dur||/^[0-9: ]+(min)?$/.test(item.dur))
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
      const values=Object.values(merged).filter(r=>r.group===group&&!paused.has(r.data.id)).map(r=>({...r.data,...(group==='meetings'&&meet(r.data.id)?.media?{media:true,hash:meet(r.data.id).hash}:{})}))
      next[group]=values.concat(db[group].filter(t=>t.sample||paused.has(t.id)))
    }
    if(JSON.stringify(current)!==serialized){
      storage.karya=JSON.stringify(next)
      db=next
      render()
    }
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
 const rows=relayWaiting()
 if(!rows.length)return ''
 let sent=false
 try{const base=JSON.parse(storage.syncBase||'{}');sent=rows.every(m=>base[m.id]?.data.relay==='pending')}catch{}
 const label=storage.syncEnabled!=='yes'?'Sync off':syncMessage.startsWith('Sync paused')?'Sync paused':sent?'Waiting for PC':'Waiting for sync'
 return btn(rows.length+' · '+label+' · Phone & PC','relayView()','notice wide')
}
