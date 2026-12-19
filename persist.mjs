import {renameSync, writeFileSync} from 'node:fs'

// A Windows reader can briefly lock the destination. Only retry the
// replacement of a fully flushed temp file, never a model request.
const timer = new Int32Array(new SharedArrayBuffer(4))
const pause = ms => Atomics.wait(timer, 0, 0, ms)
const transient = new Set(['EPERM', 'EBUSY', 'EACCES'])

export function replaceCheckpoint(tmp, dest, rename=renameSync, wait=pause){
  for(let attempt=0; ;attempt++){
    try{
      rename(tmp,dest)
      return
    }catch(error){
      if(!transient.has(error.code)||attempt>=6)throw error
      wait(25 * 2 ** attempt)
    }
  }
}

export function persistCheckpoint(dest, checkpoint){
  const tmp=dest+'.tmp'
  writeFileSync(tmp,JSON.stringify(checkpoint),{flush:true})
  replaceCheckpoint(tmp,dest)
}

export function failureDetails(error){
  const code=error?.code
  const syscall=error?.syscall
  return {
    cause:typeof code==='string'&&/^E[A-Z0-9_]{1,40}$/.test(code)?code:'UNKNOWN',
    operation:['rename','open','write','fsync','mkdir','read','spawn','connect'].includes(syscall)?syscall:'workflow'
  }
}
