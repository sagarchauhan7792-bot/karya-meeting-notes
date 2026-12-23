import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const source=readFileSync(new URL('../apps/web/public/scribe.js',import.meta.url),'utf8')
const context=vm.createContext({})
vm.runInContext(source+'\nthis.render=speakerTranscript',context)
const render=context.render

test('speaker IDs become stable Person labels within a meeting',()=>{
 const words=[
  {speaker_id:'alpha',start:0,text:'Hello'},
  {speaker_id:'beta',start:2,text:'Hi'},
  {speaker_id:'alpha',start:3,text:'Please send the report'}
 ]
 const lines=render({words}).split('\n')
 assert.match(lines[0],/Person 1: Hello/)
 assert.match(lines[1],/Person 2: Hi/)
 assert.match(lines[2],/Person 1: Please send the report/)
})

test('no diarization does not invent a speaker identity',()=>{
 assert.equal(render({words:[{start:0,text:'Hello'}]}),'[00:00] Hello')
})
