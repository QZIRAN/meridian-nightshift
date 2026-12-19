import test from 'node:test'
import assert from 'node:assert/strict'
import {makeWorkflow} from './flow.mjs'
import {observe} from './observe.mjs'

test('Reviewer receives first answer, facts and UTC reference',()=>{
  const {agents,workflow}=makeWorkflow('local')
  assert.equal(agents.length,2)
  assert.notEqual(agents[0].id,agents[1].id)
  const graph=JSON.stringify(workflow)
  assert.match(graph,/nodes\.diagnose\.content/)
  for(const key of ['input.expected','input.facts'])assert.equal(graph.split(key).length,3)
})
for(const [label,instant,zone,expected] of [
  ['west month','2026-03-01T00:30:00Z','America/Los_Angeles','2026-02-28'],
  ['east year','2026-12-31T23:30:00Z','Asia/Tokyo','2027-01-01'],
  ['leap day','2024-03-01T00:05:00Z','America/New_York','2024-02-29'],
  ['quarter hour','2026-12-19T18:20:00Z','Asia/Kathmandu','2026-12-20'],
  ['spring forward','2026-03-08T10:01:00Z','America/Los_Angeles',null],
  ['fall back','2026-11-01T09:01:00Z','America/Los_Angeles',null]
]){
  test(label,()=>{
    const {truth,input}=observe(instant,zone)
    assert.equal(truth,expected ? zone+'='+expected : 'NONE')
    assert.equal(input.expected,instant.slice(0,10))
    assert.equal(input.facts,'UTC='+input.expected+', '+zone+'='+(expected??input.expected))
  })
}
