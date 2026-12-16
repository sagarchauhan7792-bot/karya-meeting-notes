function pickRecordings(){
  const input=document.createElement('input')
  input.type='file'
  input.multiple=true
  input.accept='audio/*,video/*,.karya'
  input.onchange=()=>{if(input.files.length)pickBatch(Array.from(input.files))}
  input.click()
}
async function pickBatch(files){
  const queue=[]
  try{
    for(const file of files){
      if(/\.karya$/i.test(file.name)){
        const pack=await readPortable(file,{tasks:[],meetings:[],ideas:[]})
        for(const m of pack.additions.meetings){
          const media=pack.media.get(m.id)
          if(!media||!m.media||m.text)continue
          const suffix=/^[a-zA-Z0-9]{1,6}$/.test(m.extension)?m.extension:'m4a'
          const source=new File([media],m.title+'.'+suffix,{type:media.type,lastModified:Date.parse(m.date+'T12:00:00')||Date.now()})
          source.karyaId=m.id
          queue.push(source)
        }
      }else if(/^(audio|video)\//.test(file.type)||/\.(mp3|m4a|ogg|opus|wav|webm|aac|flac|mp4|mov|mkv|3gp)$/i.test(file.name))queue.push(file)
      else throw Error('Choose a recording or Karya package.')
    }
    if(!queue.length)return notify('For full backups use More → Transfer devices.')
    await runImport(queue,0)
  }catch{notify('Choose audio, video or a valid .karya package.')}
}
async function checkSharedFiles(){
  if(active||importing||p.open||!Device.hasSharedAudio())return
  const count=Device.sharedCount()
  if(!cloudMode())return runImport([],count)
  const message=cloudMode()?'Import and send to ElevenLabs using credits?':'Import into Karya?'
  if(confirm(count+' shared file(s). '+message))await runImport([],count)
  else for(let i=0;i<count;i++)Device.clearSharedAudio()
}
async function readShared(){
  try{
    const response=await fetch('/shared-audio',{cache:'no-store'})
    const audio=await response.blob()
    if(!audio.size||!/^(audio|video)\//.test(audio.type))throw Error('Cannot read file. Try Import.')
    const extensions={'audio/mpeg':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/ogg':'ogg','audio/x-wav':'wav','video/quicktime':'mov'}
    const ext=extensions[audio.type]||audio.type.split('/')[1].replace(/^x-/,'')
    const name=Device.sharedName()||'Shared recording'
    return new File([audio],/\.[a-z0-9]{1,6}$/i.test(name)?name:name+'.'+ext,{type:audio.type})
  }finally{Device.clearSharedAudio()}
}
async function fingerprint(file){
  const digests=[]
  for(let start=0;start<file.size;start+=4194304){
    const buffer=await file.slice(start,start+4194304).arrayBuffer()
    const hash=await crypto.subtle.digest('SHA-256',buffer)
    digests.push(...new Uint8Array(hash))
  }
  const final=await crypto.subtle.digest('SHA-256',new Uint8Array(digests))
  return Array.from(new Uint8Array(final),n=>n.toString(16).padStart(2,'0')).join('')
}
async function runImport(files,sharedCount){
  if(active||importing)return
  const count=files.length+sharedCount
  importing=true
  active=true
  const rows=[]
  let added=0
  modal('Importing recordings','<progress id="batchBar"></progress><p id="fileStage"></p><small>Keep Karya open until imports finish.</small>')
  p.querySelector('.icon').remove()
  $('batchBar').max=count
  try{
    for(let i=0;i<count;i++){
      let name='Recording '+(i+1),record
      const stage=msg=>$('fileStage').textContent=(i+1)+' of '+count+' · '+name+' · '+msg
      try{
        const file=files[i]||await readShared()
        name=file.name.replace(/\.[^.]+$/,'')||name
        if(!file.size)throw Error('Empty recording')
        stage('Checking file')
        const hash=await fingerprint(file)
        const prior=db.meetings.find(m=>m.fileHash===hash||m.id===file.karyaId)
        if(prior?.relay||prior?.processed&&prior.minutes&&!pendingMeetings().includes(prior)){
          rows.push({name,id:prior.id,status:'Already imported · skipped'})
          continue
        }
        const date=new Date(file.lastModified||Date.now())
        record=prior?{...prior,fileHash:hash,media:true}:{id:file.karyaId||uid(),title:name,date:new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,10),text:'',media:true,fileHash:hash}
        await mediaStore(record.id,file)
        const next={...db,meetings:[record,...db.meetings.filter(m=>m.id!==record.id)]}
        try{localStorage.karya=JSON.stringify(next)}catch(error){if(!prior)await mediaStore(record.id,null);throw error}
        db=next
        const result=await finishImport(record,file,cloudMode(),stage)
        added+=result.added.length
        rows.push({id:record.id,name,status:result.saved.relay?'Transcript saved · Queued for Codex':result.added.length+' new tasks · Notes ready · '+result.saved.engine})
      }catch(error){
        const id=record&&meet(record.id)?.id
        rows.push({name,id,status:(id?'Audio saved · ':'')+error.message})
        if(id)attempted.add(id)
      }finally{$('batchBar').value=i+1}
    }
  }finally{
    active=false
    importing=false
    render()
  }
  modal('Import results',reviewLink()+'<p>'+added+' new tasks · Check the meeting dates before relying on relative deadlines.</p>'+card(rows.map(row=>'<div class="item">'+(row.id?btn(esc(row.name)+'<small>'+esc(row.status)+'</small>',"openSummary('"+row.id+"')",'grow'):'<span class="grow">'+esc(row.name)+'<small>'+esc(row.status)+'</small></span>')+'</div>').join(''))+wrap(btn('Done','closePop()','primary')+btn('Import settings','recordingOptions()','btn')))
}
function openSummary(id){
  const m=meet(id)
  if(m?.relay)return relayPanel();if(m?.processed)showResult(m)
  else meeting(id)
}
function recordingActions(id){
  const m=meet(id)
  modal('Recording actions','<h3>'+esc(m.title)+'</h3>'+wrap(btn('Open recording',"meeting('"+id+"')",'primary')+btn('Notes & tasks',"openSummary('"+id+"')",'btn')+btn('Import recordings','closePop();pickRecordings()','btn','up')))
}
document.addEventListener('contextmenu',event=>{
  if(active||importing||p.open)return
  const row=event.target.closest('[data-meeting]')
  if(row){event.preventDefault();recordingActions(row.dataset.meeting)}
  else if(event.target.closest('.hero')){event.preventDefault();pickRecordings()}
})
const attempted=new Set()
async function finishImport(m,file,cloud,stage){
  let text=(m.text||'').trim()
  if(!text||m.needsSpeech){
    if(!file?.size)throw Error('Audio missing. Re-import the original file.')
    const transcript=await transcribeNative(file,cloud,stage)
    text=[transcript,text].filter(Boolean).join('\n\n')
  }
  stage('Saving notes and tasks')
  return analyzeAndSave({...m,text,needsSpeech:false},text,stage)
}
async function recoverMeetings(manual=false){
  if(active||importing||p.open||Device.status()!=='idle'||Device.hasSharedAudio())return
  const queue=pendingMeetings().filter(m=>manual||!attempted.has(m.id)&&(!cloudMode()||m.text?.trim()&&!m.needsSpeech))
  if(!queue.length)return
  if(manual&&cloudMode()&&queue.some(m=>!m.text?.trim()||m.needsSpeech)&&!confirm('Send pending audio without transcripts to ElevenLabs? Credits apply.'))return
  importing=active=true
  let added=0,ready=0
  const failures=[]
  modal('Finishing saved meetings','<progress id="batchBar"></progress><p id="fileStage"></p><small>Keep Karya open</small><br><button class="btn" id="later">Pause after this meeting</button>')
  p.querySelector('.icon').remove()
  $('batchBar').max=queue.length
  let stop=false
  $('later').onclick=()=>{stop=true;$('later').disabled=true}
  try{
    for(const [i,m] of queue.entries()){
      attempted.add(m.id)
      const stage=msg=>$('fileStage').textContent=(i+1)+' of '+queue.length+' · '+m.title+' · '+msg
      try{
        stage('Opening')
        const result=await finishImport(m,m.media&&(!m.text?.trim()||m.needsSpeech||!m.processed&&m.title?.startsWith('Meeting · '))?await mediaStore(m.id):null,cloudMode(),stage)
        added+=result.added.length
        ready++
      }catch(e){failures.push('<p>'+esc(m.title)+' · '+esc(e.message)+'</p>')}
      $('batchBar').value=i+1
      if(stop){queue.forEach(x=>attempted.add(x.id));break}
    }
  }finally{importing=active=false;render()}
  modal('Saved meetings',reviewLink()+'<p>'+ready+' notes ready · '+added+' new tasks</p>'+failures.join('')+wrap(btn('View meetings',"closePop();go('Meetings')",'primary')+btn('Done','closePop()','btn')))
}
