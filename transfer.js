const transferGroups = ['meetings','tasks','ideas']
const transferId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const ROSTER_LIMIT = 4000
const relayCodes = {too_long:'Transcript too long',invalid_source:'No task matched the transcript',too_large:'Workspace too large',timeout:'Codex timed out',login:'Codex sign-in needed',limit:'Codex usage limit',network:'Network error',storage:'Server storage error',format:'Unreadable Codex output',unknown:'Unknown error'}
// Coerce field types so a malformed local, synced or imported record cannot break rendering.
function cleanRecord(group, item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  // The one settings record: the team roster, synced last-writer-wins (see sync.js).
  if (group === 'settings') return item.id === 'roster' && typeof item.teamList === 'string' && item.teamList.length <= ROSTER_LIMIT && (item.updated === undefined || Number.isSafeInteger(item.updated) && item.updated >= 0) ? {id:'roster', teamList:item.teamList, updated:item.updated || 0} : null
  const x = {...item}, isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)
  for (const k of ['title','text','owner','project','quote','notes','minutes','engine','aiModel','error']) if (x[k] != null && typeof x[k] !== 'string') x[k] = String(x[k])
  for (const k of ['date','finished']) if (x[k] !== undefined && x[k] !== '' && !isDay(x[k])) x[k] = ''
  if (x.source != null && typeof x.source !== 'string') delete x.source
  if (x.history !== undefined) x.history = Array.isArray(x.history) ? x.history.filter(s => typeof s === 'string') : []
  if (x.related !== undefined) x.related = Array.isArray(x.related) ? x.related.filter(id => typeof id === 'string' && transferId.test(id)) : []
  if (group === 'tasks') {
    if (!['Normal','High','Low'].includes(x.priority)) x.priority = 'Normal'
    if (!states.includes(x.status)) x.status = 'To do'
    if (x.checks !== undefined) x.checks = Array.isArray(x.checks) ? x.checks.filter(c => c && typeof c.title === 'string').map(c => ({title:c.title, done:c.done === true})) : []
  }
  if (group === 'meetings') {
    if (x.relay !== undefined && !['pending','failed'].includes(x.relay)) delete x.relay
    if (x.relayError !== undefined && !Object.hasOwn(relayCodes, x.relayError)) x.relayError = 'unknown'
    for (const k of ['relayAttempts','relayNext']) if (x[k] !== undefined && !Number.isSafeInteger(x[k])) delete x[k]
    if (x.analysis !== undefined && !(x.analysis && typeof x.analysis === 'object' && ['summary','tasks','decisions'].every(k => Array.isArray(x.analysis[k])))) delete x.analysis
    if (x.dur && !/^[0-9: ]+(min)?$/.test(x.dur)) delete x.dur
  }
  return x
}
function cleanDb(data) {
  if (!data || typeof data !== 'object') return null
  const next = {...data}
  for (const group of transferGroups) next[group] = (Array.isArray(data[group]) ? data[group] : []).map(item => cleanRecord(group, item)).filter(Boolean)
  return next
}

async function portableFile(data, readAudio) {
  const files = []
  const records = {}
  for (const group of transferGroups) records[group] = data[group].filter(item => !item.sample)
  const audio = []
  for (const meeting of records.meetings) {
    if (!meeting.media) continue
    const media = await readAudio(meeting.id)
    if (!media) throw Error('One recording is missing. Open that meeting to check its audio.')
    audio.push({id:meeting.id, size:media.size, type:media.type})
    files.push(media)
  }
  const header = new Blob([JSON.stringify({format:'Karya-transfer-1',records,audio})])
  const size = new DataView(new ArrayBuffer(4))
  size.setUint32(0,header.size)
  return new Blob([size,header,...files],{type:'application/octet-stream'})
}

