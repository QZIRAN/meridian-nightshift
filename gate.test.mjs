import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspectGate} from './gate.mjs'

const commit='a'.repeat(40)
const project='unit-test'
const analysis={key:'unit-analysis',revision:commit}
function fixture(status,latest=analysis){
  const calls=[]
  async function getJson(path,params){
    calls.push([path,params])
    if(path==='/api/project_analyses/search')return {analyses:[latest,analysis]}
    if(path==='/api/qualitygates/project_status')return {projectStatus:{
      status,conditions:status==='ERROR'?[{status:'ERROR',metricKey:'new_coverage'},{status:'OK',metricKey:'new_bugs'}]:[{status:'OK',metricKey:'new_bugs'}]}}
    if(path==='/api/issues/search')return {issues:[
      {rule:'javascript:S1',message:'private issue text'},
      {rule:'javascript:S1',message:'untrusted text'},
      {rule:'javascript:S2',message:'not for output'}]}
    throw Error('Unrecognized path')
  }
  return {getJson,calls}
}
test('quality is read for the exact main analysis',async()=>{
  const {getJson,calls}=fixture('OK')
  const result=await inspectGate(project,commit,getJson)
  assert.equal(result.status,'OK')
  assert.equal(result.releasable,true)
  assert.equal(result.analysisId,analysis.key)
  assert.deepEqual(calls,[
    ['/api/project_analyses/search',{project,branch:'main',ps:1}],
    ['/api/qualitygates/project_status',{analysisId:analysis.key}]
  ])
})
test('a stale analysis never falls back to an older passing result',async()=>{
  for(const latest of [{...analysis,revision:'b'.repeat(40)},{...analysis,key:''},{key:'unit'},null]){
    const {getJson,calls}=fixture('OK',latest)
    assert.equal((await inspectGate(project,commit,getJson)).releasable,false)
    assert.equal(calls.length,1)
  }
})
test('report failing metrics and rule counts without issue bodies',async()=>{
  const {getJson,calls}=fixture('ERROR')
  const gate=await inspectGate(project,commit,getJson)
  assert.equal(gate.status,'ERROR')
  assert.equal(gate.releasable,false)
  assert.deepEqual(gate.failedMetrics,['new_coverage'])
  assert.deepEqual(gate.ruleCounts,{'javascript:S1':2,'javascript:S2':1})
  assert.doesNotMatch(JSON.stringify(gate),/untrusted|private|not for output/)
  assert.deepEqual(calls[2],['/api/issues/search',{componentKeys:project,branch:'main',resolved:'false',ps:20}])
})
test('a warning, missing gate, malformed status or unknown value never passes',async()=>{
  for(const status of ['WARN','NONE','ok',null,'PASSED',undefined,false]){
    const gate=await inspectGate(project,commit,fixture(status).getJson)
    assert.equal(gate.releasable,false)
  }
})
test('private network errors are not included in results',async()=>{
  for(const getJson of [async()=>{throw Error('private failure')},async()=>({}),async()=>({analyses:[]})]){
    const gate=await inspectGate(project,commit,getJson)
    assert.equal(gate.releasable,false)
    assert.equal(gate.status,'UNVERIFIED')
    assert.doesNotMatch(JSON.stringify(gate),/private/)
  }
})
import {checkMain,readSonar} from './public-gate.mjs'
test('reject a main branch change during the gate lookup',async()=>{
  const versions=[commit,'b'.repeat(40)]
  const gate=await checkMain(project,async()=>versions.shift(),fixture('OK').getJson)
  assert.equal(gate.status,'UNVERIFIED')
  assert.equal(gate.releasable,false)
})
test('reject incomplete revisions and unknown endpoints',async()=>{
  const g=await checkMain(project,async()=>commit.slice(0,8),fixture('OK').getJson)
  assert.equal(g.releasable,false)
  await assert.rejects(readSonar('https://example.org/',{}),/Unknown API route/)
})
test('a GitHub error never releases or leaks raw diagnostics',async()=>{
  const gate=await checkMain(project,async()=>{throw Error('private')})
  assert.equal(gate.releasable,false)
  assert.doesNotMatch(JSON.stringify(gate),/private/)
})
test('reject an inconsistent OK with missing or failed conditions',async()=>{
  for(const conditions of [undefined,null,[],[{status:'ERROR'}],[{}]]){
    const read=async path=>path.includes('analyses')?{analyses:[analysis]}:{projectStatus:{status:'OK',conditions}}
    assert.equal((await inspectGate(project,commit,read)).releasable,false)
  }
})
test('malformed analysis keys cannot select an analysis',async()=>{
  for(const key of ['  ',23,{}]){
    const {getJson,calls}=fixture('OK',{...analysis,key})
    assert.equal((await inspectGate(project,commit,getJson)).releasable,false)
    assert.equal(calls.length,1)
  }
})

import {runHandoff,planAction} from './handoff.mjs'
test('Omega routes a single snapshot to the right operator action',async()=>{
  for(const [status,expected] of [['ERROR','repair'],['OK','review'],['WARN','hold'],['NONE','hold']]){
    let reads=0
    const plan=await runHandoff(()=>{
      reads++
      return checkMain(project,async()=>commit,fixture(status).getJson)
    },planAction)
    assert.equal(reads,1)
    assert.equal(plan.action,expected)
    assert.equal(plan.gate.commit,commit)
  }
})
test('missing snapshots cannot reach planning',async()=>{
  let called=false
  await assert.rejects(runHandoff(async()=>null,()=>{called=true}))
  assert.equal(called,false)
})
test('an unbound OK cannot reach review',()=>{
  assert.equal(planAction({status:'OK',releasable:true}).action,'hold')
})

test('missing issue access preserves a confirmed failure',async()=>{
  const {getJson}=fixture('ERROR')
  const gate=await inspectGate(project,commit,async(path,params)=>{
    if(path.includes('/issues/'))throw Error('private')
    return getJson(path,params)
  })
  assert.equal(planAction(gate).action,'repair')
  assert.deepEqual(gate.failedMetrics,['new_coverage'])
  assert.equal(gate.ruleCounts,null)
})
