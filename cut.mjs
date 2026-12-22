import {basename} from 'node:path'
import {newCut,cutWorker,closeCut,regularFile} from './run-paths.mjs'
import {channel} from 'node:diagnostics_channel'
import {readFileSync, appendFileSync} from 'node:fs'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {observe} from './observe.mjs'
import {runJob} from './runner.mjs'

const dir=process.send ? cutWorker((await once(process,'message'))[0]) : newCut()
const events=regularFile(dir,'events.ndjson',true)
function present(row){
  const prefix=row.at.slice(11,23)+' UTC   '+String(row.pid).padStart(6)+'   '
  switch(row.event){
    case 'request': return prefix+'Omega calls '+row.next
    case 'saved': return row.next==='finished'?null:prefix+'Saved checkpoint. Next: '+row.next
    case 'review-input': return prefix+'Review received '+row.diagnosis
    case 'terminate': return prefix+'Sending SIGKILL to '+row.target+' during audit'
    case 'exit': return prefix+'Child '+row.target+' exited with '+(row.signal??row.code)
    case 'answer': return prefix+'Audit: '+row.audit+'  |  Expected: '+row.truth
    case 'verified': return prefix+'PASS    Model requests per process: '+row.requests.join(' / ')
    default: throw new Error('Unknown event')
  }
}

function log(event,fields={}){
  const row={at:new Date().toISOString(),pid:process.pid,event,...fields}
  appendFileSync(events,JSON.stringify(row)+'\n',{flush:true})
  const message=present(row)
  if(message)console.log(message)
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
    const child=fork(fileURLToPath(import.meta.url),[],{timeout:150000,windowsHide:true})
    const done=once(child,'exit')
    if(cut)child.once('message',m=>{
      if(m==='inflight') {
        log('terminate',{target:child.pid})
        child.kill('SIGKILL')
      }
    })
    child.send(basename(dir))
    const [code,signal]=await done
    log('exit',{target:child.pid,code,signal})
    if(cut)assert.equal(signal,'SIGKILL')
    else assert.equal(code,0)
    return child.pid
  }
  console.log('Evidence:',dir)
  console.log('Start   |  Check the UTC billing date in Los Angeles')
  const first=await attempt(true)
  const state=JSON.parse(readFileSync(regularFile(dir,'checkpoint.json'),'utf8'))
  assert.deepEqual(state.nextNodeIds,['audit'])
  assert.ok(state.state.nodes.diagnose.content)
  console.log('Resume  |  Read the saved diagnosis in a new process')
  const second=await attempt(false)
  console.log('Replay  |  Open the completed job in a third process')
  const third=await attempt(false)
  const rows=readFileSync(regularFile(dir,'events.ndjson'),'utf8').trim().split('\n').map(line=>JSON.parse(line))
  const requests=pid=>rows.filter(r=>r.pid===pid&&r.event==='request')
  assert.deepEqual(requests(first).map(r=>r.next),['diagnose','audit'])
  assert.deepEqual(requests(second).map(r=>r.next),['audit'])
  assert.deepEqual(rows.filter(r=>r.event==='review-input').map(r=>r.diagnosis),
    [state.state.nodes.diagnose.content,state.state.nodes.diagnose.content])
  assert.equal(requests(third).length,0)
  for(const r of rows.filter(r=>r.event==='answer'))assert.equal(r.diagnose,state.state.nodes.diagnose.content)
  closeCut(dir)
  log('verified',{requests:[first,second,third].map(pid=>requests(pid).length)})
}
