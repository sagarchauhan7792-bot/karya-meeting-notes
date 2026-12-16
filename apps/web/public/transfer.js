const transferGroups = ['meetings','tasks','ideas']
const transferId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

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
    additions[group] = records[group].filter(item=>{
      if (typeof item.id !== 'string' || !transferId.test(item.id) || seen.has(item.id)) throw Error()
      seen.add(item.id)
      if (group !== 'ideas' && typeof item.title !== 'string') throw Error()
      if (group !== 'tasks' && typeof item.text !== 'string') throw Error()
      if (item.history && !Array.isArray(item.history)) throw Error()
      if (item.source && !transferId.test(item.source) && !/^m[0-2]$/.test(item.source)) throw Error()
      if (item.date && !/^\d{4}-\d\d-\d\d$/.test(item.date)) throw Error()
      if (group === 'tasks' && (!states.includes(item.status) || !['Normal','High','Low'].includes(item.priority))) throw Error()
      if (item.dur && !/^[0-9: ]+(min)?$/.test(item.dur)) throw Error()
      if (item.analysis && !['summary','tasks','decisions'].every(k=>Array.isArray(item.analysis[k]))) throw Error()
      delete item.job
      delete item.error
      if(item.related&&(!Array.isArray(item.related)||item.related.some(id=>!transferId.test(id))))throw Error()
      return !existing.has(item.id)
    })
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
