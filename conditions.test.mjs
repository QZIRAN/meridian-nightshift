import {test} from 'node:test'
import assert from 'node:assert/strict'
import {checkMain} from './public-gate.mjs'
import {planAction,runHandoff} from './handoff.mjs'
const rev='a'.repeat(40)
const current={analyses:[{revision:rev,key:'current'}]}
const ok={status:'OK',conditions:[{status:'OK',metricKey:'new_coverage'}]}
async function handoff(projectStatus){
  const read=async route=>route.endsWith('/search')?current:{projectStatus}
  const sensor=()=>checkMain('trial-project',async()=>rev,read)
  return await runHandoff(sensor,planAction)
}

for(const ignored of [true,0,'false',null,false,undefined]){
  test('explicit ignoredConditions '+typeof ignored+' '+String(ignored),async()=>{
    const data=ignored===undefined?ok:{...ok,ignoredConditions:ignored}
    const step=await handoff(data)
    const full=ignored===undefined||ignored===false
    assert.equal(step.action,full?'review':'hold')
    assert.equal(step.gate.releasable,full)
  })
}
test('a failing analysis still reaches repair when a condition was ignored',async()=>{
  const step=await handoff({...ok,ignoredConditions:true,status:'ERROR'})
  assert.equal(step.action,'repair')
  assert.equal(step.gate.releasable,false)
})
