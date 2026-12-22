import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {isAbsolute} from 'node:path'
import {tmpdir} from 'node:os'
import {gitExecutable} from './git-executable.mjs'

test('Git version query works with no executable search path',()=>{
  const file=gitExecutable()
  assert.ok(isAbsolute(file))
  assert.equal(gitExecutable(file),file)
  const result=execFileSync(file,['--version'],{
    env:{...process.env,PATH:''},encoding:'utf8',windowsHide:true
  })
  assert.match(result,/^git version /)
})

test('invalid overrides cannot silently select a fallback',()=>{
  for(const entry of ['', 'git','./git',tmpdir(),process.execPath+'.missing']){
    assert.throws(()=>gitExecutable(entry),/MERIDIAN_GIT/)
  }
})
