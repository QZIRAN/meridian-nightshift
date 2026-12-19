import {readFileSync} from 'node:fs'
import {collectEvidence,checkCases} from './repair-candidate.mjs'

const [source,folder,flag]=process.argv.slice(2)
if(!source || !folder || process.argv.length>5 || (flag!==undefined&&flag!=='--trial')){
  throw new Error('Usage: node compare.mjs <events.ndjson> <candidate-folder> [--trial]')
}
const rows=readFileSync(source,'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
const {cases,summary}=collectEvidence(rows,flag==='--trial')
const result=checkCases(cases,folder)
console.log({mode:summary.mode,jobs:summary.jobs,...result})
if(!result.passed)process.exitCode=2
