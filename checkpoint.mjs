import assert from 'node:assert/strict'

function matchAgent(node, step, row) {
  assert.equal(node.agentId, row.agent)
  assert.equal(node.id, row.artifact)
  assert.equal(node.traceId, row.trace)
  assert.equal(node.content, row.answer)
  assert.equal(step.runtimeRunId, node.id)
  assert.equal(step.runtimeTraceId, node.traceId)
  assert.ok(step.endedAt <= row.at)
}

function timestamp(value) {
  const ms = Date.parse(value)
  assert.equal(new Date(ms).toISOString(), value)
  return ms
}

export function matchCheckpoint(cp, probe, review, lower, upper) {
  assert.equal(cp.phase, 'finished')
  const expectedCompletedNodeIds = ['input', 'diagnose', 'audit', 'done']
  assert.deepEqual(cp.completedNodeIds, expectedCompletedNodeIds)
  assert.deepEqual(cp.nextNodeIds, [])

  const expected = probe.instant.slice(0, 10)
  const local = review.truth === 'NONE' ? expected : review.truth.substring(review.truth.indexOf('=') + 1)
  const facts = `UTC=${expected}, ${probe.zone}=${local}`
  const {input, nodes, steps} = cp.state
  assert.deepEqual(input, {expected, facts})
  assert.deepEqual(nodes.input, input)
  assert.equal(nodes.done, review.answer)
  assert.deepEqual(steps.map(step => step.nodeId), expectedCompletedNodeIds)
  assert.ok(steps[2].input.startsWith(`Report: ${probe.answer}. Verify using ${facts}.`))

  let previous = timestamp(lower)
  let agentMs = 0
  for (const step of steps) {
    const start = timestamp(step.startedAt)
    const end = timestamp(step.endedAt)
    assert.equal(step.status, 'succeeded')
    assert.ok(previous <= start && start <= end)
    const node = nodes[step.nodeId]
    assert.deepEqual(step.output, node)
    if (step.nodeId === 'diagnose' || step.nodeId === 'audit') {
      matchAgent(node, step, step.nodeId === 'diagnose' ? probe : review)
      agentMs += end - start
    }
    previous = end
  }
  assert.ok(previous <= timestamp(cp.createdAt) && cp.createdAt <= upper)
  return agentMs
}
