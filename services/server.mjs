import http from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {store,nextJob,MAX_ATTEMPTS} from './queue.mjs'
import {analyze,same} from '../tools/codex-pc/worker.mjs'
import {FixedLengthStream} from './stream.mjs'
process.umask(0o077)
const port=Number(process.env.PORT||4173)
const origin=process.env.KARYA_ORIGIN||'http://127.0.0.1:'+port
const host=new URL(origin)
if(host.origin!==origin||process.env.KARYA_ORIGIN&&host.protocol!=='https:')throw Error('Use a private HTTPS origin without trailing slash')
const gateway=process.env.KARYA_GATEWAY
if(process.env.KARYA_ORIGIN&&(!gateway||gateway.length<32))throw Error('Configure an authenticated private gateway')
const db=store(process.env.KARYA_DATA?resolve(process.env.KARYA_DATA):fileURLToPath(new URL('../.data',import.meta.url)))
const root=new URL('../apps/web/',import.meta.url)
const assets=new URL('public/',root)
const files=Object.fromEntries(readdirSync(assets).map(f=>['/'+f,readFileSync(new URL(f,assets),/\.(zip|png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|wasm|mp3|mp4|webm)$/i.test(f)?'base64':'utf8')]))
const enabled=process.env.KARYA_CODEX==='1'
if(enabled){
 files['/index.html']=files['/index.html'].replace(/<script src="flow\.js(?:\?v=\d+)?">/,m=>'<script src="hosted.js"></script>'+m)
 files['/hosted.js']=readFileSync(new URL('hosted.js',import.meta.url),'utf8')
}
globalThis.FixedLengthStream=FixedLengthStream
globalThis.files=files
const handler=(await import(new URL('worker/api.js',root))).default
const env={BUCKET:db.bucket,ELEVENLABS_API_KEY:process.env.ELEVENLABS_API_KEY}
const server=http.createServer(async(req,res)=>{
 try{
  if(process.env.KARYA_ORIGIN&&!same(req.headers['x-karya-gateway'],gateway)){res.writeHead(403);return res.end()}
  if(req.headers.host!==host.host||!req.url.startsWith('/')||req.url.startsWith('//')||!['GET','POST'].includes(req.method)){res.writeHead(403);return res.end()}
  const headers=new Headers({'oai-authenticated-user-id':'private-owner'})
  for(const k of ['content-type','content-length','origin'])if(req.headers[k])headers.set(k,req.headers[k])
  const url=new URL(origin+req.url)
  if(url.origin!==origin||req.method==='POST'&&(headers.get('origin')!==origin||!headers.has('content-length'))){res.writeHead(403);return res.end()}
  const request=new Request(url,{method:req.method,headers,...(req.method==='POST'?{body:req,duplex:'half'}:{})})
  const response=await handler.fetch(request,env,{})
  res.writeHead(response.status,Object.fromEntries(response.headers))
  if(response.body)for await(const chunk of response.body)res.write(chunk)
  res.end()
 }catch(e){console.error('Request failed',req.method,req.url?.split('?')[0],e?.code||e?.name||'error',String(e?.message||'').slice(0,120));if(!res.headersSent)res.writeHead(500);res.end()}
})
server.requestTimeout=1800000
server.headersTimeout=60000
server.on('error',e=>{if(e.code!=='EADDRINUSE')throw e;console.error('Port '+port+' is already used by another program (maybe another Karya window). Close it or set PORT in .env.');process.exit(1)})
server.listen(port,'127.0.0.1',()=>{
 console.log('Karya ready at '+origin)
 if(process.env.KARYA_OPEN==='1'&&!process.env.KARYA_ORIGIN)spawn(process.platform==='win32'?'rundll32.exe':process.platform==='darwin'?'open':'xdg-open',[...(process.platform==='win32'?['url.dll,FileProtocolHandler']:[]),origin+'/'],{stdio:'ignore',detached:true}).on('error',()=>console.log('Open '+origin+'/ in your browser.')).unref()
})
async function work(){
 let delay=12000
 try{if(await nextJob(db,analyze))delay=250}
 catch(e){
  console.warn(e.meeting?'Codex job '+e.meeting+(e.failed?' failed: ':' will retry ('+(e.attempts||0)+'/'+MAX_ATTEMPTS+'): ')+e.code+(e.saveError?' (status not saved: '+e.saveError+')':''):'Codex queue error: '+(e?.code||e?.name))
  delay=e.failed?250:300000
 }
 setTimeout(work,delay)
}
if(enabled)void work()
