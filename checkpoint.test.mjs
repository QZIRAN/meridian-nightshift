import test from 'node:test'
import assert from 'node:assert/strict'
import {matchCheckpoint} from './checkpoint.mjs'

// Small in-memory protocol examples only. No run data is written.
const at=i=>new Date(i*1000).toISOString()
function sample(){
  const input={expected:'2026-03-01',facts:'UTC=2026-03-01, America/New_York=2026-02-28'}
  const truth='America/New_York=2026-02-28'
  const diagnose={id:'a',traceId:'x',agentId:'diagnose',content:'NONE'}
  const audit={id:'b',traceId:'y',agentId:'audit',content:truth}
  const nodes={input,diagnose,audit,done:truth}
  const completedNodeIds=Object.keys(nodes)
  const steps=completedNodeIds.map((nodeId,i)=>{
    const output=structuredClone(nodes[nodeId])
    return {nodeId,output,status:'succeeded',startedAt:at(2*i),endedAt:at(2*i+1),
      runtimeRunId:output.id,runtimeTraceId:output.traceId}
  })
  steps[2].input='Report: NONE. Verify using '+input.facts+'.'
  const cp={phase:'finished',completedNodeIds,nextNodeIds:[],createdAt:at(8),state:{input,nodes,steps}}
  const probe={agent:'diagnose',artifact:'a',trace:'x',answer:'NONE',at:at(4),
    instant:'2026-03-01T00:01:00Z',zone:'America/New_York'}
  const review={agent:'audit',artifact:'b',trace:'y',answer:truth,truth,at:at(6)}
  return [cp,probe,review,at(0),at(9)]
}
test('sum only the two agent steps',()=>assert.equal(matchCheckpoint(...sample()),2000))
for(const [label,mutate] of Object.entries({
  incomplete:c=>c.phase='running',
  pending:c=>c.nextNodeIds.push('audit'),
  'missing step':c=>c.state.steps.splice(2,1),
  'wrong agent':c=>c.state.nodes.audit.agentId='other',
  'trace mismatch':c=>c.state.steps[1].runtimeTraceId='z',
  'altered output':c=>c.state.steps[2].output.content='NONE',
  'wrong handoff':c=>c.state.steps[2].input='Report: fabricated',
  'wrong calendar':c=>c.state.input.facts='UTC=2000-01-01',
  'overlap':c=>c.state.steps[2].startedAt=at(2),
  'logged before completion':(c,p)=>p.at=at(2),
  'late checkpoint':c=>c.createdAt=at(10),
  'failed step':c=>c.state.steps[1].status='failed',
  'wrong output':c=>c.state.nodes.done='NONE'
})){
  test('reject '+label,()=>{
    const args=sample()
    mutate(...args)
    assert.throws(()=>matchCheckpoint(...args))
  })
}
