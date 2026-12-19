import assert from 'node:assert/strict'
import {test} from 'node:test'
import {findDrift} from './drift.mjs'
const west={instant:'2026-03-01T00:30:00Z',zone:'America/Los_Angeles',day:'2026-02-28'}
const east={instant:'2026-12-31T23:30:00Z',zone:'Asia/Tokyo',day:'2027-01-01'}
const stable={instant:west.instant,zone:'UTC',day:'2026-03-01'}
for(const [label,rows,expected] of [
  ['empty',[],[]],['first',[west],[{...west,expected:'2026-03-01'}]],
  ['control',[stable],[]],['two instants',[west,stable,east],[{...west,expected:'2026-03-01'},{...east,expected:'2026-12-31'}]]
])test(label,()=>assert.deepEqual(findDrift(Object.freeze(rows.map(Object.freeze))),expected))
for (const [label,fields] of Object.entries({
  badDay:{day:'invalid'}, february:{day:'2026-02-29'}, zone:{zone:' '},
  invalidInstant:{instant:'2026-02-29T00:30:00Z'}, missingUTC:{instant:'2026-03-01T00:30:00'},
  rollover:{instant:'2026-03-01T24:00:00Z'}
}))test(label,()=>assert.throws(()=>findDrift([{...west,...fields}]),TypeError))
test('leap day',()=>assert.deepEqual(findDrift([{...stable,instant:'2024-02-29T12:30:00.000Z',day:'2024-02-29'}]),[]))
