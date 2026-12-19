import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {approveDraft,brief,checkCases,trustedSource} from './repair-candidate.mjs'
import {repairFlow} from './repair-flow.mjs'

const fence = String.fromCharCode(96).repeat(3)
const block = code => fence+'javascript\n'+code+'\n'+fence
const original = trustedSource()
const expected = original.replaceAll('.get','.getUTC')
test('approve only the three UTC accessors',()=>{
  assert.equal(approveDraft(block(expected).replaceAll('\n','\r\n')),expected)
  const spaced=expected.replace('+1',' + 1').replace('x=>','x => ').replace("2,'0'","2, '0'")
  assert.equal(approveDraft(block(spaced)),expected)
  for(const output of [block(spaced.replace(' + 1',' + 2')), block(spaced.replace("'0'","' 0'")),
    block(spaced.replace('return [','return\n[')),expected,block(original),block(original.replace('.get','.getUTC')),
    block(expected+'// extra'),block(expected)+'\n'+block(expected),block(expected.replace("'-'","'/'"))]){
    assert.throws(()=>approveDraft(output))
  }
})
test('exclude free-form model responses and log identifiers from the worker prompt',()=>{
  const witness={zone:'Asia/Tokyo',instant:'2026-12-31T23:59:00Z',utc:'2026-12-31',
    local:'2027-01-01',review:'private review',job:'private ID',diagnosis:'private diagnosis'}
  const prompt=brief({witness})
  assert.doesNotMatch(prompt,/private/)
  assert.ok(prompt.includes(witness.instant)&&prompt.includes(witness.zone))
})
test('exercise both host calendars and retain matching cases',()=>{
  mkdirSync('runs',{recursive:true})
  const dir=mkdtempSync('runs/test-compare-')
  writeFileSync(dir+'/ledger.mjs',original)
  writeFileSync(dir+'/candidate.mjs',approveDraft(block(expected)))
  const cases=[
    {zone:'America/New_York',instant:'2024-03-01T00:01:00Z',local:'2024-02-29',utc:'2024-03-01'},
    {zone:'America/New_York',instant:'2024-03-01T12:00:00Z',local:'2024-03-01',utc:'2024-03-01'},
    {zone:'Asia/Tokyo',instant:'2026-12-31T23:59:00Z',local:'2027-01-01',utc:'2026-12-31'}
  ]
  assert.deepEqual(checkCases(cases,dir),{fixed:2,controls:1,failures:0,zones:2,passed:true})
  assert.equal(checkCases([cases[1]],dir).passed,false)
  cases[0].local='2024-03-01'
  assert.equal(checkCases(cases,dir).passed,false)
  writeFileSync(dir+'/candidate.mjs',expected+'// replacement')
  assert.throws(()=>checkCases(cases,dir),/three allowed/)
  writeFileSync(dir+'/ledger.mjs','// changed')
  assert.throws(()=>checkCases(cases,dir),/Baseline changed/)
})

function tools(status='UNVERIFIED',passed=true){
  const calls=[]
  const evidence={private:'diagnoses'}
  const steps={
    collect(){calls.push('collect');return evidence},
    draft(e){assert.equal(e,evidence);calls.push('draft');return 'private code'},
    replay(e,d){assert.equal(e,evidence);assert.equal(d,'private code');calls.push('replay');return {passed}},
    checkGate(){calls.push('gate');return {status,releasable:status==='OK'}}
  }
  return {calls,steps}
}
test('only a successful comparison and OK main can reach human review',async()=>{
  for(const [status,pass,decision] of [['ERROR',true,'hold'],['UNVERIFIED',true,'hold'],['OK',false,'hold'],['OK',true,'review']]){
    const {calls,steps}=tools(status,pass)
    const result=await repairFlow(steps)
    assert.deepEqual(calls,['collect','draft','replay','gate'])
    assert.equal(result.decision,decision)
    assert.doesNotMatch(JSON.stringify(result),/private/)
  }
})
test('a rejected draft never reaches replay or the gate',async()=>{
  const {calls,steps}=tools()
  steps.draft=()=>{throw new Error('rejected')}
  await assert.rejects(repairFlow(steps))
  assert.deepEqual(calls,['collect'])
})
test('invalid evidence never starts a worker',async()=>{
  const {calls,steps}=tools()
  steps.collect=()=>{throw new Error('no evidence')}
  await assert.rejects(repairFlow(steps))
  assert.deepEqual(calls,[])
})
