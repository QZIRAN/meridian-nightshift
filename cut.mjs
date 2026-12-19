import {channel} from 'node:diagnostics_channel'
import {mkdtempSync, mkdirSync, readFileSync, appendFileSync} from 'node:fs'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {observe} from './observe.mjs'
import {runJob} from './runner.mjs'

const base='runs'
mkdirSync(base,{recursive:true})
const dir=process.argv[2]??mkdtempSync(base+'/cut-')
const events=dir+'/events.ndjson'
function log(event,fields={}){
  const row={at:new Date().toISOString(),pid:process.pid,event,...fields}
  appendFileSync(events,JSON.stringify(row)+'\n',{flush:true})
  console.log(row.at, row.pid, event, JSON.stringify(fields))
}
if(process.send){
  const {input,truth}=observe('2026-03-01T00:30:00Z','America/Los_Angeles')
  let next='initial'
  channel('undici:request:create').subscribe(({request})=>{
    if(request.path.endsWith('/chat/completions'))log('request',{next})
  })
  channel('undici:client:sendHeaders').subscribe(({request})=>{
    if(next==='audit' && request.path.endsWith('/chat/completions')) process.send('inflight')
  })
  const output=await runJob(dir,input,c=>{
    next=c.nextNodeIds[0]??'finished'
    log('saved',{next,diagnose:c.state.nodes.diagnose?.content})
  },messages=>{
    const prompt=messages.findLast(m=>m.role==='user').content
    if(prompt.startsWith('Report: ')){
      next='audit'
      log('review-input',{diagnosis:prompt.split('. Verify using ')[0].slice(8)})
    }else if(prompt.startsWith('From ')) next='diagnose'
    else throw new Error('Unrecognized agent prompt')
  })
  log('answer',{...output,truth})
  for(const reply of [output.diagnose,output.audit])assert.equal(reply.trim(),truth)
  await assert.rejects(runJob(dir,{...input,expected:'changed'},()=>{}))
}else{
  async function attempt(cut){
    const child=fork(fileURLToPath(import.meta.url),[dir],{timeout:150000})
    const done=once(child,'exit')
    if(cut)child.once('message',m=>{
      if(m==='inflight') {
        log('terminate',{target:child.pid})
        child.kill('SIGKILL')
      }
    })
    const [code,signal]=await done
    log('exit',{target:child.pid,code,signal})
    if(cut)assert.equal(signal,'SIGKILL')
    else assert.equal(code,0)
    return child.pid
  }
  console.log('Evidence:',dir)
  const first=await attempt(true)
  const state=JSON.parse(readFileSync(dir+'/checkpoint.json','utf8'))
  assert.deepEqual(state.nextNodeIds,['audit'])
  assert.ok(state.state.nodes.diagnose.content)
  const second=await attempt(false)
  const third=await attempt(false)
  const rows=readFileSync(events,'utf8').trim().split('\n').map(line=>JSON.parse(line))
  const requests=pid=>rows.filter(r=>r.pid===pid&&r.event==='request')
  assert.deepEqual(requests(first).map(r=>r.next),['diagnose','audit'])
  assert.deepEqual(requests(second).map(r=>r.next),['audit'])
  assert.deepEqual(rows.filter(r=>r.event==='review-input').map(r=>r.diagnosis),
    [state.state.nodes.diagnose.content,state.state.nodes.diagnose.content])
  assert.equal(requests(third).length,0)
  for(const r of rows.filter(r=>r.event==='answer'))assert.equal(r.diagnose,state.state.nodes.diagnose.content)
  log('verified',{requests:[2,1,0]})
}
