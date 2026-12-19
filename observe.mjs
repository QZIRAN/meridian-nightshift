import {execFileSync} from 'node:child_process'
import {findDrift} from './drift.mjs'

export function observe(instant,zone){
  const rows = ['UTC',zone].map(tz => ({
    instant, zone:tz,
    day:execFileSync(process.execPath,['--input-type=module','-e',
      "import {billingDay} from './ledger.mjs'; console.log(billingDay(process.argv[1]))",instant],
      {cwd:new URL('.',import.meta.url),env:{TZ:tz},encoding:'utf8'}).trim()
  }))
  const [bad]=findDrift(rows)
  return {
    input:{facts:rows.map(r=>r.zone+'='+r.day).join(', '), expected:instant.slice(0,10)},
    truth:bad ? bad.zone+'='+bad.day : 'NONE'
  }
}
