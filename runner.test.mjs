import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {runJob} from './runner.mjs'

test('Damaged checkpoint stops without overwriting evidence',async()=>{
  mkdirSync('runs',{recursive:true})
  const dir=mkdtempSync('runs/damaged-')
  const path=dir+'/checkpoint.json'
  writeFileSync(path,'{"state":')
  await assert.rejects(runJob(dir,{}),SyntaxError)
  assert.equal(readFileSync(path,'utf8'),'{"state":')
})

test('Do not reuse a completed job after the evidence changes',async()=>{
  mkdirSync('runs',{recursive:true})
  const dir=mkdtempSync('runs/changed-')
  const input={expected:'2026-05-01',facts:'UTC=2026-05-01'}
  const nodes={diagnose:{content:'NONE'},audit:{content:'NONE'},done:'NONE'}
  writeFileSync(dir+'/checkpoint.json',JSON.stringify({phase:'finished',nextNodeIds:[],state:{input,nodes}}))
  await assert.rejects(runJob(dir,{...input,expected:'2026-04-30'}),/Input changed/)
  assert.deepEqual(await runJob(dir,input),{diagnose:'NONE',audit:'NONE'})
})

import {replaceCheckpoint,failureDetails} from './persist.mjs'
test('transient file contention retries only the pending rename',()=>{
  const waits=[]
  let calls=0
  replaceCheckpoint('tmp','dest',(from,to)=>{
    assert.deepEqual([from,to],['tmp','dest'])
    if(++calls<3)throw Object.assign(Error(),{code:'EBUSY'})
  },ms=>waits.push(ms))
  assert.deepEqual(waits,[25,50])
  assert.equal(calls,3)
})
test('stop on permanent failure or sustained contention',()=>{
  for(const [code,expected] of [['EPERM',7],['ENOSPC',1]]){
    let calls=0
    const fail=()=>{calls++;throw Object.assign(Error(),{code})}
    assert.throws(()=>replaceCheckpoint('tmp','dest',fail,()=>{}),{code})
    assert.equal(calls,expected)
  }
})
test('keep host paths and raw exception messages out of failure evidence',()=>{
  assert.deepEqual(failureDetails({code:'EBUSY',syscall:'rename',path:'private'}),
    {cause:'EBUSY',operation:'rename'})
  assert.deepEqual(failureDetails({code:'private details',syscall:'spawn /private'}),
    {cause:'UNKNOWN',operation:'workflow'})
})

test('Omega finishes a pending output step without repeating either agent',async t=>{
  const dir=mkdtempSync('runs/pending-')
  const input={expected:'2026-01-01',facts:'UTC=2026-01-01, Asia/Tokyo=2026-01-01'}
  const mock=t.mock.method(globalThis,'fetch',async(_url,options)=>{
    const message={role:'assistant',content:'NONE'}
    const base={id:'unit',created:1,model:'coder'}
    if(!JSON.parse(options.body).stream)return Response.json({
      ...base,object:'chat.completion',choices:[{index:0,message,finish_reason:'stop'}]
    })
    const chunks=[message,{}].map((delta,index)=>'data: '+JSON.stringify({
      ...base,object:'chat.completion.chunk',
      choices:[{index:0,delta,finish_reason:index?'stop':null}]
    }))
    return new Response([...chunks,'data: [DONE]','',''].join('\n\n'),{
      headers:{'Content-Type':'text/event-stream'}
    })
  })
  let pending
  await runJob(dir,input,cp=>{
    if(cp.nextNodeIds.length===1&&cp.nextNodeIds[0]==='done')pending=structuredClone(cp)
  })
  assert.equal(mock.mock.callCount(),2)
  assert.equal(pending.superstep,2)
  const file=dir+'/checkpoint.json'
  writeFileSync(file,JSON.stringify(pending))
  const saveError=Object.assign(new Error('private path'),{code:'EPERM',syscall:'rename'})
  await assert.rejects(runJob(dir,input,()=>{throw saveError}),error=>error===saveError)
  assert.equal(mock.mock.callCount(),2)
  writeFileSync(file,JSON.stringify(pending))
  const answer=await runJob(dir,input)
  const final=JSON.parse(readFileSync(file,'utf8'))
  assert.equal(final.phase,'finished')
  assert.equal(final.superstep,3)
  assert.deepEqual(final.nextNodeIds,[])
  assert.equal(final.state.nodes.done,answer.audit)
  for(const key of ['diagnose','audit'])assert.deepEqual(final.state.nodes[key],pending.state.nodes[key])
  assert.deepEqual(await runJob(dir,input),answer)
  assert.equal(mock.mock.callCount(),2)
})
