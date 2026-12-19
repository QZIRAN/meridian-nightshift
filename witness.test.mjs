import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chooseWitness} from './witness.mjs'

const equal=Object.freeze({utc:'2026-05-01',local:'2026-05-01'})
const day=Object.freeze({utc:'2026-05-02',local:'2026-05-01'})
const month=Object.freeze({utc:'2026-05-01',local:'2026-04-30'})
const year=Object.freeze({utc:'2027-01-01',local:'2026-12-31'})
const year2=Object.freeze({utc:'2026-12-31',local:'2027-01-01'})
test('no witness without a mismatch',()=>{
  assert.equal(chooseWitness([]),null)
  assert.equal(chooseWitness([equal]),null)
})
test('pick the first mismatch at the largest calendar boundary',()=>{
  assert.equal(chooseWitness([equal,day]),day)
  assert.equal(chooseWitness([equal,day,month]),month)
  assert.equal(chooseWitness(Object.freeze([day,month,year,year2])),year)
  assert.equal(chooseWitness([year2,year]),year2)
})