async function readPortable(file, current) {
  const size = new DataView(await file.slice(0,4).arrayBuffer()).getUint32(0)
  if (size > 16000000 || size + 4 > file.size) throw Error()
  let offset = size + 4
  const {format,records,audio} = JSON.parse(await file.slice(4,offset).text())
  if (format !== 'Karya-transfer-1' || !Array.isArray(audio)) throw Error()
  const additions = {}
  const seen = new Set()
  for (const group of transferGroups) {
    const existing = new Set(current[group].map(item=>item.id))
    if (!Array.isArray(records[group])) throw Error()
    additions[group] = records[group].map(raw=>{
      const item = cleanRecord(group, raw)
      if (!item || typeof item.id !== 'string' || !transferId.test(item.id) || seen.has(item.id)) throw Error()
      seen.add(item.id)
      if (group !== 'ideas' && typeof item.title !== 'string') throw Error()
      if (group !== 'tasks' && typeof item.text !== 'string') throw Error()
      if (item.source && !transferId.test(item.source) && !/^m[0-2]$/.test(item.source)) throw Error()
      delete item.job
      delete item.error
      return item
    }).filter(item=>!existing.has(item.id))
  }
  const media = new Map()
  for (const entry of audio) {
    if (!Number.isSafeInteger(entry.size) || entry.size < 0 || offset+entry.size>file.size) throw Error()
    media.set(entry.id,file.slice(offset,offset+entry.size,/^(audio|video)\//.test(entry.type)?entry.type:'application/octet-stream'))
    offset += entry.size
  }
  if (file.size !== offset || additions.meetings.some(m=>m.media&&!media.has(m.id))) throw Error()
  return {additions,media}
}

function transferPanel(){
  if(demo)return notify('Transfers are off in the demo.')
  modal('Transfer devices', '<h3>On this device</h3><p>Export saved meetings, recordings, tasks and ideas. The file includes private notes and is unencrypted. Transfer it privately. Sample data and keys are excluded.</p><button id="exportAll" class="primary">Download backup</button><p></p><h3>On the other device</h3><label for="portable">Choose your .karya backup to preview new items</label><input type="file" id="portable"><p id="transferStatus" role="status"></p><button class="primary" id="mergeItems" style="display:none">Import new items</button>')
  const status = $('transferStatus')
  const start = $('exportAll')
  const picker = $('portable')
  const apply = $('mergeItems')
  function lock(busy) {
    for (const control of [start,picker,apply,p.querySelector('.icon')]) control.disabled = busy
    if (busy) p.addEventListener('cancel',blockClose)
    else p.removeEventListener('cancel',blockClose)
  }
  function blockClose(event){event.preventDefault()}
  start.onclick = async ()=>{
    lock(true)
    try {
      const file = await portableFile(db,mediaStore)
      download('Karya-'+day()+'.karya',file)
      status.textContent = 'Download requested. Check your Downloads folder before switching devices.'
    } catch (error) {status.textContent = error.message}
    finally {lock(false)}
  }
  picker.onchange = async ()=>{
    apply.style.display='none'
    if (!picker.files.length) return
    lock(true)
    try {
      const {additions,media} = await readPortable(picker.files[0],db)
      status.textContent = 'New items · '+transferGroups.map(g=>additions[g].length+' '+g).join(' · ')+'. Existing items are skipped, including edits.'
      if (!transferGroups.some(g=>additions[g].length)) return
      apply.style.display='inline-flex'
      apply.onclick = async ()=>{
        lock(true)
        try {
          const merged = {...db}
          for (const group of transferGroups) merged[group]=[...additions[group],...db[group]]
          for (const m of additions.meetings) if (m.media) await mediaStore(m.id,media.get(m.id))
          storage.karya = JSON.stringify(merged)
          db = merged
          closePop()
          render()
          notify('Imported successfully')
        } catch {status.textContent='Import incomplete. Check available storage and retry.'}
        finally {lock(false)}
      }
    } catch {status.textContent='Choose the .karya file downloaded from Transfer devices.'}
    finally {lock(false)}
  }
}
