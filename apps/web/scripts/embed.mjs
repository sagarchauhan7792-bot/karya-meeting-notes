import {readFile,writeFile,readdir} from 'node:fs/promises'
const files={}
for(const name of await readdir('public')){
  const data=await readFile('public/'+name)
  files['/'+name]=name.endsWith('.zip')?data.toString('base64'):data.toString()
}
await writeFile('worker/index.js','const files='+JSON.stringify(files)+'\n'+await readFile('worker/api.js','utf8'))
