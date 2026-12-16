async function driveRead(action,args){
  if(demo)throw Error('Open your workspace to connect Drive.')
  const response=await fetch(action==='search'?'/api/search':'/api/document',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)})
  const result=await response.json()
  if(result.status!=='success')throw Error(result.message||'Reconnect Google Drive and try again.')
  return result.result.structuredContent||JSON.parse(result.result.content[0].text)
}
function meetImport(){
  if(demo)return notify('Open your workspace to use Drive.')
  modal('Google Meet transcripts','<p class="muted">Find a saved Google Doc by name or paste its Google Docs link. Check the meeting date before saving.</p><input id="docName" placeholder="Meeting name or Google Docs link">'+wrap(btn('Find document','findDoc()','primary'))+'<div id="docs"></div>')
  const box=$('docs')
  showImportSettings(box)
  const read=async args=>{
    box.textContent='Reading transcript…'
    try{
      const doc=await driveRead('get_document_text',args)
      if(!box.isConnected)return
      const body=doc.paragraphs.map(p=>p.text).join('\n').trim()
      if(!body)throw Error('This document has no text.')
      const driveId=args.document_id||args.document_url?.match(/\/d\/([\w-]+)/)?.[1]
      const existing=db.meetings.find(m=>m.driveId&&m.driveId===driveId)
      if(existing)return meeting(existing.id)
      closePop()
      enqueue({id:uid(),title:doc.title||'Google Meet',text:body,date:doc.created_time?.slice(0,10)||day(),driveId},'text')
    }catch(e){box.textContent=e.message}
  }
  window.findDoc=async()=>{
    const title=val('docName')
    if(/^https:\/\/docs\.google\.com\/document\//.test(title))return read({document_url:title})
    box.textContent='Searching Google Drive…'
    try{
      const fileType="trashed = false and mimeType = 'application/vnd.google-apps.document'"
      const filter=title?fileType:fileType+" and (name contains 'Transcript' or name contains 'Notes by Gemini')"
      const response=await driveRead('search',{query:title||undefined,special_filter_query_str:filter,topn:15})
      const docs=response.results.filter(d=>d.id||d.file_id||d.display_url)
      box.innerHTML=docs.map((doc,i)=>'<div class="item">'+btn(esc(doc.name||doc.title||'Google Doc'),'pickDoc('+i+')','grow')+'</div>').join('')||empty('No matches. Paste a Google Docs link above.')
      window.pickDoc=i=>read(docs[i].id||docs[i].file_id?{document_id:docs[i].id||docs[i].file_id}:{document_url:docs[i].display_url})
    }catch(e){box.textContent=e.message}
  }
}

let checkingMeet=false
function showImportSettings(box){
  const options=document.createElement('details')
  options.innerHTML='<summary>Automatic import</summary><p class="muted">While this page is open, check every 10 minutes for new Google Docs whose titles contain your chosen phrase. Their text is saved in Meetings and included in browser sync if enabled. Use a specific meeting series name.</p>'+field('meetSeries','Title contains',storage.meetSeries||'')+wrap(btn('Enable','enableSeries()','primary')+btn('Stop','stopSeries()','btn'))+'<small id="seriesStatus"></small>'
  box.before(options)
  $('seriesStatus').textContent=storage.importStatus||'Off'
}
function seriesStatus(message){
  storage.importStatus=message
  if($('seriesStatus'))$('seriesStatus').textContent=message
}
function enableSeries(){
  const title=val('meetSeries')
  if(title.length<4)return notify('Enter at least four characters.')
  storage.meetSeries=title
  storage.seriesSince=new Date().toISOString()
  seriesStatus('Watching for new documents · '+title)
  checkSeries()
}
function stopSeries(){
  storage.removeItem('meetSeries')
  storage.removeItem('seriesSince')
  seriesStatus('Off')
}
async function checkSeries(){
  const title=storage.meetSeries
  const since=storage.seriesSince
  if(!title||!since||checkingMeet||document.hidden||active)return
  checkingMeet=true
  try{
    const response=await driveRead('search',{query:title,since})
    const seen=new Set(JSON.parse(storage.meetSeen||'[]'))
    let imported=0
    for(const item of response.results){
      if(storage.seriesSince!==since||imported>=4)break
      const docId=item.id||item.file_id||item.display_url?.match(/\/d\/([\w-]+)/)?.[1]
      if(!docId||seen.has(docId)||db.meetings.some(m=>m.driveId===docId))continue
      if(!String(item.name||item.title||'').toLowerCase().includes(title.toLowerCase()))continue
      const doc=await driveRead('get_document_text',{document_id:docId})
      if(storage.seriesSince!==since)break
      if(!(Date.parse(doc.created_time)>=Date.parse(since)))continue
      const text=doc.paragraphs.map(p=>p.text).join('\n').trim()
      if(!text||!doc.title?.toLowerCase().includes(title.toLowerCase()))continue
      const m={id:uid(),title:doc.title,text,driveId:docId,date:doc.created_time.slice(0,10)}
      enqueue(m,'text')
      seen.add(docId)
      storage.meetSeen=JSON.stringify([...seen].slice(-1000))
      imported++
    }
    if(imported){render();notify('New meeting notes ready for review')}
    if(storage.seriesSince===since)seriesStatus('Last check '+new Date().toLocaleString()+' · '+imported+' imported')
  }catch(e){if(storage.seriesSince===since)seriesStatus('Import paused · '+e.message)}
  finally{checkingMeet=false}
}
setInterval(checkSeries,600000)
window.addEventListener('load',checkSeries)
