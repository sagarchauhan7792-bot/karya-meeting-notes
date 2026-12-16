let importing = false
let showRecord = false
let previousState = ''
function mobileRecord() {
  if (Device.status() === 'ready') {
    previousState = ''
    return
  }
  localStorage.recordId=uid()
  localStorage.meetingStart = Date.now()
  localStorage.liveDraft = ''
  Device.command('start')
}
record = mobileRecord
function showRecorder(state) {
  if (!showRecord) {
    active = true
    showRecord = true
    modal('Meeting recorder','<div class="center timer" id="duration"></div><div class="wrap"><button id="hold" class="btn"></button><button class="primary" id="finish">Finish & save</button></div>'+field('liveNotes','Notes',localStorage.liveDraft||'','area')+'<small>Elapsed time includes pauses. '+(autoEnabled()?'Finish starts transcription and task creation.':'Audio will be saved on this phone.')+'</small>')
    p.querySelector('.icon').remove()
    $('liveNotes').oninput=()=>localStorage.liveDraft=$('liveNotes').value
    $('finish').onclick=()=>Device.command('stop')
  }
  $('hold').textContent=state==='paused'?'Resume':'Pause'
  $('hold').onclick=()=>Device.command(state==='paused'?'resume':'pause')
}
async function importAudio(){
  importing = true
  active = false
  showRecord = false
  modal('Saving recording','<p>Keep Karya open while the meeting is saved.</p>')
  try {
    const response = await fetch('/pending.m4a',{cache:'no-store'})
    const audio = await response.blob()
    if (!audio.size || !audio.type.startsWith('audio/')) throw Error()
    const start = new Date(Number(localStorage.meetingStart)||Date.now())
    const m = {id:localStorage.recordId||uid(),title:'Meeting · '+start.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}),text:localStorage.liveDraft||'',date:new Date(start-start.getTimezoneOffset()*60000).toISOString().slice(0,10),media:true,needsSpeech:true}
    await mediaStore(m.id,audio)
    const next={...db,meetings:[m,...db.meetings.filter(item=>item.id!==m.id)]}
    localStorage.karya=JSON.stringify(next)
    db=next
    Device.saved()
    localStorage.removeItem('liveDraft')
    render()
    meeting(m.id,audio)
    localStorage.removeItem('sendAfterRecording')
    localStorage.removeItem('recordId')
    $('sendSpeech').click()
  }catch{
    modal('Recording pending','<p>Free up storage and retry. Your audio remains on this device.</p>'+btn('Retry','importAudio()','primary'))
  }finally{importing=false}
}
setInterval(()=>{
  if(importing)return
  const state=Device.status()
  if(state==='starting')return
  if(state==='recording'||state==='paused'){
    if(state!==previousState) showRecorder(state)
    const seconds=Math.floor((Date.now()-Number(localStorage.meetingStart))/1000)
    if($('duration'))$('duration').textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
  }else if(state==='ready'&&state!==previousState) importAudio()
  else if(state!=='idle'&&state!=='ready'){
    active=false
    showRecord=false
    closePop()
    notify(state)
  }
  previousState=state
},500)

download=async function(name,data){
  const file=data instanceof Blob?data:new Blob([data])
  if(file.type.startsWith('audio/mp4')) name=name.replace(/\.mp4$/,'.m4a')
  if(!Device.begin(name)) return notify('Could not start download')
  let ok=false
  try{
    for(let start=0;start<file.size;start+=49152){
      const bytes=new Uint8Array(await file.slice(start,start+49152).arrayBuffer())
      let raw=''
      for(let i=0;i<bytes.length;i+=4096)raw+=String.fromCharCode(...bytes.subarray(i,i+4096))
      if(!Device.append(btoa(raw)))throw Error()
    }
    ok=true
  }catch{notify('Save failed. Check available space.')}
  finally{Device.end(ok)}
}
function mobileScribe(file,panel){
  panel.innerHTML='<button id="sendSpeech" class="accent wide">'+(cloudMode()?'Transcribe with ElevenLabs · uses credits':'Transcribe on phone')+'</button><p role="status" id="speechInfo"></p>'
  const info=$('speechInfo')
  $('sendSpeech').onclick=async()=>{
    if(active)return
    const notes=val('trans')
    const controls=[...p.querySelectorAll('button,input,textarea')].filter(el=>!el.disabled)
    controls.forEach(el=>el.disabled=true)
    active=true
    info.textContent='Transcribing… Notes and tasks will be saved automatically. Keep Karya open.'
    info.scrollIntoView({block:'center'})
    let transcript=''
    try{
      const text=await transcribeNative(file,cloudMode(),msg=>info.textContent=msg)
      const old=meet(panel.dataset.record)
      $('trans').value=notes&&(!old?.processed||notes!==old.text)?text+'\n\n'+notes:text
      transcript=$('trans').value
      info.textContent='Saving notes and tasks…'
      $('trans').scrollIntoView({block:'center'})
    }catch(e){attempted.add(panel.dataset.record);info.textContent=e.message}
    finally{
      active=false
      controls.forEach(el=>el.disabled=false)
      if(transcript&&panel.isConnected)await storeMeeting('auto',transcript)
    }
  }
}
const mountScribe=mobileScribe
function meetImport(){
  modal('Google Meet','<p>Open the web app and choose Meetings → Google Meet. Select the transcript in Drive, save it, then open the meeting and choose Share transcript. Import the downloaded JSON here.</p>'+wrap(btn('Open web app','Device.openMeet()','primary')+btn('Import transcript','meeting()','btn')))
}
function updateDates(){
  Device.dates(openTasks().filter(task=>!task.sample&&/^\d{4}-\d\d-\d\d$/.test(task.date)).map(task=>task.date).join(','))
}
const originalRender=render
render=()=>{originalRender();updateDates()}
updateDates()
function openAgenda(){
  if(!active&&!p.open&&Device.checkAgenda())agenda()
}
window.addEventListener('focus',openAgenda)
setTimeout(openAgenda,850)

