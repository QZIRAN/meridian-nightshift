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
  const nodes={diagnose:{content:'NONE'},audit:{content:'NONE'}}
  writeFileSync(dir+'/checkpoint.json',JSON.stringify({state:{input,nodes}}))
  await assert.rejects(runJob(dir,{...input,expected:'2026-04-30'}),/Input changed/)
  assert.deepEqual(await runJob(dir,input),{diagnose:'NONE',audit:'NONE'})
})
