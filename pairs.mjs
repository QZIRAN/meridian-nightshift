import assert from 'node:assert/strict'

// The journal is sequential. A job has one adjacent diagnosis and review.
export function* jobPairs(rows){
  const ids=new Set()
  for(let i=1;i<rows.length-1;i+=2){
    const probe=rows[i],review=rows[i+1]
    assert.equal(probe.event,'probe')
    assert.equal(review?.event,'review')
    const id=probe.job
    assert.ok(typeof id==='string' && id.length>0 && id.trim()===id,'Invalid job ID')
    assert.equal(review.job,id,'Review belongs to a different job')
    assert.ok(!ids.has(id),'Duplicate job ID')
    ids.add(id)
    yield [probe,review]
  }
}