async function transcribeNative(file,cloud=cloudMode(),stage=()=>{}){
  if(cloud){
    if(file.size>95000000)throw Error('Use a file under 95 MB.')
    if(!localStorage.karyaConnected)await signIn()
    try{return await runSpeech(file,true,stage)}
    catch(e){
      if(e.message!=='SESSION')throw e
      localStorage.removeItem('karyaConnected')
      await signIn()
      return runSpeech(file,true,stage)
    }
  }
  return runSpeech(file,false,stage)
}
async function runSpeech(file,cloud,stage){
  stage(cloud?'Sending to ElevenLabs…':'Preparing audio on this phone…')
  try{
      if(!Device.startUpload())throw Error('Unable to start. Check available storage.')
      for(let start=0;start<file.size;start+=49152){
        const bytes=new Uint8Array(await file.slice(start,start+49152).arrayBuffer())
        let raw=''
        for(let i=0;i<bytes.length;i+=4096)raw+=String.fromCharCode(...bytes.subarray(i,i+4096))
        if(!Device.sendPart(btoa(raw)))throw Error('Not enough available space.')
      }
      const status=await new Promise(resolve=>{
        window.scribeReply=resolve
        if(cloud) Device.backend(file.name?.split('.').pop()||'m4a',localStorage.transcription17==='auto')
        else{
          stage('Transcribing offline · Keep Karya open')
          window.localProgress=n=>stage('Transcribing offline · '+n+'%')
          Device.offline(localStorage.speechLanguage||'')
        }
      })
      if(!cloud&&status!==200)throw Error(({460:'Cannot decode audio. Try an MP3 or M4A copy.',461:'No clear speech detected. Check audio or change language.',462:'Offline model unavailable. Free memory and retry.',463:'Free storage and retry.',464:'Offline transcription already running.',465:'Audio not ready. Import it again and retry.'})[status]||'Local transcription failed.')
      if(status!==200)throw Error(({401:'SESSION',403:'Karya access denied. Reconnect in Settings.',424:'ElevenLabs rejected access. Check the backend key and speech permissions.',402:'ElevenLabs credits needed.',413:'Use a recording under 95 MB.',429:'Speech service busy. Retry later.',415:'Unsupported audio format.'})[status]||'Transcription failed ('+status+'). Check connection and retry.')
      const data=await (await fetch('/result.json',{cache:'no-store'})).json()
      const text=speakerTranscript(data)
      if(!text)throw Error('No speech found.')
      return text
  }finally{
    window.localProgress=null
    Device.cancelUpload()
    Device.clearResult()
  }
}
setInterval(checkSharedFiles,1500)
setInterval(()=>recoverMeetings(false),2600)
// Promote previously saved named suggestions once, preserving manual edits and completed tasks.
if(!localStorage.upgraded17){
  const tasks=db.tasks.map(t=>{
    if(!t.review||!t.automatic||t.sample||t.history||t.status!=='To do')return t
    const owner=canonicalOwner(t)
    return owner?{...t,owner,review:false}:t
  })
  try{
    const next={...db,tasks}
    localStorage.karya=JSON.stringify(next)
    db=next
    localStorage.upgraded17='yes'
    render()
  }catch{notify('Free up storage to update saved tasks.')}
}
