import http from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {store,nextJob} from './queue.mjs'
import {analyze} from '../tools/codex-pc/worker.mjs'
import {FixedLengthStream} from './stream.mjs'
process.umask(0o077)
const port=Number(process.env.PORT||4173)
const origin=process.env.KARYA_ORIGIN||'http://127.0.0.1:'+port
const host=new URL(origin)
if(host.origin!==origin||process.env.KARYA_ORIGIN&&host.protocol!=='https:')throw Error('Use a private HTTPS origin without trailing slash')
const gateway=process.env.KARYA_GATEWAY
if(process.env.KARYA_ORIGIN&&(!gateway||gateway.length<32))throw Error('Configure an authenticated private gateway')
const db=store(resolve(process.env.KARYA_DATA||'.data'))
const root=new URL('../apps/web/',import.meta.url)
const assets=new URL('public/',root)
const files=Object.fromEntries(readdirSync(assets).map(f=>['/'+f,readFileSync(new URL(f,assets),f.endsWith('.zip')?'base64':'utf8')]))
const enabled=process.env.KARYA_CODEX==='1'
if(enabled){
 files['/index.html']=files['/index.html'].replace('<script src="flow.js">','<script src="hosted.js"></script><script src="flow.js">')
 files['/hosted.js']=readFileSync(new URL('hosted.js',import.meta.url),'utf8')
}
globalThis.FixedLengthStream=FixedLengthStream
globalThis.files=files
const handler=(await import(new URL('worker/api.js',root))).default
const env={BUCKET:db.bucket,ELEVENLABS_API_KEY:process.env.ELEVENLABS_API_KEY}
const server=http.createServer(async(req,res)=>{
 try{
  if(process.env.KARYA_ORIGIN&&req.headers['x-karya-gateway']!==gateway){res.writeHead(403);return res.end()}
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
 }catch{if(!res.headersSent)res.writeHead(500);res.end()}
})
server.listen(port,'127.0.0.1',()=>console.log('Karya ready at '+origin))
async function work(){
 let delay=12000
 try{if(await nextJob(db,analyze))delay=250}
 catch{console.warn('Codex job paused. Check account, transcript size and storage.');delay=300000}
 setTimeout(work,delay)
}
if(enabled)void work()
