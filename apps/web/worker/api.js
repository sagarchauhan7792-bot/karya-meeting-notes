const id='connector_5f3c8c41a1e54ad7a76272c89e2554fa'
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
// Bytes. Below the 4,000,000 byte store limit (services/queue.mjs) so server-added Codex output still fits.
const LIMIT=3800000,tooLarge=()=>json({error:'Workspace too large'},413)
// Cloudflare deployment: password login (KARYA_PASSWORD + KARYA_SESSION_SECRET secrets) and KV storage (KARYA_KV).
// When KARYA_PASSWORD is set, the Sites identity header is ignored so it cannot be spoofed.
const DAY=86400,SESSION=30*DAY,enc8=new TextEncoder()
const b64u=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
async function hmac(secret,text){
  const key=await crypto.subtle.importKey('raw',enc8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  return b64u(await crypto.subtle.sign('HMAC',key,enc8.encode(text)))
}
async function same(a,b){
  const [x,y]=await Promise.all([a,b].map(s=>crypto.subtle.digest('SHA-256',enc8.encode(String(s)))))
  const p=new Uint8Array(x),q=new Uint8Array(y);let d=0
  for(let i=0;i<p.length;i++)d|=p[i]^q[i]
  return d===0
}
async function sessionUser(request,env){
  const raw=(request.headers.get('cookie')||'').split(/;\s*/).find(c=>c.startsWith('karya='))?.slice(6)
  const [exp,sig]=String(raw||'').split('.')
  if(!/^\d{10}$/.test(exp||'')||Number(exp)*1000<Date.now()||!sig)return null
  return await same(sig,await hmac(env.KARYA_SESSION_SECRET,'owner.'+exp))?'owner':null
}
const loginPage=(error='')=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Karya · Sign in</title><body style="font:16px system-ui;max-width:360px;margin:12vh auto;padding:0 20px;color:#16302b"><h1 style="font-size:26px">Karya</h1><p>Sign in to your meetings and tasks.</p>'+(error?'<p style="color:#b42318">'+error+'</p>':'')+'<form method="post" action="/login"><input type="password" name="password" autocomplete="current-password" placeholder="Password" required autofocus style="width:100%;padding:12px;font:inherit;border:1px solid #b8c7c2;border-radius:10px;box-sizing:border-box"><button style="margin-top:12px;width:100%;padding:12px;font:inherit;border:0;border-radius:10px;background:#115548;color:#fff">Sign in</button></form></body></html>',{status:error?401:200,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}})
async function login(request,env,url){
  if(request.method==='GET')return loginPage()
  if(request.method!=='POST'||request.headers.get('origin')!==url.origin)return new Response('',{status:403})
  const form=await request.formData().catch(()=>null)
  const ok=await same(String(form?.get('password')||''),env.KARYA_PASSWORD)
  if(!ok){await new Promise(r=>setTimeout(r,1500));return loginPage('Wrong password.')}
  const exp=String(Math.floor(Date.now()/1000)+SESSION)
  const cookie='karya='+exp+'.'+await hmac(env.KARYA_SESSION_SECRET,'owner.'+exp)+'; Max-Age='+SESSION+'; Path=/; HttpOnly; Secure; SameSite=Lax'
  return new Response('',{status:303,headers:{Location:'/','Set-Cookie':cookie,'Cache-Control':'no-store'}})
}
// KV adapter with the subset of the R2 bucket API used below (get/put with etag preconditions).
// Single-owner app: the read-compare-write window is acceptable; the browser retries on 409.
function store(env){
  if(env.BUCKET||!env.KARYA_KV)return env.BUCKET
  const kv=env.KARYA_KV
  return {
    async get(key){
      const {value,metadata}=await kv.getWithMetadata(key,'text')
      return value===null?null:{etag:metadata?.etag||'0',json:async()=>JSON.parse(value)}
    },
    async put(key,value,{onlyIf}={}){
      const current=await kv.getWithMetadata(key,'text')
      const etag=current.value===null?null:current.metadata?.etag||'0'
      if(onlyIf?.etagMatches&&onlyIf.etagMatches!==etag)return null
      if(onlyIf?.etagDoesNotMatch==='*'&&etag!==null)return null
      const next=crypto.randomUUID()
      await kv.put(key,value,{metadata:{etag:next}})
      return {etag:next}
    }
  }
}
async function googleRead(path,body,bindings){
  if(!bindings)return json({message:'Drive access unavailable. Check your ChatGPT connection.'},503)
  const name=path==='/api/search'?'search':'get_document_text'
  const context=await bindings.getContext?.()
  const tools=context?.connectors?.find(c=>c.connectorId===id)?.tools
  const action=tools?.find(t=>t.actionName===name||t.actionName.endsWith('__'+name))?.actionName||name
  let args
  if(name==='search'){
    const title=String(body.query||'').trim().slice(0,200)
    const docs="trashed = false and mimeType = 'application/vnd.google-apps.document'"
    args={topn:15,special_filter_query_str:title?docs:docs+" and (name contains 'Transcript' or name contains 'Notes by Gemini')"}
    if(title)args.query=title
    if(title&&body.since&&Number.isFinite(Date.parse(body.since))){
      args.special_filter_query_str=docs+" and createdTime >= '"+new Date(body.since).toISOString()+"'"
    }
  }else{
    const doc=body.document_id||String(body.document_url).match(/^https:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([\w-]+)/)?.[1]
    if(typeof doc!=='string'||!/^[\w-]{5,250}$/.test(doc))return json({message:'Enter a Google Docs link.'},400)
    args={document_id:doc}
  }
  const result=await bindings.invoke(id,action,args)
  return json(result,result.status==='success'?200:400)
}
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url)
    const path=url.pathname==='/'?'/index.html':url.pathname
    const locked=!!env.KARYA_PASSWORD
    if(locked){
      if(!env.KARYA_SESSION_SECRET)return new Response('Server not configured',{status:503})
      if(path==='/login')return login(request,env,url)
      if(path==='/logout')return new Response('',{status:303,headers:{Location:'/login','Set-Cookie':'karya=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax'}})
      if(!await sessionUser(request,env))return path.startsWith('/api/')?json({message:'Sign in to Karya.'},401):Response.redirect(url.origin+'/login',303)
    }
    if(request.method==='GET'&&Object.hasOwn(files,path)){
      const zip=path.endsWith('.zip')
      const content=zip?Uint8Array.from(atob(files[path]),c=>c.charCodeAt(0)):files[path]
      return new Response(content,{headers:{'Content-Type':zip?'application/zip':path.endsWith('.html')?'text/html;charset=utf-8':'text/javascript;charset=utf-8','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), geolocation=(), microphone=(self)', 'Content-Security-Policy':"default-src 'self'; connect-src 'self' http://127.0.0.1:*; script-src 'self'; script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'" }})
    }
    const user=locked?'owner':request.headers.get('oai-authenticated-user-id')
    if(!user)return json({message:'Sign in to Karya.'},401)
    if(path==='/connect'&&request.method==='GET'){
      return new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Karya connected</title><body style="font:18px system-ui;padding:30px;color:#115548"><h2>Karya connected</h2>Return to the recorder.</body>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Karya-Session':'active'}})
    }
    if(path==='/api/scribe'){
      if(request.method!=='POST'||request.headers.get('origin')!==url.origin||request.headers.get('content-type')!=='application/octet-stream')return json({},403)
      if(!env.ELEVENLABS_API_KEY)return json({message:'Speech service not configured'},503)
      const size=Number(request.headers.get('content-length'))
      if(!request.body||!Number.isInteger(size)||size<=0||size>95000000)return json({message:'Use a recording under 95 MB.'},413)
      const ext=url.searchParams.get('ext')||'m4a'
      if(!/^(mp3|m4a|wav|aac|webm|opus|mp4|mov|mkv|3gp|ogg|flac|mpeg|amr|oga|mpga|caf)$/i.test(ext))return json({},415)
      const boundary='Karya'+crypto.randomUUID()
      const enc=new TextEncoder()
      const fields={model_id:'scribe_v2',diarize:'true',timestamps_granularity:'word'}
      if(url.searchParams.get('lang')!=='auto')fields.language_code='hin'
      let header=''
      for(const [key,value] of Object.entries(fields))header+='--'+boundary+'\r\nContent-Disposition: form-data; name="'+key+'"\r\n\r\n'+value+'\r\n'
      header+='--'+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="meeting.'+ext+'"\r\nContent-Type: application/octet-stream\r\n\r\n'
      try{
        const headers={'xi-api-key':env.ELEVENLABS_API_KEY.trim()}
        const options={method:'POST',headers,redirect:'manual'}
        if(size<=12000000){
          const form=new FormData()
          for(const [k,v] of Object.entries(fields))form.append(k,v)
          form.append('file',new Blob([await request.arrayBuffer()],{type:ext==='webm'?'audio/webm':'application/octet-stream'}),'meeting.'+ext)
          options.body=form
        }else{
          const first=enc.encode(header),last=enc.encode('\r\n--'+boundary+'--\r\n')
          headers['Content-Type']='multipart/form-data; boundary='+boundary
          const stream=new FixedLengthStream(first.length+size+last.length)
          options.body=stream.readable
          options.duplex="half"
          const write=async()=>{
            await new Blob([first]).stream().pipeTo(stream.writable,{preventClose:true})
            await request.body.pipeTo(stream.writable,{preventClose:true})
            await new Blob([last]).stream().pipeTo(stream.writable)
          }
          write().catch(()=>stream.writable.abort().catch(()=>{}))
        }
        const r=await fetch('https://api.elevenlabs.io/v1/speech-to-text',options)
        if(r.status>=300&&r.status<400)return json({code:'redirect'},502)
        if(!r.ok)return json({message:'Speech provider error',provider:r.status},[401,403].includes(r.status)?424:r.status)
        if(!r.headers.get('content-type')?.includes('application/json'))return json({code:'unexpected_response'},502)
        return new Response(r.body,{headers:{'Content-Type':'application/json','Cache-Control':'private,no-store'}})
      }catch(e){console.warn('speech transport failed',e.name);return json({code:'transport',message:'Speech connection failed'},502)}
    }
    if(request.method!=='POST'||request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))return json({},403)
    try{
      if(Number(request.headers.get('content-length'))>LIMIT)return tooLarge()
      const buf=await request.arrayBuffer()
      if(buf.byteLength>LIMIT)return tooLarge()
      const raw=new TextDecoder().decode(buf)
      const body=JSON.parse(raw)
      if(path==='/api/search'||path==='/api/document')return await googleRead(path,body,ctx.props?.CONNECTORS)
      if(path!=='/api/sync')return json({},404)
      const key='karya/'+encodeURIComponent(user)+'/workspace.json'
      if(body.read){
        const saved=await store(env).get(key)
        return json(saved?{version:saved.etag,records:await saved.json()}:{version:null,records:{}})
      }
      if(!body.records||typeof body.records!=='object'||Array.isArray(body.records))return json({},400)
      for(const [key,row] of Object.entries(body.records)){
        const d=row?.data
        // One settings record: the team roster (see public/sync.js).
        if(key==='roster'||row?.group==='settings'){
          if(key!=='roster'||row?.group!=='settings'||!d||typeof d!=='object'||d.id!=='roster'||typeof d.teamList!=='string'||d.teamList.length>4000||d.updated!==undefined&&!(Number.isSafeInteger(d.updated)&&d.updated>=0)||Object.keys(d).some(k=>!['id','teamList','updated'].includes(k)))return json({},400)
          continue
        }
        if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key)||!d||d.id!==key||typeof d.title!=='string'||d.job||d.media||d.private||d.sample||d.relay&&!['pending','failed'].includes(d.relay))return json({},400)
        if(row.group==='meetings'){if(typeof d.text!=='string'||d.dur&&!/^[0-9: ]+(min)?$/.test(d.dur))return json({},400)}
        else if(row.group!=='tasks'||!['To do','In progress','Blocked','Approval','Done'].includes(d.status)||!['Normal','High','Low'].includes(d.priority))return json({},400)
        if(d.date&&!/^\d{4}-\d\d-\d\d$/.test(d.date))return json({},400)
        if(d.source&&!/^(?:[a-f0-9-]{36}|m[0-2])$/i.test(d.source))return json({},400)
      }
      const onlyIf=body.version?{etagMatches:body.version}:{etagDoesNotMatch:'*'}
      const saved=await store(env).put(key,JSON.stringify(body.records),{onlyIf})
      return saved?json({version:saved.etag}):json({message:'Retrying concurrent changes.'},409)
    }catch(e){return e?.code==='too_large'?tooLarge():json({message:'Connection unavailable. Retry or use local import.'},503)}
  }
}
